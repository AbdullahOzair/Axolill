import Link from "next/link";
import { and, desc, eq, isNotNull, notInArray } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/api";
import { quotation } from "@/lib/db/schema";
import { QUOTE_LABELS } from "@/lib/quotations";
import { ConnectHeading } from "@/components/connect/runtime";
export const dynamic="force-dynamic";
export default async function Quotations() {
  const {user}=await requireUser("/portal/quotations");
  const records=await db().select({id:quotation.id,number:quotation.number,revision:quotation.revision,status:quotation.status,expiry:quotation.expiry})
    .from(quotation).where(and(eq(quotation.clientId,user.id),eq(quotation.archived,false),eq(quotation.deleted,false),isNotNull(quotation.sentAt),
      notInArray(quotation.status,["draft","pending_approval","approved"]))).orderBy(desc(quotation.createdAt)).limit(100);
  return <ConnectHeading title="Quotations">
    {records.length?records.map((row)=><article className="connect-card" key={row.id}>
      <Link href={"/portal/quotations/"+row.id}>{row.number} · Revision {row.revision}</Link>
      <p>{QUOTE_LABELS[row.status]} · Valid through {row.expiry}</p>
    </article>):<p className="connect-card">Issued quotations for your account will appear here.</p>}
  </ConnectHeading>;
}
