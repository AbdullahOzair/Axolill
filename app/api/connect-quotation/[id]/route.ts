import { z } from "zod";
import { forbidden,json,notFound,parseBody,requireClient } from "@/lib/api";
import { quoteHandler } from "@/lib/quotation-api";
import { quotationPdfResponse } from "@/lib/quotation-pdf";
import { publicQuotation } from "@/lib/quotation-public";
import { ownedConnectQuote,respondConnectQuote } from "@/lib/connect-quotation";
import { limitEndpoint } from "@/lib/rate-limit";
type Context = {params:Promise<{id:string}>};
export const dynamic="force-dynamic";
export const GET=quoteHandler("connect.quote.pdf",async(request:Request,{params}:Context)=>{
  const auth=await requireClient();
  if(auth instanceof Response)return auth;
  const limit=await limitEndpoint(request,"quote_pdf",auth.user.id);
  if(limit)return limit;
  const item=await ownedConnectQuote((await params).id,auth.user.id);
  return item?quotationPdfResponse(publicQuotation({...item.row,status:item.status}),request):notFound();
});
export const POST=quoteHandler("connect.quote.response",async(request:Request,{params}:Context)=>{
  const auth=await requireClient(request);
  if(auth instanceof Response)return auth;
  const limit=await limitEndpoint(request,"quote_response",auth.user.id);
  if(limit)return limit;
  const body=await parseBody(request,z.object({action:z.enum(["accept","decline","revise"]),code:z.string().trim().toLowerCase().regex(/^[a-f0-9]{32}$/),comment:z.string().trim().max(1200).default("")}));
  if(body instanceof Response)return body;
  const item=await ownedConnectQuote((await params).id,auth.user.id);
  if(!item)return notFound();
  const result=await respondConnectQuote(item.row,auth.user.id,body.action,body.code,body.comment);
  return result?json({quote:publicQuotation(result)}):forbidden("The recipient code is invalid or expired.");
});
