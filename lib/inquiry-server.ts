import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { asc, eq } from "drizzle-orm";

import { db, forbidden } from "@/lib/api";
import { inquiry, inquiryActivity, inquirySettings, service } from "@/lib/db/schema";
import { sameOrigin } from "@/lib/http-security";
import { UNKNOWN_COUNTRY, inquiryServiceChoices, type InquiryType } from "@/lib/inquiries";
import { limitEndpoint } from "@/lib/rate-limit";

export const INQUIRY_SETTINGS_ID = "work-with-us";

export async function allowPublicInquiry(request: Request, action: "inquiry" | "inquiry_events") {
  const { env } = getCloudflareContext();
  if (!sameOrigin(request, env.BETTER_AUTH_URL)) return forbidden("Invalid request origin");
  return limitEndpoint(request, action);
}

export async function loadInquirySettings() {
  return (await db().select().from(inquirySettings).where(eq(inquirySettings.id, INQUIRY_SETTINGS_ID)).get()) ??
    { id: INQUIRY_SETTINGS_ID, domesticCountry: "PK", serviceGroups: {} };
}

export const newInquiryReference = () => "AX-" + crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();

/**
 * Pipeline rows for a lead that did not come through Work With Us (client portal,
 * contact form). Every lead gets an `inquiry` extension so Leads & Conversions is
 * the single place leads are worked and reported. Batch these with the lead insert.
 *
 * The fingerprint only has to be unique: these submissions are not deduplicated by
 * content the way anonymous Work With Us submissions are.
 */
export function pipelineInquiryRows(leadId: string, fields: {
  type: InquiryType; category: string; description: string; title?: string | null; timeline?: string | null;
  phone?: string | null;
}) {
  return {
    inquiry: {
      id: leadId, reference: newInquiryReference(), fingerprint: "lead:" + leadId, type: fields.type,
      country: UNKNOWN_COUNTRY, phone: fields.phone ?? null, categories: [fields.category],
      title: fields.title ?? null, timeline: fields.timeline ?? null,
    } satisfies typeof inquiry.$inferInsert,
    activity: {
      id: crypto.randomUUID(), inquiryId: leadId, kind: "submitted", newStage: "new" as const, description: fields.description,
    } satisfies typeof inquiryActivity.$inferInsert,
  };
}

export async function loadInquiryServices() {
  const [settings, services] = await Promise.all([
    loadInquirySettings(),
    db().select({ id: service.id, title: service.title, items: service.items }).from(service)
      .where(eq(service.published, true)).orderBy(asc(service.order), asc(service.id)),
  ]);
  return inquiryServiceChoices(services, settings.serviceGroups);
}
