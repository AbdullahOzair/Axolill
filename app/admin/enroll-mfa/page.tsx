import { redirect } from "next/navigation";
import { SecuritySettings } from "@/components/admin/security-settings";
import { getEnrollmentSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminMfaEnrollment() {
  const active = await getEnrollmentSession();
  if (active?.user.role !== "admin") redirect("/admin/login");
  if (active.user.twoFactorEnabled) redirect("/admin");
  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <SecuritySettings initialEnabled={false} mandatory enrollmentOnly />
    </main>
  );
}
