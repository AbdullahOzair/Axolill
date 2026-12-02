import type { Metadata } from "next";

import { MeetingsView } from "@/components/admin/meetings-view";

export const metadata: Metadata = { title: "Meetings — Axonill Admin" };

export default async function Page({searchParams}:{searchParams:Promise<{connect?:string}>}) {
  const {connect}=await searchParams;
  return <MeetingsView connect={typeof connect==="string"?connect:undefined}/>;
}
