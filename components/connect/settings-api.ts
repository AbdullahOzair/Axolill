import { fetchJson } from "@/lib/use-api";
import type { ConnectPreferences } from "@/lib/connect-model";

export const endpoint="/api/connect";
export const update = <T = unknown>(payload: object) => fetchJson<T>(endpoint, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
});
type Device={id:string;label:string;browser:string;platform:string;active:number;current:number;createdAt:number;succeededAt:number|null;failedAt:number|null};
export type Settings={preferences:ConnectPreferences;devices:Device[];publicKey:string|null};

type TestDelivery = {
  state: "queued" | "attempting" | "retry" | "accepted" | "expired" | "failed" | "skipped";
  providerStatus: number | null;
};
export async function checkTestDelivery(id: string, report: (message: string) => void) {
  const result = await fetchJson<TestDelivery>(`${endpoint}/test/${id}`, { cache: "no-store" });
  const code = result.providerStatus;
  const messages = {
    queued: "Test queued. Waiting for the delivery worker.",
    attempting: "Sending the test to your push provider.",
    retry: "Delivery attempt failed. A retry is scheduled.",
    accepted: "Push provider accepted the test. Check this device’s notifications.",
    expired: "This push subscription expired. Reconnect this device and try again.",
    failed: code ? `The push provider rejected the test (HTTP ${code}).` : "Push delivery failed before the provider responded.",
    skipped: "The test could not be sent. Check that push is enabled for this device.",
  };
  report(messages[result.state]);
  return result.state;
}

export async function sendTestNotification(deviceId: string, report: (message: string) => void, track: (id: string) => void) {
  if (!("Notification" in window) || Notification.permission !== "granted")
    throw new Error("Allow notifications for this app before sending a test.");
  const { id } = await update<{ id: string }>({ action: "test", id: deviceId });
  track(id);
  report("Test queued. Waiting for the delivery worker.");
  for (let attempt = 0; attempt < 6; attempt++) {
    const state = await checkTestDelivery(id, report);
    if (state !== "queued" && state !== "attempting") return;
    if (attempt < 5) await new Promise(resolve => setTimeout(resolve, 2000));
  }
}

const bytes=(key:string)=>Uint8Array.from(atob(key.replaceAll("-","+").replaceAll("_","/")),(char)=>char.charCodeAt(0));
export async function enableDevice(publicKey: string | null | undefined, label?: string) {
    if(!publicKey || !("Notification" in window) || !("PushManager" in window) || !navigator.serviceWorker)
      throw new Error("Push is unavailable on this browser or deployment.");
    let access=Notification.permission;
    if(access==="default")access=await Notification.requestPermission();
    if(access!=="granted")throw new Error("Allow notifications in this browser or continue using the notification center.");
    const worker=await navigator.serviceWorker.getRegistration("/");
    if(!worker?.active)throw new Error("The app is still getting ready. Refresh and try again.");
    const applicationServerKey=bytes(publicKey);
    let subscribed=await worker.pushManager.getSubscription();
    const oldKey=subscribed?.options.applicationServerKey;
    if(oldKey && (new Uint8Array(oldKey).length!==applicationServerKey.length ||
      new Uint8Array(oldKey).some((byte,index)=>byte!==applicationServerKey[index]))) {
      await subscribed?.unsubscribe();subscribed=null;
    }
    subscribed??=await worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
    const payload=subscribed.toJSON();
  const agent = navigator.userAgent;
  const browser = /Edg/i.test(agent) ? "Edge" : /Chrome|CriOS/i.test(agent) ? "Chrome" : /Firefox|FxiOS/i.test(agent) ? "Firefox" : /Safari/i.test(agent) ? "Safari" : "Browser";
  const platform = isAppleMobile() ? "iOS or iPadOS" : /Android/i.test(agent) ? "Android" :
    /Windows/i.test(agent) ? "Windows" : /Macintosh/i.test(agent) ? "macOS" : /Linux/i.test(agent) ? "Linux" : "this device";
  await update({ action: "device", subscription: {
    endpoint: payload.endpoint, p256dh: payload.keys?.p256dh, auth: payload.keys?.auth,
    browser, platform, label: label ?? browser + " on " + platform,
  } });
}

export function isAppleMobile() {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}
