"use client";

import layout from "@/components/site-layout.module.css";
import * as React from "react";
import { toast } from "sonner";
import {
  ArrowRight,
  Briefcase,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  CircleDot,
  Clock,
  Download,
  FileText,
  Inbox,
  ListChecks,
  Paperclip,
  Plus,
  Receipt,
  RotateCcw,
  Video,
  Wallet,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { fetchJson, useLoader } from "@/lib/use-api";
import {
  PROJECT_STAGES,
  type Invoice,
  type Meeting,
  type Milestone,
  type MilestoneStatus,
  type Project,
  type ProjectFile,
} from "@/lib/data-model";
import type { InquiryStage } from "@/lib/inquiries";
import { IntakeForm, PortalHowItWorks } from "@/components/portal/get-started";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BookingDialog } from "@/components/portal/booking-dialog";
import { CardSkeleton, EmptyState, ErrorState, PanelSkeleton } from "@/components/ui/states";

/* ---------------------------------- types --------------------------------- */

export type PortalUser = {
  id: string;
  name: string;
  email: string;
  company: string | null;
};

/** A brief the client sent from the portal (GET /api/portal/intake). */
type PortalRequest = {
  id: string;
  reference: string;
  title: string | null;
  service: string | null;
  packageName: string | null;
  budgetRange: string | null;
  timeline: string | null;
  message: string | null;
  wantsCall: boolean;
  stage: InquiryStage;
  createdAt: string;
  attachments: { id: string; name: string; sizeBytes: number }[];
};

type PortalData = {
  projects: Project[];
  project: Project | null;
  milestones: Milestone[];
  files: ProjectFile[];
  invoices: Invoice[];
  meetings: Meeting[];
  requests: PortalRequest[];
};

/* ---------------------------------- utils --------------------------------- */

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const fmtMoney = (amount: number, currency = "PKR") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);

const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const fmtSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

const titleCase = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * The stored brief repeats the name, type, budget and timeline as header lines
 * (see buildLeadMessage in the intake route); those already show as fields here.
 */
const briefText = (message: string | null) =>
  (message ?? "").replace(/^(Project|Type|Budget|Timeline): .*$/gm, "").replace(/\n{3,}/g, "\n\n").trim();

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** Bring a section into view below the sticky navbar (and the mobile section nav). */
function goTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ------------------------------ status metadata ---------------------------- */

const MILESTONE_STATUS: Record<
  MilestoneStatus,
  { label: string; className: string; icon: React.ComponentType<{ className?: string }> }
> = {
  pending: { label: "Not started", className: "bg-muted text-muted-foreground", icon: Clock },
  in_progress: {
    label: "In progress",
    className: "bg-brand-secondary/10 text-brand-secondary dark:text-blue-400",
    icon: CircleDot,
  },
  awaiting_approval: {
    label: "Needs your approval",
    className: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
    icon: CircleAlert,
  },
  approved: { label: "Approved", className: "bg-success/10 text-success", icon: CheckCircle2 },
  changes_requested: {
    label: "Changes requested",
    className: "bg-destructive/10 text-destructive",
    icon: RotateCcw,
  },
};

const INVOICE_STATUS: Record<Invoice["status"], { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-muted text-muted-foreground" },
  sent: { label: "Due", className: "bg-brand-secondary/10 text-brand-secondary dark:text-blue-400" },
  paid: { label: "Paid", className: "bg-success/10 text-success" },
  overdue: { label: "Overdue", className: "bg-destructive/10 text-destructive" },
};

/**
 * Where a brief stands, in the client's words. Internal stages collapse so the
 * client sees progress, not our sales process.
 */
const REQUEST_STATUS: Record<InquiryStage, { label: string; hint: string; className: string; step: number }> = {
  new: { label: "Received", hint: "We'll review it within 1 business day.", className: "bg-muted text-foreground", step: 0 },
  contacted: { label: "In review", hint: "We're reading your brief and may reach out with questions.", className: "bg-brand-secondary/10 text-brand-secondary dark:text-blue-400", step: 1 },
  qualified: { label: "In review", hint: "We're scoping the work.", className: "bg-brand-secondary/10 text-brand-secondary dark:text-blue-400", step: 1 },
  meeting: { label: "Call scheduled", hint: "We'll talk it through on our call.", className: "bg-brand-secondary/10 text-brand-secondary dark:text-blue-400", step: 1 },
  proposal: { label: "Proposal sent", hint: "Check your email for our proposal.", className: "bg-amber-500/10 text-amber-700 dark:text-amber-400", step: 2 },
  negotiation: { label: "Finalising", hint: "We're agreeing the final details.", className: "bg-amber-500/10 text-amber-700 dark:text-amber-400", step: 2 },
  converted: { label: "Project started", hint: "Your project is set up in the portal.", className: "bg-success/10 text-success", step: 3 },
  lost: { label: "Closed", hint: "This request is closed. Send a new brief anytime.", className: "bg-muted text-muted-foreground", step: -1 },
};
const REQUEST_STEPS = ["Received", "In review", "Proposal", "Started"];

