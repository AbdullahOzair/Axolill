"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Bell, Clock, Layers3, Smartphone } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button, buttonVariants } from "@/components/ui/button";
import { fetchJson } from "@/lib/use-api";
import type { ConnectPreferences } from "@/lib/connect-model";
import { InstallConnect } from "./install";
import { useMobileSettingsVisibility } from "./mobile-settings-visibility";
import { checkTestDelivery, enableDevice, endpoint, isAppleMobile, sendTestNotification, update, type Settings } from "./settings-api";
import "./client-settings.css";

const groups = [
  { label: "Messages", description: "New messages and replies", keys: ["messages"] },
  { label: "Project Updates", description: "Projects, milestones and files", keys: ["projects", "milestones", "files"] },
  { label: "Billing & Payments", description: "Quotations, invoices and payments", keys: ["quotations", "invoices"] },
  { label: "Meetings & Reminders", description: "Upcoming meetings and meeting reminders", keys: ["meetings"] },
  { label: "Support & Requests", description: "Support tickets and client requests", keys: ["support", "requests"] },
  { label: "Announcements", description: "General Axonill updates", keys: ["announcements"] },
] as const satisfies ReadonlyArray<{ label: string; description: string; keys: ReadonlyArray<ConnectPreferences["categories"][number]> }>;

function Toggle({ label, detail, checked, mixed, disabled, onChange }: {
  label: string; detail?: string; checked: boolean; mixed?: boolean; disabled: boolean; onChange: (value: boolean) => void;
}) {
  return <label className="client-app-row">
    <span><strong>{label}</strong>{detail && <small>{detail}</small>}</span>
    <input className="client-app-switch" type="checkbox" role="switch" checked={checked} disabled={disabled}
      data-partial={mixed || undefined} onChange={(event) => onChange(event.target.checked)} />
  </label>;
}

export function ClientSettings() {
  const mobile = useMobileSettingsVisibility();
  const router = useRouter();
  useEffect(() => { if (mobile === false) router.replace("/portal"); }, [mobile, router]);
  return mobile ? <MobileSettings /> : null;
}

function MobileSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [prefs, setPrefs] = useState<ConnectPreferences | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("unsupported");
  const [apple, setApple] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ message: "", error: false });
  const [testId, setTestId] = useState<string | null>(null);
  const pending = useRef(false);
  const revision = useRef(0);

  const refresh = useCallback(async (replace = false, signal?: AbortSignal) => {
    const id = ++revision.current;
    const result = await fetchJson<Settings>(`${endpoint}/devices`, { cache: "no-store", signal });
    if (id !== revision.current || signal?.aborted) return;
    setApple(isAppleMobile());
    setPermission("Notification" in window && "PushManager" in window ? Notification.permission : "unsupported");
    setSettings(result);
    setPrefs((prior) => replace || !prior ? result.preferences : prior);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    function refreshVisible() {
      if (!document.hidden && !pending.current) void refresh(true, controller.signal).catch(() => undefined);
    }
    void refresh(false, controller.signal).catch(() => {
      if (!controller.signal.aborted) setFeedback({ message: "Couldn’t load settings.", error: true });
    });
    const timer = window.setInterval(refreshVisible, 30_000);
    window.addEventListener("focus", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [refresh]);

  async function run(action: () => Promise<void>, success?: string) {
    if (pending.current) return;
    pending.current = true;
    revision.current++;
    setBusy(true);
    setFeedback({ message: "", error: false });
    try {
      await action();
      if (success) setFeedback({ message: success, error: false });
    } catch (error) {
      setFeedback({ message: error instanceof Error ? error.message : "Please try again.", error: true });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function save(config: Partial<ConnectPreferences>) {
    if (!prefs) return;
    const previous = prefs;
    void run(async () => {
      setPrefs({ ...previous, ...config });
      try {
        const result = await update<{ preferences: ConnectPreferences }>({ action: "client-preferences", config });
        setPrefs(result.preferences);
      } catch (error) {
        setPrefs(previous);
        throw error;
      }
    }, "Saved");
  }

  const current = settings?.devices.find((device) => device.current && device.active);
  function connectDevice() {
    void run(async () => {
      try { await enableDevice(settings?.publicKey); }
      finally { if ("Notification" in window) setPermission(Notification.permission); }
      await refresh(true);
    }, "Notifications enabled on this device");
  }

  const reportTest = (message: string) => setFeedback({ message, error: false });

  const permissionStatus = permission === "denied" ? "Blocked" : permission === "unsupported" ? "Unavailable" :
    current && prefs?.enabled && permission === "granted" ? "Enabled" : permission === "default" ? "Permission Required" : "Disabled";

  return <section className="client-app-settings" aria-labelledby="client-settings-heading">
    <header className="flex items-center gap-2">
      <Link href="/portal" aria-label="Back to Client Portal" className={buttonVariants({ variant: "ghost", size: "icon", className: "size-11" })}><ArrowLeft aria-hidden="true" /></Link>
      <h1 id="client-settings-heading" className="font-heading text-xl font-semibold">App &amp; Notifications</h1>
    </header>
    <section className="client-app-card grid gap-3 p-4">
      <div className="flex items-center gap-3">
        <Image src="/icons/icon-512.png" width={46} height={46} className="shrink-0 rounded-xl" alt="" />
        <div><h2 className="font-semibold">Axonill Connect</h2><p className="text-sm text-muted-foreground">Stay connected with your projects, messages and updates.</p></div>
      </div>
      <InstallConnect settings />
    </section>
    {feedback.message && <p className={feedback.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
      role={feedback.error ? "alert" : "status"}>{feedback.message}</p>}
    {!prefs || !settings ? <p role="status" className="p-2 text-sm text-muted-foreground">{feedback.error ? <Button variant="outline" onClick={() => void run(() => refresh(true), "Settings loaded")}>Try again</Button> : "Loading settings…"}</p> : <>
      <section className="client-app-card">
        <h2 className="client-app-title"><Bell aria-hidden="true" />Notifications</h2>
        <Toggle label="Push notifications" detail={permissionStatus} checked={prefs.enabled} disabled={busy}
          onChange={(value) => { if (value && (!current || permission !== "granted")) connectDevice(); else save({ enabled: value }); }} />
        {permission === "denied" && <p className="client-app-help">Allow Axonill Connect notifications in your browser or device settings. Check that banners and Lock Screen alerts are enabled.</p>}
        {permission === "unsupported" && <p className="client-app-help">{apple ? "Open the app from your Home Screen to enable push notifications." : "Push notifications are unavailable in this browser."}</p>}
        <div className="flex flex-wrap gap-2 px-4 pb-3 text-sm">
          <span className="w-full text-muted-foreground">This device {current ? "is registered" : "is not registered"}.</span>
          {!settings.publicKey && <span className="text-muted-foreground">Push delivery is awaiting deployment configuration.</span>}
          {(!current || (current.failedAt ?? 0) > (current.succeededAt ?? 0)) && permission !== "denied" && permission !== "unsupported" &&
            <Button variant="outline" size="sm" disabled={busy || !settings.publicKey} onClick={connectDevice}>{current ? "Reconnect this device" : "Enable on this device"}</Button>}
          {current && <Button variant="outline" size="sm" disabled={busy || !prefs.enabled || permission !== "granted" || !settings.publicKey}
            onClick={() => void run(async () => {
              await sendTestNotification(current.id, reportTest, setTestId);
              await refresh();
            })}>Send test notification</Button>}
          {testId && <Button variant="outline" size="sm" disabled={busy} onClick={() => void run(async () => {
            await checkTestDelivery(testId, reportTest);
            await refresh();
          })}>Check test status</Button>}
        </div>
        {permission !== "unsupported" && <Toggle label="Notification sound" detail="When supported by your device" checked={prefs.sound} disabled={busy} onChange={(sound) => save({ sound })} />}
        <Toggle label="Show notification previews" detail="Show update details on this device’s lock screen" checked={prefs.sensitive} disabled={busy} onChange={(sensitive) => save({ sensitive })} />
      </section>
      <Accordion multiple className="gap-3">
        <AccordionItem className="client-app-card" value="categories">
          <AccordionTrigger className="client-app-title"><Layers3 aria-hidden="true" />Notification Categories</AccordionTrigger>
          <AccordionContent className="pb-0">
            {groups.map((group) => {
              const total = group.keys.filter((key) => prefs.categories.includes(key)).length;
              return <Toggle key={group.label} label={group.label} checked={total === group.keys.length}
                mixed={total > 0 && total < group.keys.length} detail={group.description + (total > 0 && total < group.keys.length ? " · Some enabled" : "")}
                disabled={busy} onChange={(enabled) => save({ categories: enabled ? [...new Set([...prefs.categories, ...group.keys])] :
                  prefs.categories.filter((key) => !group.keys.some((groupKey) => groupKey === key)) })} />;
            })}
          </AccordionContent>
        </AccordionItem>
      </Accordion>
      <section className="client-app-card">
        <h2 className="client-app-title"><Clock aria-hidden="true" />Quiet Hours</h2>
        <Toggle label="Pause push during quiet hours" checked={prefs.quiet} disabled={busy} onChange={(quiet) =>
          save(quiet ? { quiet, zone: Intl.DateTimeFormat().resolvedOptions().timeZone || prefs.zone } : { quiet })} />
        {prefs.quiet && <div className="grid grid-cols-2 gap-3 px-4 pb-4">
          {([ ["start", "From"], ["end", "Until"] ] as const).map(([key, label]) => <label key={key} className="grid min-w-0 gap-1 text-sm">
            {label}<input key={prefs[key]} type="time" defaultValue={prefs[key]} disabled={busy} onBlur={(event) => {
              const value = event.currentTarget.value;
              event.currentTarget.value = prefs[key];
              if (value && value !== prefs[key]) save({ [key]: value, zone: Intl.DateTimeFormat().resolvedOptions().timeZone || prefs.zone });
            }} />
          </label>)}
          <p className="col-span-2 text-xs text-muted-foreground">{prefs.zone.replaceAll("_", " ")}{prefs.start > prefs.end ? " · Ends the next day" : ""}</p>
        </div>}
      </section>
      <Accordion>
        <AccordionItem className="client-app-card" value="devices">
          <AccordionTrigger className="client-app-title"><Smartphone aria-hidden="true" />Connected Devices <span className="text-xs text-muted-foreground">{settings.devices.length}</span></AccordionTrigger>
          <AccordionContent className="pb-0">
            {settings.devices.length ? <ul>{settings.devices.map((device) => <li key={device.id} className="client-app-row flex-wrap">
              <span><strong>{[device.browser, device.platform].filter(Boolean).join(" · ") || device.label}</strong>
                <small>{device.current ? "This device · " : ""}{!device.active ? "Disconnected" : (device.failedAt ?? 0) > (device.succeededAt ?? 0) ? "Delivery issue" : prefs.enabled ? "Notifications enabled" : "Notifications disabled"}</small></span>
              <Button type="button" variant="ghost" disabled={busy} className="min-h-11 text-destructive" onClick={() => {
                if (!window.confirm("Disconnect this device?")) return;
                void run(async () => {
                  await update({ action: "remove", id: device.id });
                  if (device.current) {
                    try {
                      const worker = await navigator.serviceWorker?.getRegistration("/");
                      await (await worker?.pushManager.getSubscription())?.unsubscribe();
                    } catch { /* The server has already revoked delivery. */ }
                  }
                  await refresh();
                }, "Device disconnected");
              }}>Disconnect</Button>
            </li>)}</ul> : <p className="client-app-help">No connected devices yet.</p>}
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </>}
  </section>;
}
