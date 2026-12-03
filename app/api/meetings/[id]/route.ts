import { withApiErrors } from "@/lib/http-security";
import { and, eq, sql } from "drizzle-orm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { z } from "zod";

import {
  badRequest,
  db,
  json,
  mutationJson,
  notFound,
  parseBody,
  requireSession,
  toDate,
} from "@/lib/api";
import { meeting } from "@/lib/db/schema";
import { createMeet } from "@/lib/meet-scheduler";
import { getAccessToken } from "@/lib/google-calendar-token";
import { claimMeetingConfirmation } from "@/lib/meeting-confirmation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const patchMeeting = z.discriminatedUnion("action", [
  /** Admin: turn a `requested` meeting into a real Google Meet. */
  z.object({
    action: z.literal("confirm"),
    // Optional overrides — the admin may not accept the client's preferred slot.
    startsAt: z.iso.datetime({ local: true }).or(z.iso.datetime()).optional(),
    durationMinutes: z.number().int().min(5).max(480).default(30),
    timeZone: z.string().min(1).max(64).default("UTC"),
  }),
  /** Admin: turn down a request. */
  z.object({ action: z.literal("decline") }),
  /** Client: dismiss the "your meeting is confirmed" notice. */
  z.object({ action: z.literal("acknowledge") }),
]);

export const PATCH = withApiErrors("PATCH /api/meetings/[id]", async function PATCH(request: Request, { params }: Ctx) {
  const auth = await requireSession(request);
  if (auth instanceof Response) return auth;

  const { id } = await params;

  const [found] = await db()
    .select()
    .from(meeting)
    .where(eq(meeting.id, id))
    .limit(1);

  // A client must not learn that another client's meeting exists.
  const isAdmin = auth.user.role === "admin";
  if (!found || (!isAdmin && found.clientId !== auth.user.id)) {
    return notFound("Meeting not found");
  }

  const body = await parseBody(request, patchMeeting);
  if (body instanceof Response) return body;

  /* ------------------------------ acknowledge ----------------------------- */

  if (body.action === "acknowledge") {
    // The client dismissing their own notice. Admins have no notice to dismiss.
    if (isAdmin) return badRequest("Only the client can acknowledge.");

    const [updated] = await db()
      .update(meeting)
      .set({ clientSeenAt: new Date(), updatedAt: new Date() })
      .where(eq(meeting.id, id))
      .returning();

    return json({ meeting: updated });
  }

  /* --------------------------- admin-only actions -------------------------- */

  if (!isAdmin) return notFound("Meeting not found");

  if (body.action === "decline") {
    const [updated] = await db()
      .update(meeting)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(and(eq(meeting.id, id), eq(meeting.status, found.status), sql`not exists(select 1 from meeting_confirmation
        where meetingId=${id} and ${meeting.status}='requested')`))
      .returning();

    if (!updated) return json({ error: "The meeting changed or has an outstanding confirmation. Refresh and try again." }, 409);
    return mutationJson(auth.user, "PATCH /api/meetings/[id]", { meeting: updated });
  }

  /* -------------------------------- confirm -------------------------------- */

  if (found.status === "scheduled" && found.provider === "google_meet" && found.confirmedAt) {
    return json({ meeting: found });
  }
  if (found.status !== "requested") {
    return badRequest("Only a requested meeting can be confirmed.");
  }
  if (!found.clientId) {
    return badRequest("This request isn't linked to a client.");
  }

  const start = body.startsAt ? toDate(body.startsAt) : found.scheduledAt;
  if (Number.isNaN(start.getTime())) return badRequest("Invalid start time.");

  const calendar = await getAccessToken(auth.user.id);
  if (!calendar.ok) return json({ error: calendar.message, reason: calendar.reason }, 409);
  const claim = await claimMeetingConfirmation(getCloudflareContext().env.DB, {
    meetingId: id, organizerId: auth.user.id, connectionId: calendar.connectionId,
    startsAt: start.getTime(), durationMinutes: body.durationMinutes, timeZone: body.timeZone,
  });
  if (!claim) {
    const current = await db().select().from(meeting).where(eq(meeting.id, id)).get();
    if (current?.status === "scheduled" && current.provider === "google_meet" && current.confirmedAt)
      return json({ meeting: current });
    return json({ error: "Confirmation is already in progress. Retry in a minute using the original organizer’s calendar." }, 409);
  }

  const confirmedStart = new Date(claim.startsAt);
  const meet = await createMeet({
    adminUserId: auth.user.id,
    summary: found.title,
    start: confirmedStart,
    durationMinutes: claim.durationMinutes,
    timeZone: claim.timeZone,
    attendeeEmail: found.attendeeEmail,
    confirmation: { eventId: claim.eventId, accessToken: calendar.accessToken },
  });
  if (!meet.ok) {
    if (claim.firstAttempt && meet.rejectedBeforeCreation) {
      await getCloudflareContext().env.DB.prepare("delete from meeting_confirmation where meetingId=? and lease=?")
        .bind(id, claim.lease).run();
    }
    return json({ error: meet.error, reason: meet.reason }, meet.status);
  }

  const now = new Date();
  const [updated] = await db()
    .update(meeting)
    .set({
      status: "scheduled",
      scheduledAt: confirmedStart,
      meetingUrl: meet.meetingUrl,
      googleEventId: meet.eventId,
      provider: "google_meet",
      // Drives the in-portal notice; cleared of "seen" so it shows once.
      confirmedAt: now,
      clientSeenAt: null,
      updatedAt: now,
    })
    .where(and(eq(meeting.id, id), eq(meeting.status, "requested"),
      sql`exists(select 1 from meeting_confirmation where meetingId=${id} and lease=${claim.lease})`))
    .returning();

  if (!updated) return json({ error: "Calendar confirmation is still pending. Retry to recover the event." }, 409);
  return mutationJson(auth.user, "PATCH /api/meetings/[id]", { meeting: updated });
});
