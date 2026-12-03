import { z } from "zod";
export const categories = {
  messages: "Messages", requests: "Requests", quotations: "Quotations", projects: "Projects",
  milestones: "Milestones", files: "Files", invoices: "Invoices and payments", meetings: "Meetings",
  support: "Support", announcements: "Announcements",
} as const;
export const categoryKeys = Object.keys(categories) as (keyof typeof categories)[];
export const staffOnlyEvents = ["inquiry_received", "inquiry_followup", "contact_received", "request_submitted", "request_file",
  "quote_response", "quote_followup", "milestone_reviewed", "client_project_file", "meeting_requested"] as const;
export const staffOnlyEventsSql = staffOnlyEvents.map(event => `'${event}'`).join(",");
const hour = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const preferencesSchema = z.object({
  enabled: z.boolean(), categories: z.array(z.enum(categoryKeys)).max(categoryKeys.length).transform((values) => [...new Set(values)]),
  sound: z.boolean(), sensitive: z.boolean(), quiet: z.boolean(), start: hour, end: hour,
  zone: z.string().min(1).max(70).refine((value) => {
    try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; }
  }),
  quotationDays: z.number().int().min(0).max(30), invoiceDays: z.number().int().min(0).max(30),
  meetingMinutes: z.number().int().min(0).max(2880), milestoneDays: z.number().int().min(0).max(30),
});
export type ConnectPreferences = z.output<typeof preferencesSchema>;
export const clientPreferencesPatch = preferencesSchema.pick({
  enabled: true, sound: true, sensitive: true, categories: true, quiet: true, start: true, end: true, zone: true,
}).partial().strict();
export const defaultPreferences: ConnectPreferences = {
  enabled: false, categories: categoryKeys, sound: true, sensitive: false, quiet: false,
  start: "22:00", end: "07:00", zone: "UTC", quotationDays: 3, invoiceDays: 3, meetingMinutes: 60, milestoneDays: 2,
};
export function inQuietHours(preferences: ConnectPreferences, now = new Date()) {
  if (!preferences.quiet || preferences.start === preferences.end) return false;
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: preferences.zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  return preferences.start < preferences.end ? time >= preferences.start && time < preferences.end :
    time >= preferences.start || time < preferences.end;
}
export function readPreferences(content: string | null) {
  if (!content) return defaultPreferences;
  try { const result = preferencesSchema.safeParse({ ...defaultPreferences, ...JSON.parse(content) }); return result.success ? result.data : defaultPreferences; }
  catch { return defaultPreferences; }
}
