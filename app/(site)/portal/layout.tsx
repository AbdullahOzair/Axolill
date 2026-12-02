import "@/components/portal/portal.css";

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <div className="client-portal-shell">{children}</div>;
}
