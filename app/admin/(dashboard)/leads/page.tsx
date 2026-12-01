import { redirect } from "next/navigation";

/**
 * The old "Contact leads" page. Client-portal briefs now live in the same pipeline
 * as Work With Us inquiries, so old links and bookmarks land there.
 */
export default function AdminLeadsPage() {
  redirect("/admin/conversions");
}
