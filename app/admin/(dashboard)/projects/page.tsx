import type { Metadata } from "next";

import { ProjectsView } from "@/components/admin/projects-view";

export const metadata: Metadata = { title: "Projects — Axonill Admin" };

export default async function Page({ searchParams }: { searchParams: Promise<{ open?: string | string[] }> }) {
  const { open } = await searchParams;
  return <ProjectsView initialOpen={typeof open === "string" ? open : undefined} />;
}
