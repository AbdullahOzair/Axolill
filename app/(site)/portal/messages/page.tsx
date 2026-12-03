import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { Messaging } from "@/components/connect/messaging";

export const metadata={title:"Messages — Axonill"};
export default async function Messages({searchParams}:{searchParams:Promise<{conversation?:string}>}) {
  const {conversation}=await searchParams;
  const initial=typeof conversation==="string"&&/^[a-f0-9-]{36}$/i.test(conversation)?conversation:undefined;
  const {user}=await requireUser(`/portal/messages${initial ? `?conversation=${initial}` : ""}`);
  if(user.role==="admin")redirect("/admin/messages");
  return <Messaging admin={false} userId={user.id} initial={initial}/>;
}
