"use client";

type Bucket = { label: string; value: number };
export type Analytics = {
  metrics: {
    total: number; new: number; qualified: number; meetings: number; proposals: number; converted: number; convertedClients: number; lost: number;
    averageResponseSeconds: number | null; pending: number; overdue: number; upcoming: number; unassigned: number; upcomingMeetings: number;
    qualifiedFunnel: number; proposalFunnel: number; convertedFunnel: number;
  };
  visitor: { viewed: number; selected: number; started: number; submitted: number; anySubmitted: number };
  type: (Bucket & { converted: number })[];
  timeline: Bucket[]; countries: Bucket[]; markets: Bucket[]; services: Bucket[]; sources: Bucket[];
  domesticCountry: string;
};

import { inquiryCountry } from "@/lib/inquiries";
import styles from "./conversions.module.css";

const count = new Intl.NumberFormat("en");
const percent = (current: number, previous: number) => previous ? (current / previous * 100).toFixed(1) + "%" : "—";
const kind = (value: string) => value.charAt(0) + value.slice(1).toLowerCase();

function Bars({ title, rows, percentage = false }: { title: string; rows: Bucket[]; percentage?: boolean }) {
  const max = percentage ? 100 : Math.max(1, ...rows.map(({ value }) => value));
  return (
    <figure className={styles.chart}>
      <figcaption>{title}</figcaption>
      {rows.length ? <ul>{rows.map(({ label, value }) => (
        <li key={label}>
          <div><span>{label}</span><strong>{percentage ? value.toFixed(1) + "%" : count.format(value)}</strong></div>
          <span aria-hidden className={styles.bar}><span style={{ width: (value / max * 100) + "%" }} /></span>
        </li>
      ))}</ul> : <p>No data in this date range.</p>}
    </figure>
  );
}

function Funnel({ title, rows, unit }: { title: string; rows: Bucket[]; unit: string }) {
  return (
    <figure className={styles.chart}>
      <figcaption>{title}</figcaption>
      <ol>{rows.map(({ label, value }, index) => (
        <li key={label}>
          <div><span>{label}</span><strong>{count.format(value)} {unit}</strong></div>
          <span aria-hidden className={styles.bar}><span style={{ width: percent(value, rows[0].value).replace("—", "0%") }} /></span>
          {index > 0 && <small>{percent(value, rows[index - 1].value)} from previous stage</small>}
        </li>
      ))}</ol>
    </figure>
  );
}

/**
 * A drill-down: the list filters that show exactly the records a card counts.
 * `{}` means "everything in the period" (Total).
 */
export type Drill = { label: string; filters: Record<string, string> };
export const DRILLS = {
  total: { label: "All inquiries", filters: {} },
  new: { label: "New inquiries", filters: { stage: "new" } },
  qualified: { label: "Qualified leads", filters: { milestone: "qualified" } },
  meetings: { label: "Leads with meetings booked", filters: { milestone: "meeting" } },
  proposals: { label: "Proposals sent", filters: { milestone: "proposal" } },
  converted: { label: "Converted clients", filters: { stage: "converted" } },
  lost: { label: "Lost leads", filters: { stage: "lost" } },
  pending: { label: "Pending follow-ups", filters: { followUp: "pending" } },
  unassigned: { label: "Unassigned open leads", filters: { assignee: "unassigned", open: "1" } },
  overdue: { label: "Overdue follow-ups", filters: { followUp: "overdue" } },
  upcoming: { label: "Follow-ups in the next 7 days", filters: { followUp: "upcoming" } },
  upcomingMeetings: { label: "Leads with upcoming consultations", filters: { milestone: "upcomingMeeting" } },
} satisfies Record<string, Drill>;

