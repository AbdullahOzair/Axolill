import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { db } from "@/lib/api";
import type { SessionUser } from "@/lib/api";
import { desc, eq, and, isNull, notInArray, sql } from "drizzle-orm";
import { categoryKeys, staffOnlyEvents } from "./connect-model";
import { connectNotification } from "./db/schema";

export const connectD1 = () => getCloudflareContext().env.DB;
export const notificationId = /^[a-f0-9]{32}$/i;
const pathId = /^[A-Za-z0-9_-]{1,180}$/;

type NoticeActor = Pick<SessionUser, "id" | "role">;

function visibleNotices(actor: NoticeActor) {
  return and(eq(connectNotification.userId, actor.id),
    actor.role === "admin" ? undefined : notInArray(connectNotification.event, [...staffOnlyEvents]));
}

export async function unreadCount(actor: NoticeActor) {
  const value = await db().select({ count: sql<number>`count(*)`.mapWith(Number) }).from(connectNotification)
    .where(and(visibleNotices(actor),isNull(connectNotification.readAt),isNull(connectNotification.archivedAt))).get();
  return value?.count ?? 0;
}
export async function listConnect(actor: NoticeActor, search: URLSearchParams) {
  const category = categoryKeys.find((item) => item === search.get("category"));
  const cursor = search.get("before");
  const archive = search.get("filter")==="archived";
  const unread = search.get("filter")==="unread";
  const validCursor = cursor?.match(/^(\d{1,13}):([a-f0-9]{32})$/);
  const rows = await db().select({ id:connectNotification.id, event:connectNotification.event, category:connectNotification.category,
    title:connectNotification.title, body:connectNotification.body, readAt:connectNotification.readAt, archivedAt:connectNotification.archivedAt,
    createdAt:connectNotification.createdAt, entity:connectNotification.entity, entityId:connectNotification.entityId })
    .from(connectNotification).where(and(visibleNotices(actor),
      archive ? sql`${connectNotification.archivedAt} is not null` : isNull(connectNotification.archivedAt),
      unread ? isNull(connectNotification.readAt) : undefined, category ? eq(connectNotification.category,category) : undefined,
      validCursor ? sql`(${connectNotification.createdAt}, ${connectNotification.id}) < (${Number(validCursor[1])}, ${validCursor[2]})` : undefined))
    .orderBy(desc(connectNotification.createdAt),desc(connectNotification.id)).limit(31);
  const page = rows.slice(0,30);
  const last = page.at(-1);
  return { notifications: page, next: rows.length>30 && last ? last.createdAt+":"+last.id : null, unread: await unreadCount(actor) };
}

export async function notificationDestination(notice: Pick<typeof connectNotification.$inferSelect,"entity"|"entityId"|"event">, actor: SessionUser) {
  const {entity,entityId} = notice;
  if (!pathId.test(entityId)) return null;
  const d1 = connectD1();
  const admin = actor.role === "admin";
  if (!admin && staffOnlyEvents.some(event=>event===notice.event)) return null;
  const allowed = async (query: string) => Boolean(await d1.prepare(query).bind(entityId,actor.id,Number(admin)).first());
  const projectPath = (id: string, anchor = "") => "/portal?project="+encodeURIComponent(id)+anchor;
  if (entity === "conversation") {
    if (!await allowed(`select 1 from message_conversation c join user u on u.id=c.clientId and u.role='client' where c.id=? and (c.clientId=? or ?=1)`)) return null;
    return `${admin ? "/admin" : "/portal"}/messages?conversation=${encodeURIComponent(entityId)}`;
  }
  if (entity==="quotation") {
    if (!await allowed(`select 1 from quotation where id=? and deleted=0 and (?=clientId and archived=0 and sentAt is not null or ?=1)`)) return null;
    return admin ? "/admin/quotations/"+entityId : "/portal/quotations/"+entityId;
  }
  if (entity==="project") {
    if (!await allowed("select 1 from project where id=? and (clientId=? or ?=1)")) return null;
    return admin ? "/admin/projects?connect="+entityId : projectPath(entityId);
  }
  if (entity==="milestone" || entity==="file" || entity==="invoice") {
    const table = {milestone:"milestone",file:"project_file",invoice:"invoice"}[entity];
    const found = await d1.prepare(`select p.id from ${table} item join project p on p.id=item.projectId where item.id=? and (p.clientId=? or ?=1)`)
      .bind(entityId,actor.id,Number(admin)).first<{id:string}>();
    if (!found) return null;
    if (admin) return "/admin/projects?connect="+encodeURIComponent(found.id);
    return projectPath(found.id,"#connect-item-"+entityId);
  }
  if (entity==="meeting") {
    const found = await d1.prepare("select projectId from meeting where id=? and (clientId=? or ?=1)").bind(entityId,actor.id,Number(admin)).first<{projectId:string|null}>();
    if (!found) return null;
    return admin ? "/admin/meetings?connect="+entityId : found.projectId ? projectPath(found.projectId,"#connect-item-"+entityId) : "/portal#connect-item-"+entityId;
  }
  if (entity==="inquiry") {
    return admin && await d1.prepare("select 1 from inquiry where id=?").bind(entityId).first() ? "/admin/conversions?connect="+entityId : null;
  }
  if (entity==="request") {
    if (!await allowed("select 1 from lead where id=? and (clientId=? or ?=1)")) return null;
    return admin ? "/admin/leads?connect="+entityId : "/portal/requests?request="+entityId+"#"+entityId;
  }
  return entity==="device" ? (admin ? "/admin/connect-settings" : "/portal/connect-settings") : null;
}

export async function markConnect(actor: NoticeActor, action: string, id?: string) {
  const references = and(visibleNotices(actor),id ? eq(connectNotification.id,id) : undefined);
  if (action==="archive" || action==="restore") await db().update(connectNotification)
    .set({archivedAt:action==="archive"?sql`unixepoch()`:null}).where(references);
  else await db().update(connectNotification).set({readAt:sql`coalesce(${connectNotification.readAt},unixepoch())`})
    .where(and(references,id ? undefined : isNull(connectNotification.archivedAt)));
}

export async function connectDevices(userId: string,current:string|null) {
  const {results} = await connectD1().prepare(`select d.id,d.label,d.browser,d.platform,d.active,d.createdAt,d.updatedAt,d.succeededAt,d.failedAt,d.sessionId is ? as current
    from connect_device d join session s on s.id=d.sessionId and s.userId=d.userId
    where d.userId=? order by d.updatedAt desc`).bind(current,userId).all();
  return results;
}

export async function noticeForUser(id:string, actor: NoticeActor) {
  return db().select().from(connectNotification).where(and(eq(connectNotification.id,id),visibleNotices(actor))).get();
}

