"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";
import { InstallConnect } from "./install";
import { useConnectUnread } from "./runtime";
import { useMobileSettingsVisibility } from "./mobile-settings-visibility";

export function ConnectHeaderActions({ area }: { area: "/admin" | "/portal" }) {
  const path = usePathname();
  const unread = useConnectUnread(area);
  const mobile = useMobileSettingsVisibility();
  const href = `${area}/alerts`;
  return <>
    <ThemeToggle className="size-10 shrink-0" />
    {!(area === "/portal" && path === "/portal/connect-settings" && mobile) && <InstallConnect />}
    <Link href={href} aria-current={path === href ? "page" : undefined}
      aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      className={cn(buttonVariants({ variant: "ghost", size: "icon" }),
        "relative size-10 shrink-0 aria-[current=page]:bg-brand-secondary/10 aria-[current=page]:text-brand-secondary dark:aria-[current=page]:text-blue-400")}>
      <Bell aria-hidden="true" className="size-[18px]" />
      {unread > 0 && <span aria-hidden="true" className="absolute top-0.5 right-0.5 min-w-4 rounded-full bg-brand-secondary px-0.5 text-center text-[10px] leading-4 font-semibold text-white">
        {unread > 99 ? "99+" : unread}
      </span>}
    </Link>
  </>;
}
