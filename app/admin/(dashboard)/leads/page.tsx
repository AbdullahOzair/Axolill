import type { Metadata } from "next";

import { LeadsView } from "@/components/admin/leads-view";

export const metadata: Metadata = { title: "Leads — Axonill Admin" };

export default async function AdminLeadsPage({searchParams}:{searchParams:Promise<{connect?:string}>}) {
  const {connect}=await searchParams;
  return <LeadsView connect={typeof connect==="string"?connect:undefined}/>;
}
