"use client";

import * as React from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bot,
  CalendarCheck,
  Check,
  ChevronDown,
  Cloud,
  FileCheck,
  Handshake,
  ListChecks,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  ReceiptText,
  Send,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from "lucide-react";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import { PRICING_TIERS } from "@/lib/pricing-tiers";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/* ─────────────────────────── constants ─────────────────────────── */

const PROJECT_TYPES = [
  "Web Development",
  "Mobile Apps",
  "UI/UX Design",
  "AI",
  "Data Analytics",
  "Cloud Solutions",
  "Other",
] as const;

const OPEN_BUDGET = "Open to discuss";
/** The client's own budget, in PKR. The price itself is quoted on their requirements. */
const BUDGET_RANGES = [
  "Under Rs 1 lakh",
  "Rs 1 – 3 lakh",
  "Rs 3 – 7 lakh",
  "Rs 7 – 15 lakh",
  "Rs 15 lakh+",
  OPEN_BUDGET,
] as const;
const NEGOTIABLE = " · negotiable";

const TIMELINES = ["ASAP", "4–6 weeks", "8–12 weeks", "3–6 months", "Flexible"] as const;

/** Same limits the API enforces (app/api/portal/intake/route.ts). */
const MAX_FILES = 8;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_TOTAL_BYTES = 30 * 1024 * 1024;

const NOT_SURE = "Not sure yet";
const DRAFT_KEY = "axonill:intake-draft:v1";

/* ─────────────────────── quick-start templates ─────────────────── */

type QuickTemplate = {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  projectType: (typeof PROJECT_TYPES)[number];
  description: string;
  features: string[];
};

const QUICK_TEMPLATES: QuickTemplate[] = [
  {
    id: "business-website",
    label: "Business website",
    icon: Cloud,
    projectType: "Web Development",
    description:
      "A polished, conversion-focused website for our business — including a homepage, services section, about page, and a contact form.",
    features: [
      "Responsive design (mobile + desktop)",
      "Contact & lead-capture form",
      "SEO-ready structure",
      "CMS for blog or news",
      "Google Analytics integration",
    ],
  },
  {
    id: "mobile-app",
    label: "Mobile app",
    icon: Smartphone,
    projectType: "Mobile Apps",
    description:
      "A native-quality mobile app (iOS & Android) that lets our users accomplish [goal] — clean UX, fast performance, and offline support.",
    features: [
      "iOS & Android (React Native or Flutter)",
      "User authentication & profiles",
      "Push notifications",
      "Offline-first data sync",
      "App store submission",
    ],
  },
  {
    id: "ecommerce",
    label: "Online store",
    icon: ShoppingCart,
    projectType: "Web Development",
    description:
      "A full-featured online store with product catalogue, cart, checkout, and order management — built for scale and conversion.",
    features: [
      "Product catalogue & search",
      "Shopping cart & checkout",
      "Stripe or Shopify payments",
      "Order management dashboard",
      "Inventory & stock alerts",
    ],
  },
  {
    id: "ai-automation",
    label: "AI automation",
    icon: Bot,
    projectType: "AI",
    description:
      "An AI-powered workflow that automates [manual task] — reducing time-to-output and eliminating repetitive human effort.",
    features: [
      "LLM integration (OpenAI / Anthropic)",
      "Custom data pipeline or RAG",
      "API or webhook triggers",
      "Human-in-the-loop review UI",
      "Usage monitoring & cost controls",
    ],
  },
  {
    id: "dashboard-analytics",
    label: "Dashboard",
    icon: BarChart3,
    projectType: "Data Analytics",
    description:
      "A real-time analytics dashboard that surfaces key metrics from our data sources — with filters, exports, and role-based access.",
    features: [
      "Real-time charts & KPIs",
      "Data source integrations (DB / API / CSV)",
      "Filters, date ranges & drill-down",
      "CSV / PDF export",
      "Role-based access control",
    ],
  },
];

/* ────────────────────────── form types ─────────────────────────── */

type IntakeForm = {
  packageName: string;
  projectName: string;
  projectType: string;
  description: string;
  features: string[];
  budgetRange: string;
  timeline: string;
  wantsCall: boolean;
  /** "My budget is flexible" — sent with the budget so the team knows it's negotiable. */
  budgetFlexible: boolean;
};

type Field = keyof IntakeForm | "files";
type Errors = Partial<Record<Field, string>>;

const EMPTY_FORM: IntakeForm = {
  packageName: "",
  projectName: "",
  projectType: "",
  description: "",
  features: [],
  budgetRange: "",
  timeline: "",
  wantsCall: false,
  budgetFlexible: false,
};

