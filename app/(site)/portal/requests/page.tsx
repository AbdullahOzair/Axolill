import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listPortalRequests } from "@/lib/portal-requests";
import { RequestsPanel } from "@/components/portal/portal-dashboard";
import layout from "@/components/site-layout.module.css";

export const dynamic = "force-dynamic";

export default async function Requests({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const { request } = await searchParams;
  const callback = request ? "/portal/requests?" + new URLSearchParams({request}) : "/portal/requests";
  const { user } = await requireUser(callback);
  if (user.role === "admin") redirect("/admin");

  return (
    <div className={`${layout.content} ${layout.section} client-portal`}>
      <h1 className="mb-5 font-heading text-2xl font-semibold sm:text-3xl">My requests</h1>
      <RequestsPanel requests={await listPortalRequests(user.id)} focusedRequest={request} newRequestHref="/portal/requests/new" />
    </div>
  );
}
