import { ConnectAccountMenu } from "@/components/connect/account-menu";
import { ConnectHeaderActions } from "@/components/connect/header-actions";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";

export function AdminTopbar({ name, email, image }: {
  name: string;
  email: string;
  image?: string | null;
}) {
  return (
    <header className="connect-admin-header sticky top-0 z-30 flex min-h-[calc(4rem+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b border-border/60 bg-card/70 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-xl sm:px-6">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 h-4" />
      <div className="flex min-w-0 flex-1 items-center justify-end gap-0.5 sm:gap-2">
        <ConnectHeaderActions area="/admin" />
        <ConnectAccountMenu area="/admin" name={name} email={email} image={image} />
      </div>
    </header>
  );
}