/** Field → the element to focus when it has an error, in on-screen order. */
const FIELD_ORDER: [Field, string][] = [
  ["packageName", "intake-package"],
  ["projectName", "intake-name"],
  ["projectType", "intake-type"],
  ["description", "intake-description"],
  ["budgetRange", "intake-budget"],
  ["timeline", "intake-timeline"],
  ["files", "intake-files"],
];

/** The wizard: one small decision per screen, then a review before sending. */
const STEPS: { id: string; title: string; subtitle: string; fields: Field[] }[] = [
  { id: "package", title: "Choose a package", subtitle: "Pick the closest fit — not sure? Choose “Not sure yet”. Prices are quoted on your requirements.", fields: ["packageName"] },
  { id: "basics", title: "What are we building?", subtitle: "A name and the kind of project. An example can fill in the rest.", fields: ["projectName", "projectType"] },
  { id: "details", title: "Tell us more", subtitle: "Who it's for, what it should do, and what success looks like.", fields: ["description"] },
  { id: "budget", title: "Budget & timing", subtitle: "A rough idea is fine. We'll shape the scope and quote around it.", fields: ["budgetRange", "timeline"] },
  { id: "extras", title: "Files & a call", subtitle: "Both optional. Share references, or ask for an intro call.", fields: ["files"] },
  { id: "review", title: "Review & send", subtitle: "Check everything looks right. You can edit any part.", fields: [] },
];
const LAST = STEPS.length - 1;

function validate(form: IntakeForm, files: File[]): Errors {
  const errors: Errors = {};
  if (!form.packageName) errors.packageName = "Choose a package, or pick “Not sure yet”.";
  if (!form.projectName.trim()) errors.projectName = "Give your project a short name.";
  if (!form.projectType) errors.projectType = "Pick the type that fits best.";
  if (!form.description.trim()) errors.description = "Tell us a little about what you want to build.";
  if (!form.budgetRange) errors.budgetRange = "Pick a budget range.";
  if (!form.timeline) errors.timeline = "Pick a timeline.";
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (files.length > MAX_FILES) errors.files = `Attach up to ${MAX_FILES} files.`;
  else if (files.some((file) => file.size > MAX_FILE_BYTES)) errors.files = "Each file must be 25 MB or smaller.";
  else if (total > MAX_TOTAL_BYTES) errors.files = "Attachments can be 30 MB in total.";
  return errors;
}

/** Errors that belong to one step. */
const stepErrors = (errors: Errors, step: number): Errors =>
  Object.fromEntries(Object.entries(errors).filter(([field]) => STEPS[step].fields.includes(field as Field)));

/* ─────────────────────────── helpers ───────────────────────────── */

function fmtFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type Draft = { form: IntakeForm; template: string | null; step: number };

/**
 * The form only renders in the browser (the portal loads its data client-side and
 * shows skeletons first), so reading the saved draft in the initializer is safe.
 */
function loadDraft(): Draft {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return { form: EMPTY_FORM, template: null, step: 0 };
    const saved = JSON.parse(raw) as Partial<Draft> & { form?: Partial<IntakeForm> };
    const step = Number.isInteger(saved.step) ? Math.min(Math.max(saved.step as number, 0), LAST) : 0;
    const form = { ...EMPTY_FORM, ...saved.form };
    // Drafts from before the PKR switch hold a dollar range: make the client pick again.
    if (!(BUDGET_RANGES as readonly string[]).includes(form.budgetRange)) form.budgetRange = "";
    return { form, template: saved.template ?? null, step };
  } catch {
    return { form: EMPTY_FORM, template: null, step: 0 };
  }
}

const isEmpty = (form: IntakeForm) =>
  !form.projectName && !form.description && !form.features.length && !form.packageName &&
  !form.projectType && !form.budgetRange && !form.timeline;

/* ═══════════════════════ IntakeForm (root) ══════════════════════ */

/**
 * "Tell us about your project" — the client-portal brief, as a step-by-step wizard.
 * Submits to /api/portal/intake, which also puts it in the admin Leads & Conversions
 * pipeline.
 */
