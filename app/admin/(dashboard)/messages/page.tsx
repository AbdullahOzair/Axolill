import { requireAdmin } from "@/lib/auth";
import { Messaging } from "@/components/connect/messaging";

export const metadata={title:"Messages — Axonill Admin"};
export default async function Messages({searchParams}:{searchParams:Promise<{conversation?:string}>}) {
  const {conversation}=await searchParams;
  const initial=typeof conversation==="string"&&/^[a-f0-9-]{36}$/i.test(conversation)?conversation:undefined;
  const {user}=await requireAdmin(`/admin/messages${initial ? `?conversation=${initial}` : ""}`);
  return <Messaging admin userId={user.id} initial={initial}/>;
}
