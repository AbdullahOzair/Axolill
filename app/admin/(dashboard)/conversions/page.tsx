import type { Metadata } from "next";
import { ConversionsView } from "@/components/admin/conversions-view";

export const metadata: Metadata = { title: "Leads & Conversions — Axonill Admin" };

export default async function Page({searchParams}:{searchParams:Promise<{connect?:string}>}) {
  const {connect}=await searchParams;
  return <ConversionsView connect={typeof connect==="string"?connect:undefined}/>;
}
