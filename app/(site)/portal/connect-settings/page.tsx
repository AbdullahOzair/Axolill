import { requireUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ClientSettings } from "@/components/connect/client-settings";
export default async function Preferences() {
  const session = await requireUser("/portal/connect-settings");
  if (session.user.role === "admin") redirect("/admin/connect-settings");
  return <ClientSettings />;
}
