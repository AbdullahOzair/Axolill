import { requireAdmin } from "@/lib/auth";
import { ConnectCenter } from "@/components/connect/center";
export default async function Alerts() {
  await requireAdmin("/admin/alerts");
  return <ConnectCenter/>;
}
