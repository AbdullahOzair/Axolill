import type { Metadata } from "next";

import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/api";
import { project } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { PortalDashboard } from "@/components/portal/portal-dashboard";

// Per-user + reads D1 at request time — never prerender.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Client Portal — Axonill",
  description:
    "Track your project stage, approve milestones, and review files and invoices.",
};

export default async function PortalPage({searchParams}:{searchParams:Promise<{project?:string;new?:string}>}) {
  // Server-side guard (getServerSession under the hood):
  // signed-out users are redirected to /login?next=/portal.
  const { project: id, new: newRequest } = await searchParams;
  if (id && !/^[a-zA-Z0-9_-]{1,180}$/.test(id)) notFound();
  const callback = new URLSearchParams();
  if (id) callback.set("project", id);
  if (newRequest === "1") callback.set("new", "1");
  const session = await requireUser(callback.size ? `/portal?${callback}` : "/portal");
  if (session.user.role==="admin") redirect("/admin");
  if (id && !await db().select({id:project.id}).from(project).where(and(eq(project.id,id),eq(project.clientId,session.user.id))).get()) notFound();
  const user = session.user;

  return (
    <PortalDashboard key={`${id ?? "primary"}:${newRequest === "1"}`} initialProjectId={id} startBrief={newRequest === "1"}
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        company: (user as { company?: string | null }).company ?? null,
      }}
    />
  );
}
