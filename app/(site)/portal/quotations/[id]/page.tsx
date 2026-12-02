import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { ownedConnectQuote } from "@/lib/connect-quotation";
import { publicQuotation } from "@/lib/quotation-public";
import { QuotationDocument } from "@/components/quotation-document";
import { PrintQuotation, QuotationClientResponse } from "@/components/quotation-client-response";
import "@/components/admin/quotes/quotes.css";
export const dynamic="force-dynamic";
export const metadata={ robots:{index:false,follow:false} };
export default async function Quote({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  const {user}=await requireUser("/portal/quotations/"+id);
  const item=await ownedConnectQuote(id,user.id);
  if(!item)notFound();
  const endpoint="/api/connect-quotation/"+id;
  return <main className="quote-public quote-stack"><div className="quote-actions quote-no-print">
    <a href={endpoint+"?view=1"} target="_blank" rel="noreferrer">Preview PDF</a><a href={endpoint}>Download PDF</a><PrintQuotation/></div>
    <QuotationDocument quote={publicQuotation({...item.row,status:item.status})}/>
    <QuotationClientResponse endpoint={endpoint} status={item.status}/>
  </main>;
}