export function IntakeForm({
  onSubmitted,
  onCancel,
  className,
}: {
  /** Called after a successful submit (the parent refreshes "Your requests"). */
  onSubmitted: () => void;
  /** Shown as a "Cancel" button when the form was opened on demand. */
  onCancel?: () => void;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const [initial] = React.useState(loadDraft);
  const [form, setForm] = React.useState<IntakeForm>(initial.form);
  const [activeTemplate, setActiveTemplate] = React.useState<string | null>(initial.template);
  const [step, setStep] = React.useState(initial.step);
  // The furthest step reached, so the progress bar can jump back to any visited step.
  const [reached, setReached] = React.useState(initial.step);
  const [direction, setDirection] = React.useState(1);
  const [files, setFiles] = React.useState<File[]>([]);
  const [errors, setErrors] = React.useState<Errors>({});
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [restored, setRestored] = React.useState(() => !isEmpty(initial.form));
  const submitted = React.useRef(false);
  // "Open to discuss" already says it; the flexible flag only qualifies a range.
  const flexible = form.budgetFlexible && form.budgetRange !== OPEN_BUDGET;
  const rootRef = React.useRef<HTMLElement>(null);
  const firstRender = React.useRef(true);
  // Set when the client changes step; the next step's heading takes focus as it mounts
  // (after the exit animation), so keyboard and screen-reader users land on the new question.
  const focusNextHeading = React.useRef(false);
  const headingRef = React.useCallback((el: HTMLHeadingElement | null) => {
    if (el && focusNextHeading.current) {
      focusNextHeading.current = false;
      el.focus({ preventScroll: true });
    }
  }, []);

  // Keep a draft (and the step) so a refresh or a closed tab doesn't lose the brief. Files can't be kept.
  React.useEffect(() => {
    if (submitted.current) return;
    try {
      if (isEmpty(form)) window.localStorage.removeItem(DRAFT_KEY);
      else window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ form, template: activeTemplate, step }));
    } catch {
      // Private mode or storage full — drafts are a convenience only.
    }
  }, [form, activeTemplate, step]);

  // On every step change, bring the top of the wizard back into view if it scrolled away
  // (120px clears the navbar plus the mobile section nav).
  React.useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const top = rootRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 120) rootRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }, [step, reduceMotion]);

  function update<K extends keyof IntakeForm>(key: K, value: IntakeForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  /** Templates fill the brief, but never overwrite a description the client wrote. */
  function applyTemplate(tpl: QuickTemplate) {
    if (activeTemplate === tpl.id) {
      setActiveTemplate(null);
      return;
    }
    const previous = QUICK_TEMPLATES.find((t) => t.id === activeTemplate);
    const ownText = form.description.trim() && form.description !== previous?.description;
    setActiveTemplate(tpl.id);
    setForm((prev) => ({
      ...prev,
      projectType: tpl.projectType,
      description: ownText ? prev.description : tpl.description,
      features: [...new Set([...prev.features.filter((f) => !previous?.features.includes(f)), ...tpl.features])],
    }));
    setErrors((prev) => ({ ...prev, projectType: undefined, description: undefined }));
  }

  function addFeature(tag: string) {
    const trimmed = tag.trim().slice(0, 200);
    if (!trimmed || form.features.includes(trimmed) || form.features.length >= 50) return;
    setForm((prev) => ({ ...prev, features: [...prev.features, trimmed] }));
  }

  function removeFeature(tag: string) {
    setForm((prev) => ({ ...prev, features: prev.features.filter((f) => f !== tag) }));
  }

  function mergeFiles(incoming: File[]) {
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.name + f.size));
      return [...prev, ...incoming.filter((f) => !existing.has(f.name + f.size))];
    });
    setErrors((prev) => ({ ...prev, files: undefined }));
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    setErrors((prev) => ({ ...prev, files: undefined }));
  }

  function clearForm() {
    setForm(EMPTY_FORM);
    setActiveTemplate(null);
    setFiles([]);
    setErrors({});
    setSubmitError(null);
    setRestored(false);
    setStep(0);
    setReached(0);
  }

  /** Show a step's errors and focus the first one. Returns true when the step is valid. */
  function check(target: number) {
    const found = stepErrors(validate(form, files), target);
    setErrors((prev) => ({ ...prev, ...found }));
    const first = FIELD_ORDER.find(([field]) => found[field]);
    if (!first) return true;
    requestAnimationFrame(() => {
      const el = document.getElementById(first[1]);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
    });
    return false;
  }

  function goToStep(target: number) {
    if (target === step) return;
    focusNextHeading.current = true;
    setSubmitError(null);
    setDirection(target > step ? 1 : -1);
    setStep(target);
    setReached((prev) => Math.max(prev, target));
  }

  function next() {
    if (!check(step)) return;
    goToStep(Math.min(step + 1, LAST));
  }

  /** From the review, jump to the first step that still has a problem (e.g. a stale draft). */
  function firstInvalidStep() {
    const all = validate(form, files);
    return STEPS.findIndex((_, i) => Object.keys(stepErrors(all, i)).length > 0);
  }

  async function onFormSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (step < LAST) return next(); // Enter in a field = Next
    if (submitting) return;

    const broken = firstInvalidStep();
    if (broken !== -1) {
      goToStep(broken);
      requestAnimationFrame(() => check(broken));
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    const body = new FormData();
    body.append("projectName", form.projectName.trim());
    body.append("projectType", form.projectType);
    body.append("description", form.description.trim());
    body.append("features", JSON.stringify(form.features));
    body.append("budgetRange", form.budgetRange + (flexible ? NEGOTIABLE : ""));
    body.append("timeline", form.timeline);
    if (form.packageName !== NOT_SURE) body.append("packageName", form.packageName);
    body.append("wantsCall", String(form.wantsCall));
    for (const file of files) body.append("files", file);

    try {
      const res = await fetch("/api/portal/intake", { method: "POST", body });
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error ?? "We couldn't send your brief. Please try again.");
      }
      submitted.current = true;
      try { window.localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      onSubmitted();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const describedBy = (field: Field, hint?: string) =>
    [hint, errors[field] ? `${FIELD_ORDER.find(([f]) => f === field)?.[1]}-error` : null].filter(Boolean).join(" ") || undefined;

  const current = STEPS[step];
  const slide = reduceMotion ? 0 : 24;

  return (
    <section
      ref={rootRef}
      id="intake-form"
      aria-labelledby="intake-heading"
      className={cn(
        "scroll-mt-32 rounded-2xl border border-border/60 bg-background/60 shadow-sm backdrop-blur lg:scroll-mt-24",
        className
      )}
    >
      {/* Header + progress */}
      <div className="p-4 pb-0 sm:p-8 sm:pb-0">
        <div className="flex items-start justify-between gap-3">
          <p id="intake-heading" className="text-sm font-medium text-muted-foreground">
            New project brief · <span className="text-foreground">Step {step + 1} of {STEPS.length}</span>
          </p>
          {onCancel && (
            <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={submitting} className="-mt-1.5 -mr-2">
              Cancel
            </Button>
          )}
        </div>
        <ol className="mt-3 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${STEPS.length}, minmax(0, 1fr))` }} aria-label="Brief steps">
          {STEPS.map((s, i) => {
            const state = i < step ? "done" : i === step ? "current" : "todo";
            const canJump = i <= reached && i !== step && !submitting;
            return (
              <li key={s.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => canJump && goToStep(i)}
                  disabled={!canJump}
                  aria-current={state === "current" ? "step" : undefined}
                  aria-label={`Step ${i + 1}: ${s.title}${state === "done" ? " (done)" : ""}`}
                  className="group block w-full py-1 text-left disabled:cursor-default"
                >
                  <span
                    className={cn(
                      "block h-1.5 rounded-full transition-colors",
                      state === "todo" ? (i <= reached ? "bg-brand-secondary/40" : "bg-secondary") : "bg-brand-secondary",
                      canJump && "group-hover:bg-brand-secondary/70"
                    )}
                  />
                  <span
                    className={cn(
                      "mt-1.5 hidden truncate text-xs md:block",
                      state === "current" ? "font-medium text-foreground" : "text-muted-foreground"
                    )}
                  >
                    {s.title}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {restored && (
          <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
            Welcome back — we kept your unfinished brief.
            <button type="button" onClick={clearForm} className="font-medium text-foreground underline underline-offset-4">
              Start over
            </button>
          </p>
        )}
      </div>

      <form onSubmit={onFormSubmit} noValidate>
        <div className="overflow-hidden p-4 sm:p-8">
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div
              key={current.id}
              custom={direction}
              initial={{ opacity: 0, x: direction * slide }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -direction * slide }}
              transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-6"
            >
              <div>
                <h2 ref={headingRef} tabIndex={-1} className="font-heading text-xl font-semibold tracking-tight outline-none sm:text-2xl">
                  {current.title}
                </h2>
                <p className="mt-1 text-sm text-pretty text-muted-foreground">{current.subtitle}</p>
              </div>

              {current.id === "package" && (
                <fieldset id="intake-package" tabIndex={-1} aria-label="Package" aria-describedby={describedBy("packageName")} className="space-y-3 outline-none">
                  <div className="grid grid-cols-1 items-start gap-2 min-[22.5rem]:grid-cols-2 sm:gap-2.5 xl:grid-cols-4">
                    {PRICING_TIERS.map((tier) => (
                      <PackageOption
                        key={tier.name}
                        name={tier.name}
                        price={tier.price + (tier.cadence ? ` ${tier.cadence}` : "")}
                        description={tier.description}
                        features={tier.features}
                        featured={tier.featured}
                        checked={form.packageName === tier.name}
                        onChange={() => update("packageName", tier.name)}
                        disabled={submitting}
                      />
                    ))}
                    <PackageOption
                      name={NOT_SURE}
                      price="We'll recommend one"
                      description="Describe the project and we'll suggest the right fit."
                      checked={form.packageName === NOT_SURE}
                      onChange={() => update("packageName", NOT_SURE)}
                      disabled={submitting}
                    />
                  </div>
                  <FieldError id="intake-package-error" message={errors.packageName} />
                  <p className="flex gap-2 rounded-lg bg-brand-secondary/5 p-3 text-sm text-pretty text-muted-foreground ring-1 ring-brand-secondary/15">
                    <Handshake className="mt-0.5 size-4 shrink-0 text-brand-secondary dark:text-blue-400" />
                    <span>
                      <span className="font-medium text-foreground">No fixed price lists.</span> We quote every project in PKR on
                      the features and changes you ask for, and agree the price with you before any work starts.
                    </span>
                  </p>
                </fieldset>
              )}

              {current.id === "basics" && (
                <>
                  <div>
                    <p className="mb-2 text-sm font-medium">Start from an example <span className="font-normal text-muted-foreground">(optional)</span></p>
                    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                      {QUICK_TEMPLATES.map((tpl) => {
                        const Icon = tpl.icon;
                        const active = activeTemplate === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => applyTemplate(tpl)}
                            disabled={submitting}
                            aria-pressed={active}
                            className={cn(
                              "flex min-h-11 items-center gap-2 rounded-xl border px-3.5 py-2 text-left text-sm font-medium transition-colors sm:rounded-full",
                              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                              "disabled:pointer-events-none disabled:opacity-50",
                              active
                                ? "border-brand-secondary/70 bg-brand-secondary/10 text-brand-secondary dark:text-blue-400"
                                : "border-border/70 bg-background/50 hover:border-brand-secondary/40"
                            )}
                          >
                            <Icon className="size-4 shrink-0" />
                            <span className="min-w-0 flex-1">{tpl.label}</span>
                            {active && <Check className="size-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                    {activeTemplate && (
                      <p className="mt-2 text-xs text-muted-foreground">Example applied — you can change anything on the next step.</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="intake-name">Project name</Label>
                    <Input
                      id="intake-name"
                      value={form.projectName}
                      onChange={(e) => update("projectName", e.target.value)}
                      placeholder="e.g. Bakery online store"
                      maxLength={200}
                      autoComplete="off"
                      enterKeyHint="next"
                      aria-invalid={!!errors.projectName}
                      aria-describedby={describedBy("projectName")}
                      disabled={submitting}
                      className="h-11 sm:h-10"
                    />
                    <FieldError id="intake-name-error" message={errors.projectName} />
                  </div>

                  <ChoicePills
                    id="intake-type"
                    label="Project type"
                    name="projectType"
                    options={PROJECT_TYPES}
                    value={form.projectType}
                    onChange={(value) => update("projectType", value)}
                    error={errors.projectType}
                    disabled={submitting}
                  />
                </>
              )}

              {current.id === "details" && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="intake-description">What do you want to build?</Label>
                    <Textarea
                      id="intake-description"
                      value={form.description}
                      onChange={(e) => update("description", e.target.value)}
                      placeholder="e.g. Customers should be able to order cakes online, pay by card, and pick a delivery time."
                      rows={6}
                      maxLength={5000}
                      aria-invalid={!!errors.description}
                      aria-describedby={describedBy("description", "intake-description-count")}
                      disabled={submitting}
                      className="min-h-36 text-base sm:text-sm"
                    />
                    <div className="flex items-start justify-between gap-3">
                      <FieldError id="intake-description-error" message={errors.description} />
                      <p id="intake-description-count" className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
                        {form.description.length.toLocaleString()} / 5,000
                      </p>
                    </div>
                  </div>
                  <FeatureChipInput features={form.features} onAdd={addFeature} onRemove={removeFeature} disabled={submitting} />
                </>
              )}

              {current.id === "budget" && (
                <>
                  <ChoicePills
                    id="intake-budget"
                    label="Budget range"
                    name="budgetRange"
                    options={BUDGET_RANGES}
                    value={form.budgetRange}
                    onChange={(value) => update("budgetRange", value)}
                    error={errors.budgetRange}
                    disabled={submitting}
                  />
                  {form.budgetRange !== OPEN_BUDGET && <label
                    htmlFor="intake-flexible"
                    className="flex cursor-pointer items-start gap-3 rounded-xl border border-border/60 bg-background/40 p-4 transition-colors hover:border-brand-secondary/40"
                  >
                    <Checkbox
                      id="intake-flexible"
                      checked={form.budgetFlexible}
                      onCheckedChange={(checked) => update("budgetFlexible", Boolean(checked))}
                      disabled={submitting}
                      className="mt-0.5 shrink-0"
                    />
                    <span>
                      <span className="block text-sm font-medium">My budget is flexible — open to negotiation</span>
                      <span className="mt-1 block text-sm text-muted-foreground">
                        We&apos;ll suggest options above and below it, so you can choose what to include.
                      </span>
                    </span>
                  </label>}
                  <ChoicePills
                    id="intake-timeline"
                    label="When do you need it?"
                    name="timeline"
                    options={TIMELINES}
                    value={form.timeline}
                    onChange={(value) => update("timeline", value)}
                    error={errors.timeline}
                    disabled={submitting}
                  />
                </>
              )}

              {current.id === "extras" && (
                <>
                  <FileDropzone files={files} onMerge={mergeFiles} onRemove={removeFile} error={errors.files} disabled={submitting} />
                  <label
                    htmlFor="intake-call"
                    className="flex cursor-pointer items-start gap-3 rounded-xl border border-border/60 bg-background/40 p-4 transition-colors hover:border-brand-secondary/40"
                  >
                    <Checkbox
                      id="intake-call"
                      checked={form.wantsCall}
                      onCheckedChange={(checked) => update("wantsCall", Boolean(checked))}
                      disabled={submitting}
                      className="mt-0.5 shrink-0"
                    />
                    <span>
                      <span className="block text-sm font-medium">I&apos;d like an intro call about this</span>
                      <span className="mt-1 block text-sm text-muted-foreground">
                        We&apos;ll suggest a Google Meet time after reading your brief.
                      </span>
                    </span>
                  </label>
                </>
              )}

              {current.id === "review" && (
                <div className="space-y-3">
                  <ReviewSection title="Package" onEdit={() => goToStep(0)} disabled={submitting}>
                    {form.packageName || "—"}
                  </ReviewSection>
                  <ReviewSection title="Project" onEdit={() => goToStep(1)} disabled={submitting}>
                    <span className="font-medium text-foreground">{form.projectName || "—"}</span>
                    <span className="block">{form.projectType || "—"}</span>
                  </ReviewSection>
                  <ReviewSection title="Details" onEdit={() => goToStep(2)} disabled={submitting}>
                    <span className="line-clamp-4 whitespace-pre-wrap">{form.description || "—"}</span>
                    {form.features.length > 0 && (
                      <span className="mt-2 flex flex-wrap gap-1.5">
                        {form.features.map((feature) => (
                          <span key={feature} className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-foreground">{feature}</span>
                        ))}
                      </span>
                    )}
                  </ReviewSection>
                  <ReviewSection title="Budget & timing" onEdit={() => goToStep(3)} disabled={submitting}>
                    {form.budgetRange || "—"}{flexible ? NEGOTIABLE : ""} · {form.timeline || "—"}
                  </ReviewSection>
                  <ReviewSection title="Files & call" onEdit={() => goToStep(4)} disabled={submitting}>
                    {files.length ? `${files.length} ${files.length === 1 ? "file" : "files"}: ${files.map((f) => f.name).join(", ")}` : "No files"}
                    <span className="block">{form.wantsCall ? "You'd like an intro call" : "No call requested"}</span>
                  </ReviewSection>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {submitError && (
            <p role="alert" className="mt-5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {submitError}
            </p>
          )}
        </div>

        {/* Back / Next — pinned to the bottom of the screen on phones while the form is in view. */}
        {/* Right padding keeps Next clear of the floating back-to-top button (bottom-right, all sizes). */}
        <div className="sticky bottom-0 z-10 flex items-center gap-2 rounded-b-2xl border-t border-border/60 bg-background/90 p-3 pr-18 backdrop-blur-xl sm:static sm:gap-3 sm:bg-transparent sm:pl-8 sm:pr-20 sm:py-5 sm:backdrop-blur-none">
          {step > 0 ? (
            <Button type="button" variant="outline" onClick={() => goToStep(step - 1)} disabled={submitting} className="h-12 gap-1.5 px-4 sm:h-11">
              <ArrowLeft className="size-4" />
              Back
            </Button>
          ) : (
            <span className="hidden text-sm text-muted-foreground sm:block">Takes about 3 minutes · we reply within 1 business day</span>
          )}
          <Button type="submit" disabled={submitting} className="group relative h-12 flex-1 gap-2 overflow-hidden text-base sm:ml-auto sm:h-11 sm:min-w-44 sm:flex-none sm:text-sm">
            <span className="absolute inset-0 button-hover-gradient opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
            <span className="relative z-10 inline-flex items-center gap-2">
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Sending…
                </>
              ) : step === LAST ? (
                <>
                  Send my brief
                  <Send className="size-4" />
                </>
              ) : (
                <>
                  {step === LAST - 1 ? "Review" : "Next"}
                  <ArrowRight className="size-4" />
                </>
              )}
            </span>
          </Button>
        </div>
      </form>
    </section>
  );
}

function ReviewSection({
  title,
  onEdit,
  disabled,
  children,
}: {
  title: string;
  onEdit: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border/60 bg-background/40 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</p>
        <div className="mt-1 text-sm text-muted-foreground">{children}</div>
      </div>
      <Button type="button" variant="ghost" size="sm" onClick={onEdit} disabled={disabled} className="h-9 shrink-0 gap-1.5" aria-label={`Edit ${title.toLowerCase()}`}>
        <Pencil className="size-3.5" />
        Edit
      </Button>
    </div>
  );
}

/* ═════════════════════════ small parts ═════════════════════════ */

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  );
}

/** One-tap choices: real radio inputs (keyboard + screen reader friendly), styled as pills. */
function ChoicePills({
  id,
  label,
  name,
  options,
  value,
  onChange,
  error,
  disabled,
}: {
  id: string;
  label: string;
  name: string;
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <fieldset id={id} tabIndex={-1} aria-describedby={error ? `${id}-error` : undefined} className="space-y-2 outline-none">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          // `relative` keeps the visually-hidden radio inside the pill, so focusing it doesn't scroll the page.
          <label key={option} className="relative cursor-pointer">
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              disabled={disabled}
              className="peer sr-only"
            />
            <span
              className={cn(
                "flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors",
                "border-border/70 bg-background/50 hover:border-brand-secondary/40",
                "peer-checked:border-brand-secondary peer-checked:bg-brand-secondary/10 peer-checked:font-medium peer-checked:text-brand-secondary dark:peer-checked:text-blue-400",
                "peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background",
                "peer-disabled:opacity-50",
                error && "border-destructive/50"
              )}
            >
              {value === option && <Check className="size-3.5" />}
              {option}
            </span>
          </label>
        ))}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </fieldset>
  );
}

