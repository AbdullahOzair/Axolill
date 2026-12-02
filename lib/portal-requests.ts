import { and, asc, desc, eq, inArray, isNotNull, or } from "drizzle-orm";
import { db } from "@/lib/api";
import { inquiry, lead, leadAttachment } from "@/lib/db/schema";
import type { InquiryStage } from "@/lib/inquiries";

export type PortalRequest = {
  id: string;
  reference: string | null;
  title: string | null;
  service: string | null;
  packageName: string | null;
  budgetRange: string | null;
  timeline: string | null;
  message: string | null;
  wantsCall: boolean;
  stage: InquiryStage;
  createdAt: string;
  attachments: { id: string; name: string; sizeBytes: number }[];
};

const leadStages = { new: "new", contacted: "contacted", qualified: "qualified", won: "converted", lost: "lost" } as const;

export async function listPortalRequests(clientId: string): Promise<PortalRequest[]> {
  const database = db();
  const records = await database.select({
    id: lead.id, reference: inquiry.reference, title: inquiry.title, service: lead.service,
    packageName: lead.packageName, budgetRange: lead.budgetRange, timeline: inquiry.timeline,
    stage: inquiry.stage, status: lead.status, message: lead.message, wantsCall: lead.wantsCall,
    createdAt: lead.createdAt,
  }).from(lead).leftJoin(inquiry, eq(inquiry.id, lead.id))
    .where(and(eq(lead.clientId, clientId), or(eq(lead.source, "portal_intake"), isNotNull(inquiry.id))))
    .orderBy(desc(lead.createdAt), desc(lead.id)).limit(100);

  if (!records.length) return [];
  const files = await database.select({
    id: leadAttachment.id, leadId: leadAttachment.leadId, name: leadAttachment.name, sizeBytes: leadAttachment.sizeBytes,
  }).from(leadAttachment).where(inArray(leadAttachment.leadId, records.map(({ id }) => id)))
    .orderBy(asc(leadAttachment.createdAt));
  const attachments = new Map<string, PortalRequest["attachments"]>();
  for (const { leadId, ...file } of files) {
    const list = attachments.get(leadId) ?? [];
    list.push(file);
    attachments.set(leadId, list);
  }

  return records.map(({ status, title, timeline, createdAt, ...item }) => ({
    ...item,
    title: title ?? item.message?.match(/^Project: ([^\n]+)\nType: /)?.[1] ?? null,
    timeline: timeline ?? item.message?.match(/\nTimeline: ([^\n]+)$/)?.[1] ?? null,
    stage: item.stage ?? leadStages[status],
    createdAt: createdAt.toISOString(),
    attachments: attachments.get(item.id) ?? [],
  }));
}
