"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { ClipboardList, FolderOpen, Home, Menu, MessageSquare, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useConnectInstallCapture } from "./install";
import { ChatBadge, MessagingProvider } from "./messaging-live";
import { toast } from "sonner";
import "./connect.css";

export const connectChanged = () => window.dispatchEvent(new Event("connect-changed"));

type ConnectAccount = { area: "/admin" | "/portal"; unread: number; hasProjects: boolean };
const ConnectAccountContext = createContext<ConnectAccount | null>(null);

export function useConnectUnread(area: ConnectAccount["area"]) {
  const account = useContext(ConnectAccountContext);
  return account?.area === area ? account.unread : 0;
}

export function ConnectRuntime({ children }: { children: ReactNode }) {
  const path = usePathname();
  const admin = path === "/admin" || path.startsWith("/admin/") &&
    path !== "/admin/login" && path !== "/admin/enroll-mfa";
  const workspace = admin || path === "/portal" || path.startsWith("/portal/");
  const root = admin ? "/admin" : "/portal";
  const [account, setAccount] = useState<ConnectAccount | null>(null);
  const [update, setUpdate] = useState<ServiceWorker | null>(null);
  const [notice, setNotice] = useState("");
  const [more, setMore] = useState(false);
  const live = useRef(false);
  const onConnectionChange = useCallback((connected: boolean) => { live.current = connected; }, []);
  useConnectInstallCapture();

  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    let registration: ServiceWorkerRegistration | undefined;
    let checkingWorker: ServiceWorker | null = null;
    let alive = true;
    let lastCheck = 0;
    const inspect = () => {
      if (!alive || !registration) return;
      if (registration.waiting && sw.controller) setUpdate(registration.waiting);
      if (registration.installing && registration.installing !== checkingWorker) {
        checkingWorker?.removeEventListener("statechange", inspect);
        checkingWorker = registration.installing;
        checkingWorker.addEventListener("statechange", inspect);
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "CONNECT_OPEN" && /^\/connect\/open\/[a-f0-9]{32}$/i.test(event.data.path)) setNotice(event.data.path);
    };
    const checkForUpdate = () => {
      if (!registration || document.hidden || Date.now() - lastCheck < 60_000) return;
      lastCheck = Date.now();
      inspect();
      void registration.update().catch(() => undefined);
    };
    const onControllerChange = () => setUpdate(null);
    sw.addEventListener("message", onMessage);
    sw.addEventListener("controllerchange", onControllerChange);
    document.addEventListener("visibilitychange", checkForUpdate);
    window.addEventListener("online", checkForUpdate);
    void sw.register("/connect-sw.js", { scope: "/", updateViaCache: "none" }).then((value) => {
      if (!alive) return;
      registration = value;
      lastCheck = Date.now();
      inspect();
      value.addEventListener("updatefound", inspect);
    }).catch(() => undefined);
    return () => {
      alive = false;
      registration?.removeEventListener("updatefound", inspect);
      checkingWorker?.removeEventListener("statechange", inspect);
      sw.removeEventListener("message", onMessage);
      sw.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", checkForUpdate);
      window.removeEventListener("online", checkForUpdate);
    };
  }, []);
  useEffect(() => {
    if (!workspace) return;
    let alive = true;
    let loading = false;
    let initialized = false;
    let unauthorized = false;
    let lastSuccessfulCheck = 0;
    const seen = new Map<string, number>();
    async function refresh() {
      if (document.hidden || loading || unauthorized) return;
      loading = true;
      try {
        const response = await fetch("/api/connect?count=1&recent=1", { cache: "no-store" });
        if (!alive) return;
        unauthorized = response.status === 401 || response.status === 403;
        const account = response.ok ? await response.json() as {unread:number;hasProjects:boolean;recent?:{id:string;title:string;body:string;createdAt:number}[]} : null;
        if (!alive) return;
        const count=account?.unread??0;
        setAccount({ area: root, unread: count, hasProjects: Boolean(account?.hasProjects) });
        if (account) {
          lastSuccessfulCheck = Date.now();
          for (const [id, timestamp] of seen) if (timestamp < Date.now()/1000-125) seen.delete(id);
          for (const item of [...(account.recent ?? [])].reverse()) {
            if (initialized && !seen.has(item.id) && /^[a-f0-9]{32}$/i.test(item.id)) {
              toast(item.title, { id: `connect-${item.id}`, description:item.body, position:"top-right", duration:5000, closeButton:true,
                action:{label:"Open",onClick:()=>window.location.assign(`/connect/open/${item.id}`)} });
            }
            seen.set(item.id,item.createdAt);
          }
          initialized = true;
        }
        if (count) await navigator.setAppBadge?.(count);
        else await navigator.clearAppBadge?.();
      } catch { /* Browser badges are optional. */ } finally { loading=false; }
    }
    void refresh();
    const timer = window.setInterval(() => {
      if (!live.current || Date.now() - lastSuccessfulCheck >= 60_000) void refresh();
    }, 15_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("connect-changed", refresh);
    window.addEventListener("connect-notified", refresh);
    document.body.classList.add("connect-workspace");
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("connect-changed", refresh);
      window.removeEventListener("connect-notified", refresh);
      document.body.classList.remove("connect-workspace");
    };
  }, [workspace, root]);
  const hasProjects = account?.area === "/portal" && account.hasProjects;
  const portalSection = (id: string) => `${path === "/portal" ? "" : "/portal"}#${id}`;
  const links = admin
    ? [{ label: "Home", url: root, icon: Home }, { label: "Clients", url: "/admin/clients", icon: Users }, { label: "Projects", url: "/admin/projects", icon: FolderOpen }]
    : [{ label: "Home", url: root, icon: Home }, { label: hasProjects ? "Projects" : "Meetings", url: portalSection(hasProjects ? "connect-projects" : "connect-meetings"), icon: hasProjects ? FolderOpen : ClipboardList }, { label: "Requests", url: "/portal/requests", icon: ClipboardList }, { label: "Messages", url: "/portal/messages", icon: MessageSquare }];
  return <MessagingProvider enabled={workspace} onConnectionChange={onConnectionChange}><ConnectAccountContext.Provider value={workspace ? account : null}>
    {children}
    {workspace && <>
      <nav className="connect-bottom" aria-label="Workspace shortcuts">
        {links.map(({ label, url, icon: Icon }) => <Link key={label} href={url} aria-current={url === path || (url !== root && path.startsWith(`${url}/`)) ? "page" : undefined}><span className="relative"><Icon size={18} aria-hidden="true" />{label === "Messages" && <span className="absolute -top-2 left-3"><ChatBadge /></span>}</span>{label}</Link>)}
        <button type="button" onClick={() => setMore(true)} aria-expanded={more}><Menu size={18}/>More</button>
      </nav>
      <Dialog open={more} onOpenChange={setMore}>
        <DialogContent className="connect-dialog"><DialogTitle>Workspace menu</DialogTitle><DialogDescription>Go to a section of Axonill Connect.</DialogDescription>
          <div className="connect-menu">
            {(admin ? [["Quotations","/admin/quotations"],["Inquiries","/admin/conversions"],["Contact leads","/admin/leads"],["Meetings","/admin/meetings"],["Calendar settings","/admin/settings/calendar"],["Invoices by project","/admin/projects"]]
              : [["Project brief or progress","/portal"],["Start a new project request","/portal/requests/new"],["Quotations","/portal/quotations"],...(hasProjects ? [["Milestones",portalSection("connect-milestones")],["Files",portalSection("connect-files")],["Invoices",portalSection("connect-invoices")]] : []),["Meetings",portalSection("connect-meetings")],["Scheduling calendar","/portal/book"]])
              .map(([label,url]) =>
                <Link key={label} href={url} onClick={() => setMore(false)}>{label}</Link>)}
            {admin && <Link href={`${root}/messages`} onClick={() => setMore(false)}>Messages <ChatBadge /></Link>}
          </div>
        </DialogContent>
      </Dialog>
    </>}
    {(notice || (workspace && update)) && <aside className="connect-update" aria-live="polite">
      {notice ? <><span>Notification ready to open.</span><Link href={notice} prefetch={false} onClick={() => setNotice("")}>Open</Link><button onClick={() => setNotice("")}>Dismiss</button></>
        : <><span>App update available. Save your work before refreshing.</span><button onClick={() => {
          if (!window.confirm("Refresh Axonill Connect now? Save any unfinished work first.")) return;
          navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
          update?.postMessage("CONNECT_ACTIVATE");
        }}>Refresh</button><button onClick={() => setUpdate(null)}>Later</button></>}
    </aside>}
  </ConnectAccountContext.Provider></MessagingProvider>;
}

export function ConnectHeading({ title, children }: { title: string; children: ReactNode }) {
  const path = usePathname();
  const root = path.startsWith("/admin/") ? "/admin" : "/portal";
  return <section className="connect-page">
    <header><div><Link href={root}>Workspace</Link><h1>{title}</h1></div>
    </header>{children}
  </section>;
}
