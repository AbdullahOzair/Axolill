import { requireUser } from "@/lib/auth";
import { ConnectCenter } from "@/components/connect/center";
export default async function Alerts() {
  await requireUser("/portal/alerts");
  return <ConnectCenter/>;
}
