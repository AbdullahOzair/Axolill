import type { Metadata } from "next";

import { ProjectsView } from "@/components/admin/projects-view";

export const metadata: Metadata = { title: "Projects — Axonill Admin" };

export default async function Page({searchParams}:{searchParams:Promise<{connect?:string}>}) {
  const {connect}=await searchParams;
  return <ProjectsView connect={typeof connect==="string"?connect:undefined} />;
}
