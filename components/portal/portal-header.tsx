"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import { ConnectAccountMenu } from "@/components/connect/account-menu";
import { ConnectHeaderActions } from "@/components/connect/header-actions";
import { ChatBadge } from "@/components/connect/messaging-live";
import { Skeleton } from "@/components/ui/skeleton";
import layout from "@/components/site-layout.module.css";
import { useSession } from "@/lib/auth-client";

const links = [
  { label: "Overview", href: "/portal" },
  { label: "Requests", href: "/portal/requests" },
  { label: "Quotations", href: "/portal/quotations" },
  { label: "Messages", href: "/portal/messages" },
  { label: "Calendar", href: "/portal/book" },
] as const;

export function PortalHeader() {
  const path = usePathname();
  const { data, isPending } = useSession();

  return <header className="connect-client-header sticky top-0 z-40 border-b border-border/60 bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
    <div className={`${layout.content} flex h-16 items-center justify-between gap-2 sm:gap-4`}>
      <Link href="/portal" aria-label="Axonill Client Portal"
        className="flex shrink-0 items-center gap-1.5 rounded-lg font-heading text-base font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring sm:gap-2 sm:text-lg">
        <BrandMark size={30} priority />Axonill
      </Link>
      <nav aria-label="Client portal" className="hidden min-w-0 items-center gap-0.5 md:flex lg:gap-1">
        {links.map(({ label, href }) => <Link key={href} href={href}
          aria-current={path === href || (href !== "/portal" && path.startsWith(`${href}/`)) ? "page" : undefined}
          className="rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-brand-secondary/10 aria-[current=page]:text-brand-secondary dark:aria-[current=page]:text-blue-400 lg:px-3">
          {label}{href === "/portal/messages" && <span className="ml-1"><ChatBadge /></span>}
        </Link>)}
      </nav>
      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
        <ConnectHeaderActions area="/portal" />
        {isPending ? <Skeleton className="size-10 rounded-lg" /> : data?.user ?
          <ConnectAccountMenu area="/portal" {...data.user} /> :
          <Link href="/login?next=%2Fportal" prefetch={false} className="rounded-lg px-2 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">Log in</Link>}
      </div>
    </div>
  </header>;
}
