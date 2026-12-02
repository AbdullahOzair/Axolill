import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

export default async function WorkspaceEntry() {
  const session = await requireUser("/workspace");
  redirect(session.user.role === "admin" ? "/admin" : "/portal");
}
