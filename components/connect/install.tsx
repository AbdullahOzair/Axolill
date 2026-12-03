"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { isAppleMobile } from "./settings-api";

interface BrowserInstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let browserPrompt: BrowserInstallPrompt | undefined;
let installedInTab = false;
const installedEvent = "connect-app-installed";

export function useConnectInstallCapture() {
  useEffect(() => {
    const capture = (event: Event) => {
      event.preventDefault();
      browserPrompt = event as BrowserInstallPrompt;
      installedInTab = false;
      window.dispatchEvent(new Event(installedEvent));
    };
    const installed = () => {
      browserPrompt = undefined;
      installedInTab = true;
      window.dispatchEvent(new Event(installedEvent));
    };
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
}

function installationHelp() {
  const { userAgent } = navigator;
  if (isAppleMobile()) {
    return "Open this page in Safari. Tap Share, then Add to Home Screen. If shown, turn on Open as Web App before tapping Add.";
  }
  if (/Android/i.test(userAgent)) {
    return "Open this page in Chrome. Open the browser menu, choose Add to Home screen, then select Install if offered.";
  }
  if (/Edg\//.test(userAgent)) return "Use the install icon in the Edge address bar, or open More tools, then Apps, then Install this site as an app.";
  if (/Chrome\//.test(userAgent)) return "Use the install icon in the Chrome address bar, or choose Cast, save and share, then Install page as app in the Chrome menu.";
  if (/Macintosh.*Safari/i.test(userAgent) && !/Firefox/i.test(userAgent)) return "In Safari on macOS, choose File, then Add to Dock if available.";
  return "If your browser offers an install option, use its address bar or browser menu. You can also open this page in Chrome, Edge, or Safari on a supported device.";
}

export function InstallConnect({ settings = false }: { settings?: boolean }) {
  const [show, setShow] = useState(false);
  const [help, setHelp] = useState("");
  const [prompting, setPrompting] = useState(false);
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    const mode = window.matchMedia("(display-mode: standalone)");
    const ios = navigator as Navigator & { standalone?: boolean };
    const read = () => {
      const standalone = mode.matches || ios.standalone === true;
      setStandalone(standalone);
      setShow(!standalone && !installedInTab);
    };
    read();
    mode.addEventListener("change", read);
    window.addEventListener(installedEvent, read);
    return () => {
      mode.removeEventListener("change", read);
      window.removeEventListener(installedEvent, read);
    };
  }, []);

  async function install() {
    if (!browserPrompt) {
      setHelp(installationHelp());
      return;
    }
    const prompt = browserPrompt;
    browserPrompt = undefined;
    setPrompting(true);
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === "accepted") {
        installedInTab = true;
        setShow(false);
      }
    } catch {
      setHelp(installationHelp());
    } finally {
      setPrompting(false);
    }
  }

  if (!show) return settings && standalone ? <span className="text-sm font-medium text-brand-secondary dark:text-blue-400">App installed</span> : null;
  return <>
    <Button type="button" variant="outline" disabled={prompting} aria-label="Install Axonill Connect"
      title="Install Axonill Connect" className={settings ? "h-11 justify-self-start" : "connect-header-install size-10 shrink-0 border-brand-secondary/30 text-foreground lg:w-auto lg:gap-2 lg:px-3"}
      onClick={() => void install()}>
      <Download aria-hidden="true" className="size-[18px] text-brand-secondary dark:text-blue-400" />
      {settings ? "Install App" : <span className="hidden lg:inline">Install Axonill Connect</span>}
    </Button>
    <Dialog open={Boolean(help)} onOpenChange={(open) => { if (!open) setHelp(""); }}>
      <DialogContent className="connect-dialog sm:max-w-md">
        <DialogTitle>Install Axonill Connect</DialogTitle>
        <DialogDescription className="pr-6">{help}</DialogDescription>
      </DialogContent>
    </Dialog>
  </>;
}
