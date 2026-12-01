import type { Metadata } from "next";

import { ClientsView } from "@/components/admin/clients-view";

export const metadata: Metadata = { title: "Clients — Axonill Admin" };

export default async function Page({ searchParams }: { searchParams: Promise<{ open?: string | string[] }> }) {
  const { open } = await searchParams;
  return <ClientsView initialOpen={typeof open === "string" ? open : undefined} />;
}
