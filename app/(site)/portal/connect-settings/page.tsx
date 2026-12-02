import { requireUser } from "@/lib/auth";
import { ConnectSettings } from "@/components/connect/center";
export default async function Preferences() {
  await requireUser("/portal/connect-settings");
  return <ConnectSettings/>;
}
