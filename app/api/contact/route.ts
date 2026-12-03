import { z } from "zod";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { connectDispatch } from "@/lib/connect-worker";

import { badRequest, db, json, newId, parseBody, requireAdmin } from "@/lib/api";
import { inquiry, lead } from "@/lib/db/schema";
import { desc, eq, notExists } from "drizzle-orm";
import { securityEvent, withApiErrors } from "@/lib/http-security";
import { limitEndpoint } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Public — the marketing contact form posts here. Creates a Lead. */
const createLead = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(254),
  company: z.string().max(160).optional(),
  service: z.string().max(80).optional(),
  budgetRange: z.string().max(40).optional(),
  message: z.string().trim().min(1).max(5000),
  source: z.string().max(60).optional(),
});

export const POST = withApiErrors("POST /api/contact", async function POST(request: Request) {
  const limited = await limitEndpoint(request, "contact");
  if (limited) return limited;

  const body = await parseBody(request, createLead);
  if (body instanceof Response) return body;

  const row = {
    id: newId(),
    name: body.name,
    email: body.email,
    company: body.company ?? null,
    service: body.service ?? null,
    budgetRange: body.budgetRange ?? null,
    message: body.message,
    // status defaults to "new" in the schema
    source: body.source ?? "Website",
  };

  try {
    const [created] = await db().insert(lead).values(row).returning();
    const { env, ctx } = getCloudflareContext();
    ctx.waitUntil(connectDispatch(env).catch(() => console.error("connect_dispatch_failed")));
    return json({ lead: created }, 201);
  } catch {
    securityEvent("contact_write_failed");
    return badRequest("Could not save your message");
  }
});

/** Admin-only — the /admin leads table reads this. */
export const GET = withApiErrors("GET /api/contact", async function GET() {
  const auth = await requireAdmin();
  if (auth instanceof Response) return auth;

  const database = db();
  const rows = await database
    .select()
    .from(lead)
    .where(notExists(database.select({ id: inquiry.id }).from(inquiry).where(eq(inquiry.id, lead.id))))
    .orderBy(desc(lead.createdAt));

  return json({ leads: rows });
});