export function InquiryAnalytics({ data, onDrill, active }: { data: Analytics; onDrill?: (drill: Drill) => void; active?: string }) {
  const { metrics: m, visitor: v } = data;
  const metricRows: [string, number | string, Drill?][] = [
    ["Total inquiries", m.total, DRILLS.total], ["New inquiries", m.new, DRILLS.new], ["Qualified leads", m.qualified, DRILLS.qualified],
    ["Meetings booked", m.meetings, DRILLS.meetings], ["Proposals sent", m.proposals, DRILLS.proposals],
    ["Converted clients", m.convertedClients, DRILLS.converted],
    ["Lost leads", m.lost, DRILLS.lost], ["Lead-to-client conversion", percent(m.converted, m.total)],
    ["Average first response", m.averageResponseSeconds === null ? "—" :
      m.averageResponseSeconds < 3600 ? Math.round(m.averageResponseSeconds / 60) + " min" : (m.averageResponseSeconds / 3600).toFixed(1) + " hr"],
    ["Pending follow-ups", m.pending, DRILLS.pending],
  ];
  const alerts: [number, string, Drill][] = [
    [m.new, "new", DRILLS.new], [m.unassigned, "unassigned", DRILLS.unassigned], [m.overdue, "overdue follow-ups", DRILLS.overdue],
    [m.upcoming, "follow-ups in the next 7 days", DRILLS.upcoming], [m.upcomingMeetings, "upcoming consultations", DRILLS.upcomingMeetings],
  ];
  return (
    <div className={styles.analytics}>
      <div className={styles.alerts} aria-label="Inquiry notifications">
        {alerts.map(([value, label, drill]) => onDrill
          ? <button key={label} type="button" className={styles.alert} aria-pressed={active === drill.label}
            onClick={() => onDrill(drill)} title={"Show " + drill.label.toLowerCase()}><strong>{value}</strong> {label}</button>
          : <span key={label}><strong>{value}</strong> {label}</span>)}
      </div>
      <ul className={styles.metrics}>
        {metricRows.map(([label, value, drill]) => {
          const body = <><span className={styles.metricLabel}>{label}</span>
            <strong className={styles.metricValue}>{typeof value === "number" ? count.format(value) : value}</strong></>;
          return <li key={label}>{drill && onDrill
            ? <button type="button" aria-pressed={active === drill.label} onClick={() => onDrill(drill)} title={"Show " + drill.label.toLowerCase()}>{body}</button>
            : <div>{body}</div>}</li>;
        })}
      </ul>
      <p className={styles.hint}>UTC date range. Inquiries are grouped by submission date and measured through today. First response uses the first move to Contacted. Meetings booked counts scheduled and completed meetings linked to the cohort.</p>
      <div className={styles.chartGrid}>
        <Funnel title="Visitor funnel" unit="sessions" rows={[
          { label: "Work With Us viewed", value: v.viewed }, { label: "Card selected", value: v.selected },
          { label: "Inquiry form started", value: v.started }, { label: "Inquiry submitted", value: v.submitted },
        ]} />
        <Funnel title="Lead conversion funnel" unit="leads" rows={[
          { label: "Inquiry submitted", value: m.total }, { label: "Lead qualified", value: m.qualifiedFunnel },
          { label: "Proposal sent", value: m.proposalFunnel }, { label: "Client converted", value: m.convertedFunnel },
        ]} />
      </div>
      <p className={styles.hint}>Visitor-to-inquiry conversion is {percent(v.anySubmitted, v.viewed)} for consenting sessions first seen during the date range. Both funnels count completed steps in sequence. Direct conversions still count in the overall lead-to-client rate.</p>
      <details className={styles.panel}>
        <summary>Reporting breakdowns</summary>
        <div className={styles.chartGrid}>
          <Bars title="Inquiries by type" rows={data.type.map(({ label, value }) => ({ label: kind(label), value }))} />
          <Bars title="Inquiry trends (UTC)" rows={data.timeline} />
          <Bars title="Most requested services" rows={data.services} />
          <Bars title="Inquiry countries" rows={data.countries.map(({ label, value }) => ({ label: inquiryCountry(label), value }))} />
          <Bars title={`Domestic vs. international · ${inquiryCountry(data.domesticCountry)}`} rows={data.markets} />
          <Bars title="Conversion rate by inquiry type" percentage rows={data.type.map(
            ({ label, value, converted }) => ({ label: kind(label), value: value ? converted / value * 100 : 0 }),
          )} />
          <Bars title="Acquisition sources" rows={data.sources} />
        </div>
      </details>
    </div>
  );
}
