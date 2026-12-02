import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { markConnect, noticeForUser, notificationDestination, notificationId } from "@/lib/connect-store";
export const dynamic = "force-dynamic";
export async function GET(request: Request, {params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  if (!notificationId.test(id)) redirect("/workspace");
  const session=await requireUser("/connect/open/"+id);
  const actor={id:session.user.id,role:session.user.role==="admin"?"admin" as const:"client" as const,name:session.user.name,email:session.user.email};
  const notice=await noticeForUser(id,actor.id);
  const dest=notice && await notificationDestination(notice,actor);
  if (notice && dest) {
    const site=request.headers.get("sec-fetch-site");
    if ((!site || site==="same-origin" || site==="none") && !request.headers.has("next-router-prefetch"))
      await markConnect(actor.id,"read",id);
    redirect(dest);
  }
  redirect((actor.role==="admin"?"/admin":"/portal")+"/alerts?unavailable=1");
}
