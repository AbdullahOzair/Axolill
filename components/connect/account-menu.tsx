"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ExternalLink, LayoutDashboard, LogOut, Settings } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { useMobileSettingsVisibility } from "./mobile-settings-visibility";
import { useMessaging } from "./messaging-live";

export function ConnectAccountMenu({ area, name, email, image }: {
  area: "/admin" | "/portal";
  name?: string | null;
  email?: string | null;
  image?: string | null;
}) {
  const [pending, setPending] = useState(false);
  const admin = area === "/admin";
  const mobile = useMobileSettingsVisibility();
  const { publicId } = useMessaging();
  const identity = name?.trim() || email?.split("@")[0] || "Account";
  const initials = identity.split(/[\s._-]+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const nameVisibility = admin ? "sm:block" : "xl:block";

  async function handleSignOut() {
    setPending(true);
    try {
      await signOut();
    } finally {
      // Drop the signed-in route cache after sign-out.
      window.location.href = "/";
    }
  }

  return <DropdownMenu>
    <DropdownMenuTrigger render={<button type="button" aria-label="Account menu"
      className="flex h-10 min-w-10 shrink-0 items-center justify-center gap-2 rounded-lg px-1 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:bg-accent sm:px-2" />}>
      <Avatar className="size-8">
        {image && <AvatarImage src={image} alt="" />}
        <AvatarFallback className="bg-gradient-to-br from-brand-secondary to-accent-cyan text-xs font-semibold text-white">{initials}</AvatarFallback>
      </Avatar>
      <span className={cn("hidden max-w-32 min-w-0 text-left leading-tight", nameVisibility)}>
        <span className="block truncate text-sm font-medium">{identity}</span>
        {admin && <span className="block text-xs text-muted-foreground">Admin</span>}
      </span>
      <ChevronDown aria-hidden="true" className={cn("hidden size-4 shrink-0 text-muted-foreground", nameVisibility)} />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" sideOffset={8} className="w-60">
      <DropdownMenuGroup>
        <DropdownMenuLabel className="flex flex-col gap-0.5 py-2">
          <span className="truncate text-sm font-medium">{identity}</span>
          {email && <span className="truncate text-xs font-normal text-muted-foreground">{email}</span>}
          {!admin && publicId && <span className="text-xs text-muted-foreground">Client ID {publicId}</span>}
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem render={<Link href={area} />}>
          <LayoutDashboard className="size-4" />{admin ? "Dashboard" : "Client portal"}
        </DropdownMenuItem>
        {(admin || mobile) && <DropdownMenuItem render={<Link href={`${area}/connect-settings`} />}>
          <Settings className="size-4" />App Settings
        </DropdownMenuItem>}
        <DropdownMenuItem render={<Link href="/" />}><ExternalLink className="size-4" />View site</DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem onClick={() => void handleSignOut()} disabled={pending} className="text-destructive">
          <LogOut className="size-4" />{pending ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </DropdownMenuContent>
  </DropdownMenu>;
}