function PackageOption({
  name,
  price,
  description,
  features,
  featured,
  checked,
  onChange,
  disabled,
}: {
  name: string;
  price: string;
  description: string;
  features?: string[];
  featured?: boolean;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative flex flex-col rounded-xl border bg-background/50 transition-colors",
        checked ? "border-brand-secondary ring-1 ring-brand-secondary/40" : "border-border/70 hover:border-brand-secondary/40"
      )}
    >
      <label className="relative flex flex-1 cursor-pointer gap-2.5 p-3 sm:gap-3 sm:p-4">
        <input
          type="radio"
          name="packageName"
          value={name}
          checked={checked}
          onChange={onChange}
          disabled={disabled}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className={cn(
            "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
            "peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background",
            checked ? "border-brand-secondary bg-brand-secondary text-white" : "border-border"
          )}
        >
          {checked && <Check className="size-3" />}
        </span>
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-heading text-base font-semibold">{name}</span>
            {featured && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-secondary/10 px-2 py-0.5 text-xs font-medium text-brand-secondary dark:text-blue-400">
                <Sparkles className="size-3" /> Popular
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-sm font-medium text-foreground/90">{price}</span>
          <span className="mt-1 block text-xs text-pretty text-muted-foreground sm:text-sm">{description}</span>
        </span>
      </label>
      {features && (
        <details className="group border-t border-border/50 px-3 py-2.5 text-sm sm:px-4">
          <summary className="flex cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
            What&apos;s included
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="mt-2 space-y-1.5">
            {features.map((feature) => (
              <li key={feature} className="flex gap-2 text-muted-foreground">
                <Check className="mt-0.5 size-4 shrink-0 text-success" />
                {feature}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function FeatureChipInput({
  features,
  onAdd,
  onRemove,
  disabled,
}: {
  features: string[];
  onAdd: (tag: string) => void;
  onRemove: (tag: string) => void;
  disabled: boolean;
}) {
  const [draft, setDraft] = React.useState("");

  function commit(raw: string) {
    raw.split(",").forEach((part) => onAdd(part));
    setDraft("");
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commit(draft);
    } else if (e.key === "Backspace" && !draft && features.length > 0) {
      onRemove(features[features.length - 1]);
    }
  }

  return (
    <div className="space-y-2">
      <Label htmlFor="intake-features-input">
        Must-have features <span className="font-normal text-muted-foreground">(optional)</span>
      </Label>
      {features.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Features added">
          {features.map((tag) => (
            <li
              key={tag}
              className="flex items-center gap-1 rounded-full bg-brand-secondary/10 py-1 pr-1 pl-3 text-sm text-brand-secondary ring-1 ring-brand-secondary/20 dark:text-blue-400"
            >
              {tag}
              <button
                type="button"
                onClick={() => onRemove(tag)}
                disabled={disabled}
                aria-label={`Remove ${tag}`}
                className="grid size-6 place-items-center rounded-full opacity-70 transition-opacity hover:bg-brand-secondary/15 hover:opacity-100"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          id="intake-features-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => { if (draft.trim()) commit(draft); }}
          placeholder={features.length ? "Add another…" : "e.g. Online payments"}
          aria-describedby="intake-features-hint"
          enterKeyHint="done"
          disabled={disabled}
          className="h-11 sm:h-10"
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => commit(draft)}
          disabled={disabled || !draft.trim()}
          className="h-11 shrink-0 gap-1.5 sm:h-10"
        >
          <Plus className="size-4" />
          Add
        </Button>
      </div>
      <p id="intake-features-hint" className="text-xs text-muted-foreground">
        Press Enter or tap Add after each one. Each feature shapes your quote — you can add or drop things later.
      </p>
    </div>
  );
}

function FileDropzone({
  files,
  onMerge,
  onRemove,
  error,
  disabled,
}: {
  files: File[];
  onMerge: (f: File[]) => void;
  onRemove: (i: number) => void;
  error?: string;
  disabled: boolean;
}) {
  const [dragging, setDragging] = React.useState(false);

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    const dropped = Array.from(e.dataTransfer.files);
    if (dropped.length) onMerge(dropped);
  }

  return (
    <div className="space-y-3">
      <Label htmlFor="intake-files">Reference files</Label>
      <label
        htmlFor="intake-files"
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-6 text-center transition-colors",
          dragging
            ? "border-brand-secondary/70 bg-brand-secondary/5"
            : "border-border/80 bg-background/40 hover:border-brand-secondary/40 hover:bg-muted/30",
          error && "border-destructive/60",
          disabled && "pointer-events-none opacity-50"
        )}
      >
        <Upload className="size-5 text-muted-foreground" />
        <span className="text-sm font-medium">
          {dragging ? "Drop to attach" : (
            <>
              <span className="sm:hidden">Tap to choose files</span>
              <span className="hidden sm:inline">Drop files here or click to choose</span>
            </>
          )}
        </span>
        <span className="text-xs text-muted-foreground">
          Briefs, wireframes, brand assets — up to {MAX_FILES} files, 25 MB each
        </span>
        <input
          id="intake-files"
          type="file"
          multiple
          accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.svg,.zip,.sketch,.fig"
          className="sr-only"
          onChange={(e) => {
            const picked = e.target.files;
            if (picked?.length) onMerge(Array.from(picked));
            e.target.value = "";
          }}
          aria-describedby={error ? "intake-files-error" : undefined}
          disabled={disabled}
        />
      </label>
      <FieldError id="intake-files-error" message={error} />

      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((file, i) => (
            <li
              key={`${file.name}-${i}`}
              className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/40 py-1.5 pr-1.5 pl-3 text-sm"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Paperclip className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{file.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{fmtFileSize(file.size)}</span>
              </span>
              <button
                type="button"
                onClick={() => onRemove(i)}
                disabled={disabled}
                className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label={`Remove ${file.name}`}
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ══════════════════ How the portal works ═══════════════════════ */

const PORTAL_PROMISES = [
  { icon: ListChecks, title: "You approve every milestone", body: "Review each deliverable and sign it off — or send it back with notes." },
  { icon: FileCheck, title: "Files land here", body: "Designs, builds and assets are shared here as soon as they're ready." },
  { icon: ReceiptText, title: "Invoices in one place", body: "Every payment request shows up here, with its status at a glance." },
  { icon: CalendarCheck, title: "Book a call anytime", body: "Request a Google Meet and we confirm the time right here." },
] as const;

/** A compact explainer for clients who haven't started a project yet. */
export function PortalHowItWorks() {
  return (
    <section aria-labelledby="how-heading" className="rounded-2xl border border-border/60 bg-background/40 p-4 sm:p-6">
      <h2 id="how-heading" className="font-heading text-lg font-semibold">
        What happens after you send a brief
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        We review it, reply within 1 business day, and once we start, your whole project lives here.
      </p>
      <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {PORTAL_PROMISES.map(({ icon: Icon, title, body }) => (
          <li key={title} className="flex gap-3 lg:flex-col">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-secondary/10 text-brand-secondary dark:text-blue-400">
              <Icon className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{title}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{body}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
