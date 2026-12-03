import { redirect } from "next/navigation";
import { getEnrollmentSession } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

export default async function WorkspaceEntry() {
  const session = await getEnrollmentSession();
  if (!session) redirect("/login?next=%2Fworkspace");
  redirect(session.user.role === "admin" ? "/admin" : "/portal");
}
