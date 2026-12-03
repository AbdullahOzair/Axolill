import type { Metadata } from "next";

import { ClientsView } from "@/components/admin/clients-view";

export const metadata: Metadata = { title: "Clients — Axonill Admin" };

export default async function Page({searchParams}:{searchParams:Promise<{client?:string}>}) {
  const {client}=await searchParams;
  return <ClientsView initialClientId={typeof client === "string" && /^[\w-]{1,180}$/.test(client) ? client : undefined} />;
}
