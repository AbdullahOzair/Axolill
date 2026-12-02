import "server-only";
import { changeQuotation, effectiveQuoteStatus, loadQuotation } from "@/lib/quotation-store";
import { hashQuoteSecret } from "@/lib/quotation-share";
import { connectD1 } from "@/lib/connect-store";
export async function ownedConnectQuote(id:string,userId:string) {
  const row=await loadQuotation(id);
  if (!row || row.clientId!==userId || row.archived || !row.sentAt || ["draft","pending_approval","approved"].includes(row.status)) return null;
  return {row,status:effectiveQuoteStatus(row)};
}
export async function respondConnectQuote(row:NonNullable<Awaited<ReturnType<typeof loadQuotation>>>, actor:string, action:string, code:string, comment:string) {
  const codeHash = await hashQuoteSecret(code);
  const link=await connectD1().prepare("select id from quotation_share where quotationId=? and codeHash=? and revokedAt is null and usedAt is null and expiresAt>unixepoch()")
    .bind(row.id,codeHash).first<{id:string}>();
  if (!link) return null;
  return changeQuotation(row,action,actor,row.version,comment,{shareId:link.id,codeHash});
}