/* --------------------------------- loader --------------------------------- */

async function loadPortal(projectId: string | null): Promise<PortalData> {
  // Meetings and requests aren't project-scoped: a client can have both before any project exists.
  const [{ projects }, { meetings }, { requests }] = await Promise.all([
    fetchJson<{ projects: Project[] }>("/api/projects"),
    fetchJson<{ meetings: Meeting[] }>("/api/meetings"),
    fetchJson<{ requests: PortalRequest[] }>("/api/portal/intake"),
  ]);
  const project = projects.find((p) => p.id === projectId) ?? projects[0] ?? null;
  if (!project) return { projects, project: null, milestones: [], files: [], invoices: [], meetings, requests };

  const [ms, fl, inv] = await Promise.all([
    fetchJson<{ milestones: Milestone[] }>(`/api/projects/${project.id}/milestones`),
    fetchJson<{ files: ProjectFile[] }>(`/api/projects/${project.id}/files`),
    fetchJson<{ invoices: Invoice[] }>(`/api/invoices?projectId=${project.id}`),
  ]);
  return { projects, project, milestones: ms.milestones, files: fl.files, invoices: inv.invoices, meetings, requests };
}

/* -------------------------------- dashboard -------------------------------- */

export function PortalDashboard({ user }: { user: PortalUser }) {
  const [projectId, setProjectId] = React.useState<string | null>(null);
  const { data, error, loading, reload, setData } = useLoader<PortalData>(() => loadPortal(projectId));

  const [pendingId, setPendingId] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [bookingOpen, setBookingOpen] = React.useState(false);
  const [justSent, setJustSent] = React.useState(false);
  // A section to bring into view once the in-flight reload has rendered it.
  const scrollAfterLoad = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (loading || !scrollAfterLoad.current) return;
    goTo(scrollAfterLoad.current);
    scrollAfterLoad.current = null;
  }, [loading, data]);

  /** Approve / request changes — PATCHes the API, then reconciles local state. */
  async function setStatus(id: string, status: MilestoneStatus) {
    if (!data?.project) return;
    setPendingId(id);
    setActionError(null);
    try {
      const { milestone } = await fetchJson<{ milestone: Milestone }>(
        `/api/projects/${data.project.id}/milestones/${id}`,
        { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) }
      );
      setData((prev) => ({ ...prev, milestones: prev.milestones.map((m) => (m.id === milestone.id ? milestone : m)) }));
      toast.success(status === "approved" ? `“${milestone.title}” approved` : `Changes requested on “${milestone.title}”`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update the milestone.");
    } finally {
      setPendingId(null);
    }
  }

  function openForm() {
    setFormOpen(true);
    requestAnimationFrame(() => goTo("intake-form"));
  }

  function onBriefSent() {
    setFormOpen(false);
    setJustSent(true);
    scrollAfterLoad.current = "requests";
    reload();
    toast.success("Brief sent — we'll reply within 1 business day.");
  }

  function switchProject(id: string) {
    setProjectId(id);
    reload();
  }

  // Skeletons only on the first load; later refreshes keep the page in place.
  if (!data) {
    return (
      <div className={`${layout.content} ${layout.section}`}>
        {error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <div className="grid gap-(--card-gap) lg:grid-cols-[17.5rem_minmax(0,1fr)]">
            <CardSkeleton className="hidden lg:block lg:h-fit" />
            <div className="space-y-6">
              <PanelSkeleton rows={1} />
              <PanelSkeleton rows={3} />
            </div>
          </div>
        )}
      </div>
    );
  }

  const project = data.project;
  // A client with several projects sees the selected project's calls, plus any not tied to a project.
  const projectMeetings = project ? data.meetings.filter((m) => !m.projectId || m.projectId === project.id) : data.meetings;
  const hasRequests = data.requests.length > 0;
  // New clients see the brief form straight away; everyone else opens it on demand.
  const showForm = formOpen || (!project && !hasRequests);

  return (
    <div className={`${layout.content} ${layout.section}`}>
      <PortalHeader
        user={user}
        project={project}
        projects={data.projects}
        onSwitchProject={switchProject}
        onNewRequest={showForm ? undefined : openForm}
        onBook={() => setBookingOpen(true)}
        busy={loading}
      />

      {project && <SectionNav hasRequests={hasRequests} />}

      <div className={cn("mt-6 grid gap-(--card-gap)", project && "lg:grid-cols-[17.5rem_minmax(0,1fr)]")}>
        {project && <Sidebar project={project} milestones={data.milestones} />}

        <div className="min-w-0 space-y-6">
          {error && <ErrorState message={error} onRetry={reload} className="p-6" />}
          {actionError && <ErrorState message={actionError} className="p-6" />}

          {project ? (
            <>
              <AttentionList milestones={data.milestones} invoices={data.invoices} meetings={projectMeetings} />
              <ProjectSummaryMobile project={project} milestones={data.milestones} />
              <StageProgress project={project} />
              <MilestoneChecklist milestones={data.milestones} onSetStatus={setStatus} pendingId={pendingId} />
              <MeetingList meetings={projectMeetings} onChanged={reload} onBook={() => setBookingOpen(true)} />
              <FileList projectId={project.id} files={data.files} milestones={data.milestones} />
              <InvoiceList invoices={data.invoices} />
              {hasRequests && <RequestsPanel requests={data.requests} onNew={showForm ? undefined : openForm} highlightNewest={justSent} />}
              {showForm && <IntakeForm onSubmitted={onBriefSent} onCancel={() => setFormOpen(false)} />}
            </>
          ) : (
            <>
              {hasRequests && <RequestsPanel requests={data.requests} onNew={showForm ? undefined : openForm} highlightNewest={justSent} />}
              {showForm && <IntakeForm onSubmitted={onBriefSent} onCancel={hasRequests ? () => setFormOpen(false) : undefined} />}
              <MeetingList meetings={data.meetings} onChanged={reload} onBook={() => setBookingOpen(true)} />
              {!hasRequests && <PortalHowItWorks />}
            </>
          )}
        </div>
      </div>

      <BookingDialog open={bookingOpen} onOpenChange={setBookingOpen} projectId={project?.id ?? null} onSent={reload} />
    </div>
  );
}

