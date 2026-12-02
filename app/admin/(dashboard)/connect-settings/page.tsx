import { requireAdmin } from "@/lib/auth";
import { ConnectSettings } from "@/components/connect/center";
export default async function Preferences() {
  await requireAdmin("/admin/connect-settings");
  return <ConnectSettings/>;
}
