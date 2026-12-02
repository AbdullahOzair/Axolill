import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";

export default async function NewRequest() {
  const { user } = await requireUser("/portal/requests/new");
  redirect(user.role === "admin" ? "/admin" : "/portal?new=1#intake-form");
}