/* --------------------------------- header --------------------------------- */

function PortalHeader({
  user,
  project,
  projects,
  onSwitchProject,
  onNewRequest,
  onBook,
  busy,
}: {
  user: PortalUser;
  project: Project | null;
  projects: Project[];
  onSwitchProject: (id: string) => void;
  onNewRequest?: () => void;
  onBook: () => void;
  busy: boolean;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="text-xs font-medium tracking-wider text-brand-secondary uppercase dark:text-blue-400">Client portal</p>
        <h1 className="mt-1.5 font-heading text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          Welcome{project ? " back" : ""}, {firstName(user.name)}
        </h1>
        <p className="mt-1 text-sm text-pretty text-muted-foreground sm:text-base">
          {project
            ? "Here's where your project stands and what needs you."
            : "Tell us what you'd like to build — we'll take it from there."}
        </p>
        {projects.length > 1 && project && (
          <label className="mt-3 flex max-w-sm items-center gap-2 text-sm">
            <span className="shrink-0 text-muted-foreground">Project</span>
            <span className="relative min-w-0 flex-1">
              <select
                value={project.id}
                onChange={(e) => onSwitchProject(e.target.value)}
                disabled={busy}
                className="h-10 w-full appearance-none truncate rounded-lg border border-input bg-background/60 pr-9 pl-3 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
            </span>
          </label>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
        {onNewRequest && (
          <Button onClick={onNewRequest} variant={project ? "outline" : "default"} className="h-11 gap-2 sm:h-10">
            <Plus className="size-4" />
            New request
          </Button>
        )}
        <Button onClick={onBook} variant={onNewRequest && !project ? "outline" : "default"} className={cn("h-11 gap-2 sm:h-10", !onNewRequest && "col-span-2")}>
          <Video className="size-4" />
          Book a call
        </Button>
      </div>
    </header>
  );
}

/** Mobile only: jump between the long page's sections. */
function SectionNav({ hasRequests }: { hasRequests: boolean }) {
  const items = [
    ["Overview", "overview"],
    ["Milestones", "milestones"],
    ["Meetings", "meetings"],
    ["Files", "files"],
    ["Invoices", "invoices"],
    ...(hasRequests ? [["Requests", "requests"]] : []),
  ];
  return (
    <nav
      aria-label="Portal sections"
      // Full-bleed under the navbar: cancel the page gutter, then pad it back.
      style={{ marginInline: "calc(-1 * var(--section-gutter))" }}
      className="sticky top-16 z-40 mt-5 border-b border-border/60 bg-background/85 backdrop-blur-xl lg:hidden"
    >
      <ul className="flex gap-1 overflow-x-auto py-2" style={{ paddingInline: "var(--section-gutter)" }}>
        {items.map(([label, id]) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => goTo(id)}
              className="rounded-full px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/* ----------------------------- needs attention ----------------------------- */

function AttentionList({ milestones, invoices, meetings }: { milestones: Milestone[]; invoices: Invoice[]; meetings: Meeting[] }) {
  const approvals = milestones.filter((m) => m.status === "awaiting_approval");
  const open = invoices.filter((i) => i.status === "sent" || i.status === "overdue");
  const overdue = open.some((i) => i.status === "overdue");
  const [now] = React.useState(() => Date.now()); // fixed per mount; the page reloads its data often enough
  const next = meetings
    .filter((m) => m.status === "scheduled" && new Date(m.scheduledAt).getTime() >= now)
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())[0];

  const items: { key: string; icon: React.ComponentType<{ className?: string }>; title: string; detail: string; target: string; tone: string }[] = [];
  if (approvals.length) {
    items.push({
      key: "approvals",
      icon: CircleAlert,
      title: approvals.length === 1 ? "1 milestone needs your approval" : `${approvals.length} milestones need your approval`,
      detail: approvals.map((m) => m.title).join(", "),
      // Straight to the first one waiting, not the top of a long list.
      target: `milestone-${[...approvals].sort((a, b) => a.order - b.order)[0].id}`,
      tone: "border-amber-500/40 bg-amber-500/5 text-amber-700 dark:text-amber-400",
    });
  }
  if (open.length) {
    items.push({
      key: "invoices",
      icon: Receipt,
      title: `${fmtMoney(open.reduce((sum, i) => sum + i.amount, 0), open[0].currency)} ${overdue ? "overdue" : "due"}`,
      detail: `${open.length} open ${open.length === 1 ? "invoice" : "invoices"}`,
      target: "invoices",
      tone: overdue ? "border-destructive/40 bg-destructive/5 text-destructive" : "border-border/70 bg-background/60 text-brand-secondary dark:text-blue-400",
    });
  }
  if (next) {
    items.push({
      key: "meeting",
      icon: CalendarDays,
      title: `Next call: ${fmtWhen(next.scheduledAt)}`,
      detail: next.title,
      target: "meetings",
      tone: "border-border/70 bg-background/60 text-brand-secondary dark:text-blue-400",
    });
  }

  return (
    <section id="overview" aria-label="Needs your attention" className="scroll-mt-32 lg:scroll-mt-24">
      {items.length === 0 ? (
        <p className="flex items-center gap-2 rounded-2xl border border-success/30 bg-success/5 p-4 text-sm">
          <CheckCircle2 className="size-5 shrink-0 text-success" />
          You&apos;re all caught up — nothing needs your attention right now.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map(({ key, icon: Icon, title, detail, target, tone }) => (
            <li key={key}>
              <button
                type="button"
                onClick={() => goTo(target)}
                className={cn(
                  "flex h-full w-full items-start gap-3 rounded-2xl border p-4 text-left transition-colors hover:border-brand-secondary/50",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  tone
                )}
              >
                <Icon className="mt-0.5 size-5 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">{title}</span>
                  <span className="mt-0.5 block truncate text-sm text-muted-foreground">{detail}</span>
                </span>
                <ArrowRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* --------------------------------- sidebar --------------------------------- */

function Sidebar({ project, milestones }: { project: Project; milestones: Milestone[] }) {
  const approved = milestones.filter((m) => m.status === "approved").length;
  return (
    <aside className="hidden lg:sticky lg:top-24 lg:block lg:h-fit">
      <div className="rounded-2xl border border-border/60 bg-background/60 p-5 shadow-sm backdrop-blur">
        <span className="grid size-9 place-items-center rounded-lg bg-gradient-to-br from-brand-secondary to-accent-cyan text-white shadow-sm">
          <Briefcase className="size-4" />
        </span>
        <h2 className="mt-4 font-heading text-lg leading-snug font-semibold">{project.name}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{project.service}</p>
        <ProgressBar value={project.progress} className="mt-5" />
        <dl className="mt-5 space-y-3 border-t border-border/60 pt-5 text-sm">
          <MetaRow icon={CircleDot} label="Stage" value={titleCase(project.stage)} />
          <MetaRow icon={Wallet} label="Budget" value={fmtMoney(project.budget)} />
          <MetaRow icon={Calendar} label="Started" value={fmtDate(project.startDate)} />
          <MetaRow icon={Calendar} label="Target" value={fmtDate(project.targetDate)} />
          <MetaRow icon={ListChecks} label="Milestones" value={`${approved} of ${milestones.length} approved`} />
        </dl>
      </div>
    </aside>
  );
}

/** The sidebar's facts, condensed for phones (the sidebar itself is desktop-only). */
function ProjectSummaryMobile({ project, milestones }: { project: Project; milestones: Milestone[] }) {
  const approved = milestones.filter((m) => m.status === "approved").length;
  return (
    <section aria-label="Project summary" className="rounded-2xl border border-border/60 bg-background/60 p-4 lg:hidden">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-heading text-base font-semibold">{project.name}</h2>
          <p className="text-sm text-muted-foreground">{project.service}</p>
        </div>
        <Badge variant="secondary" className="shrink-0 rounded-full">{titleCase(project.stage)}</Badge>
      </div>
      <ProgressBar value={project.progress} className="mt-4" />
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-muted-foreground">Target date</dt><dd className="font-medium">{fmtDate(project.targetDate)}</dd></div>
        <div><dt className="text-muted-foreground">Milestones</dt><dd className="font-medium">{approved} of {milestones.length} approved</dd></div>
      </dl>
    </section>
  );
}

function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium text-muted-foreground">Progress</span>
        <span className="font-heading text-sm font-bold tabular-nums">{value}%</span>
      </div>
      <div
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-secondary"
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Project progress"
      >
        <div className="h-full rounded-full bg-gradient-to-r from-brand-secondary to-accent-cyan transition-[width] duration-500" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function MetaRow({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="flex items-center gap-2 text-muted-foreground">
        <Icon className="size-4 shrink-0" />
        {label}
      </dt>
      <dd className="text-right font-medium text-foreground">{value}</dd>
    </div>
  );
}

/* ------------------------------ stage progress ----------------------------- */

function StageProgress({ project }: { project: Project }) {
  const currentIndex = PROJECT_STAGES.indexOf(project.stage);
  const stateOf = (i: number) => (i < currentIndex ? "done" : i === currentIndex ? "current" : "todo");

  return (
    <Panel id="stage" title="Delivery stage" description={`Stage ${currentIndex + 1} of ${PROJECT_STAGES.length} — ${titleCase(project.stage)}`}>
      {/* Phones: a compact vertical list, readable without sideways scrolling. */}
      <ol className="space-y-0 sm:hidden">
        {PROJECT_STAGES.map((stage, i) => {
          const state = stateOf(i);
          return (
            <li key={stage} className="relative flex items-center gap-3 pb-3 last:pb-0">
              {i < PROJECT_STAGES.length - 1 && (
                <span aria-hidden className={cn("absolute top-7 bottom-0 left-3.5 w-0.5", state === "done" ? "bg-brand-secondary" : "bg-secondary")} />
              )}
              <StageDot state={state} index={i} />
              <span className={cn("text-sm", state === "current" ? "font-semibold text-foreground" : state === "done" ? "text-muted-foreground" : "text-muted-foreground/70")}>
                {titleCase(stage)}
                {state === "current" && <span className="ml-2 text-xs font-medium text-brand-secondary dark:text-blue-400">Current</span>}
              </span>
            </li>
          );
        })}
      </ol>

      {/* Tablet and up: a horizontal stepper. */}
      <ol className="hidden items-start sm:flex">
        {PROJECT_STAGES.map((stage, i) => {
          const state = stateOf(i);
          return (
            <li key={stage} className="flex min-w-0 flex-1 flex-col items-center">
              <div className="flex w-full items-center">
                <span className={cn("h-1 flex-1 rounded-full", i === 0 ? "bg-transparent" : state !== "todo" ? "bg-brand-secondary" : "bg-secondary")} />
                <StageDot state={state} index={i} />
                <span className={cn("h-1 flex-1 rounded-full", i === PROJECT_STAGES.length - 1 ? "bg-transparent" : state === "done" ? "bg-brand-secondary" : "bg-secondary")} />
              </div>
              <span className={cn("mt-2 text-center text-xs font-medium", state === "current" ? "text-foreground" : "text-muted-foreground")}>
                {titleCase(stage)}
              </span>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

function StageDot({ state, index }: { state: "done" | "current" | "todo"; index: number }) {
  return (
    <span
      aria-current={state === "current" ? "step" : undefined}
      className={cn(
        "relative z-10 grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold sm:size-8",
        state === "done" && "bg-brand-secondary text-white",
        state === "current" && "bg-gradient-to-br from-brand-secondary to-accent-cyan text-white ring-4 ring-brand-secondary/20",
        state === "todo" && "bg-secondary text-muted-foreground"
      )}
    >
      {state === "done" ? <Check className="size-4" /> : index + 1}
      <span className="sr-only">{state === "done" ? " (done)" : state === "current" ? " (current)" : ""}</span>
    </span>
  );
}

/* --------------------------- milestone checklist --------------------------- */

function MilestoneChecklist({
  milestones,
  onSetStatus,
  pendingId,
}: {
  milestones: Milestone[];
  onSetStatus: (id: string, status: MilestoneStatus) => void;
  pendingId: string | null;
}) {
  const ordered = [...milestones].sort((a, b) => a.order - b.order);
  const waiting = ordered.filter((m) => m.status === "awaiting_approval").length;

  return (
    <Panel
      id="milestones"
      title="Milestones"
      description={waiting ? `${waiting} waiting for your review. Approve it, or send it back with changes.` : "Each deliverable, and where it stands."}
      icon={ListChecks}
    >
      {ordered.length === 0 ? (
        <EmptyState title="No milestones yet" description="Milestones will appear here as we plan the work." />
      ) : (
        <ul className="space-y-3">
          {ordered.map((m) => {
            const meta = MILESTONE_STATUS[m.status];
            const Icon = meta.icon;
            const needsAction = m.status === "awaiting_approval";
            const busy = pendingId === m.id;
            return (
              <li
                key={m.id}
                id={`milestone-${m.id}`}
                className={cn(
                  "scroll-mt-32 rounded-xl border p-4 transition-colors lg:scroll-mt-24",
                  needsAction ? "border-amber-500/50 bg-amber-500/5" : "border-border/60 bg-background/40",
                  busy && "opacity-60"
                )}
              >
                <div className="flex gap-3">
                  <Icon
                    className={cn(
                      "mt-0.5 size-5 shrink-0",
                      m.status === "approved" && "text-success",
                      m.status === "awaiting_approval" && "text-amber-600 dark:text-amber-400",
                      m.status === "changes_requested" && "text-destructive",
                      m.status === "in_progress" && "text-brand-secondary dark:text-blue-400",
                      m.status === "pending" && "text-muted-foreground"
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h3 className="font-heading text-base font-semibold">{m.title}</h3>
                      <Badge className={cn("rounded-full border-0 text-xs font-medium", meta.className)}>{meta.label}</Badge>
                    </div>
                    {m.description && <p className="mt-1 text-sm text-pretty text-muted-foreground">{m.description}</p>}
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Calendar className="size-3.5" />
                      Due {fmtDate(m.dueDate)}
                    </p>
                    {needsAction && (
                      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex">
                        <Button disabled={busy} onClick={() => onSetStatus(m.id, "approved")} className="h-11 gap-1.5 sm:h-9">
                          <Check className="size-4" />
                          {busy ? "Saving…" : "Approve"}
                        </Button>
                        <Button variant="outline" disabled={busy} onClick={() => onSetStatus(m.id, "changes_requested")} className="h-11 sm:h-9">
                          Request changes
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/* --------------------------------- files ---------------------------------- */

function FileList({ projectId, files, milestones }: { projectId: string; files: ProjectFile[]; milestones: Milestone[] }) {
  const milestoneTitle = (id: string | null) => (id ? (milestones.find((m) => m.id === id)?.title ?? "—") : "General");
  return (
    <Panel id="files" title="Files" description="Deliverables and assets shared on this project." icon={Paperclip}>
      {files.length === 0 ? (
        <EmptyState title="No files yet" description="We'll share designs and builds here as they're ready." />
      ) : (
        <ul className="divide-y divide-border/60">
          {files.map((f) => (
            <li key={f.id}>
              {/* The whole row downloads — a bigger target than an icon on phones. Streams from R2. */}
              <a
                href={`/api/projects/${projectId}/files/${f.id}`}
                className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-3 outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground">
                  <FileText className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{f.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{milestoneTitle(f.milestoneId)}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground">
                  <Download className="size-4" />
                  <span className="hidden sm:inline">Download</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* -------------------------------- invoices -------------------------------- */

function InvoiceList({ invoices }: { invoices: Invoice[] }) {
  const outstanding = invoices.filter((i) => i.status === "sent" || i.status === "overdue").reduce((sum, i) => sum + i.amount, 0);
  return (
    <Panel
      id="invoices"
      title="Invoices"
      description={invoices.length === 0 ? undefined : outstanding > 0 ? `${fmtMoney(outstanding)} outstanding.` : "All invoices are settled."}
      icon={Receipt}
    >
      {invoices.length === 0 ? (
        <EmptyState title="No invoices yet" />
      ) : (
        <ul className="divide-y divide-border/60">
          {invoices.map((inv) => {
            const status = INVOICE_STATUS[inv.status];
            return (
              <li key={inv.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{inv.number}</span>
                  <span className="block text-xs text-muted-foreground">
                    {inv.status === "paid" ? "Paid" : "Due"} {fmtDate(inv.dueDate)}
                  </span>
                </span>
                <span className="text-sm font-semibold tabular-nums">{fmtMoney(inv.amount, inv.currency)}</span>
                <Badge className={cn("rounded-full border-0 text-xs font-medium", status.className)}>{status.label}</Badge>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/* -------------------------------- requests --------------------------------- */

function RequestsPanel({
  requests,
  onNew,
  highlightNewest,
}: {
  requests: PortalRequest[];
  onNew?: () => void;
  /** The client just sent the newest one: open it and mark it. */
  highlightNewest?: boolean;
}) {
  return (
    <Panel
      id="requests"
      title="Your requests"
      description="Briefs you've sent us, and where each one stands."
      icon={Inbox}
      action={onNew && (
        <Button variant="outline" size="sm" onClick={onNew} className="h-9 gap-1.5">
          <Plus className="size-4" />
          New
        </Button>
      )}
    >
      <ul className="space-y-3">
        {requests.map((request, index) => (
          <RequestItem
            key={request.id}
            request={request}
            defaultOpen={index === 0 && (requests.length === 1 || !!highlightNewest)}
            isNew={index === 0 && !!highlightNewest}
          />
        ))}
      </ul>
    </Panel>
  );
}

function RequestItem({ request, defaultOpen, isNew }: { request: PortalRequest; defaultOpen: boolean; isNew: boolean }) {
  const status = REQUEST_STATUS[request.stage];
  return (
    <li className={cn("rounded-xl border bg-background/40", isNew ? "border-success/50 ring-1 ring-success/30" : "border-border/60")}>
      {isNew && (
        <p className="flex items-center gap-1.5 border-b border-success/30 px-4 py-2 text-sm font-medium text-success">
          <CheckCircle2 className="size-4" />
          Just sent — we&apos;ll reply within 1 business day
        </p>
      )}
      <details open={defaultOpen} className="group">
        <summary className="flex cursor-pointer list-none items-start gap-3 p-4 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-heading text-base font-semibold">{request.title ?? request.service ?? "Project request"}</span>
              <Badge className={cn("rounded-full border-0 text-xs font-medium", status.className)}>{status.label}</Badge>
            </span>
            <span className="mt-1 block text-sm text-muted-foreground">
              Sent {fmtDate(request.createdAt)} · {request.reference}
            </span>
            <span className="mt-1 block text-sm text-pretty text-muted-foreground">{status.hint}</span>
          </span>
          <ChevronDown className="mt-1 size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>

        <div className="space-y-4 border-t border-border/60 p-4">
          {status.step >= 0 && (
            <ol className="grid grid-cols-4 gap-1.5" aria-label="Request progress">
              {REQUEST_STEPS.map((step, i) => (
                <li key={step} className="min-w-0">
                  <span className={cn("block h-1.5 rounded-full", i <= status.step ? "bg-brand-secondary" : "bg-secondary")} />
                  <span className={cn("mt-1.5 block truncate text-xs", i <= status.step ? "font-medium text-foreground" : "text-muted-foreground")}>
                    {step}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            {[
              ["Type", request.service],
              ["Package", request.packageName ?? "Not sure yet"],
              ["Budget", request.budgetRange],
              ["Timeline", request.timeline],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium">{value ?? "—"}</dd>
              </div>
            ))}
          </dl>
          {briefText(request.message) && (
            <p className="rounded-lg bg-muted/40 p-3 text-sm whitespace-pre-wrap text-muted-foreground">{briefText(request.message)}</p>
          )}
          {request.attachments.length > 0 && (
            <div>
              <p className="text-sm font-medium">Files you sent</p>
              <ul className="mt-2 space-y-1.5">
                {request.attachments.map((file) => (
                  <li key={file.id} className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Paperclip className="size-4 shrink-0" />
                    <span className="truncate">{file.name}</span>
                    <span className="shrink-0 text-xs tabular-nums">{fmtSize(file.sizeBytes)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {request.wantsCall && <p className="text-sm text-muted-foreground">You asked for an intro call — we&apos;ll suggest a time.</p>}
        </div>
      </details>
    </li>
  );
}

/* -------------------------------- meetings --------------------------------- */

function MeetingList({ meetings, onChanged, onBook }: { meetings: Meeting[]; onChanged: () => void; onBook: () => void }) {
  const [now] = React.useState(() => Date.now()); // fixed per mount; the page reloads its data often enough
  const [ackId, setAckId] = React.useState<string | null>(null);

  const pending = meetings.filter((m) => m.status === "requested");
  const upcoming = meetings
    .filter((m) => m.status === "scheduled" && new Date(m.scheduledAt).getTime() >= now)
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  const past = meetings
    .filter((m) => !pending.includes(m) && !upcoming.includes(m))
    .sort((a, b) => new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime())
    .slice(0, 3);
  // Confirmed but not yet acknowledged → the in-portal notification.
  const justConfirmed = meetings.filter((m) => m.confirmedAt && !m.clientSeenAt && m.status === "scheduled");
  const ordered = [...pending, ...upcoming, ...past];

  async function acknowledge(id: string) {
    setAckId(id);
    try {
      await fetchJson(`/api/meetings/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "acknowledge" }),
      });
      onChanged();
    } catch {
      // Dismissing a notice is cosmetic — never block the portal on it.
    } finally {
      setAckId(null);
    }
  }

  return (
    <>
      {justConfirmed.map((m) => (
        <div key={m.id} role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border border-success/30 bg-success/10 p-4 text-sm">
          <CheckCircle2 className="size-5 shrink-0 text-success" />
          <p className="min-w-0 flex-1 basis-48 text-foreground">
            <span className="font-medium">{m.title}</span> is confirmed for <span className="tabular-nums">{fmtWhen(m.scheduledAt)}</span>.
          </p>
          <div className="flex gap-2">
            {m.meetingUrl && <JoinButton href={m.meetingUrl} />}
            <Button size="sm" variant="ghost" onClick={() => acknowledge(m.id)} disabled={ackId === m.id}>
              {ackId === m.id ? "…" : "Got it"}
            </Button>
          </div>
        </div>
      ))}

      <Panel
        id="meetings"
        title="Meetings"
        description={upcoming.length ? `${upcoming.length} upcoming` : pending.length ? "Waiting on us to confirm a time." : "Nothing scheduled right now."}
        icon={CalendarDays}
        action={
          <Button onClick={onBook} size="sm" variant="outline" className="h-9 gap-1.5">
            <Video className="size-4" />
            Book
          </Button>
        }
      >
        {ordered.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            No meetings yet. Book a call and we&apos;ll confirm a time.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {ordered.map((m) => {
              const isUpcoming = upcoming.includes(m);
              const isPending = m.status === "requested";
              return (
                <li
                  key={m.id}
                  className={cn(
                    "flex flex-wrap items-center gap-3 rounded-xl border p-4",
                    isPending ? "border-amber-500/30 bg-amber-500/5" : isUpcoming ? "border-border/60 bg-background/60" : "border-border/60 bg-muted/30"
                  )}
                >
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="font-medium">{m.title}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">
                      {isPending ? "Requested for " : ""}
                      {fmtWhen(m.scheduledAt)}
                    </p>
                  </div>
                  {isPending ? (
                    <Badge className="rounded-full border-0 bg-amber-500/10 text-xs font-medium whitespace-nowrap text-amber-700 dark:text-amber-400">
                      Awaiting confirmation
                    </Badge>
                  ) : (
                    m.status !== "scheduled" && (
                      <Badge variant="secondary" className="rounded-full text-xs whitespace-nowrap">{titleCase(m.status)}</Badge>
                    )
                  )}
                  {isUpcoming && m.meetingUrl && <JoinButton href={m.meetingUrl} />}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}

function JoinButton({ href }: { href: string }) {
  return (
    <Button
      render={<a href={href} target="_blank" rel="noopener noreferrer" />}
      // It's a real link out to Meet, not a button.
      nativeButton={false}
      size="sm"
      className="h-9 gap-2"
    >
      <Video className="size-4" />
      Join
    </Button>
  );
}

/* --------------------------------- shell ---------------------------------- */

function Panel({
  id,
  title,
  description,
  icon: Icon,
  action,
  children,
}: {
  id?: string;
  title: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-32 rounded-2xl border border-border/60 bg-background/60 p-4 shadow-sm backdrop-blur sm:p-6 lg:scroll-mt-24">
      <div className="mb-4 flex items-start gap-3 sm:mb-5">
        {Icon && (
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-brand-secondary/10 to-accent-cyan/10 text-brand-secondary ring-1 ring-brand-secondary/15 dark:text-blue-400">
            <Icon className="size-4" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-lg font-semibold">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-pretty text-muted-foreground">{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
}
