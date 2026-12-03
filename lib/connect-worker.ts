import { inQuietHours, readPreferences, staffOnlyEventsSql } from "./connect-model";
import { sendPush, signingKey } from "./connect-push";
import { publishConnectNotice } from "./messaging-live";

export function pushConfig(env: CloudflareEnv) {
  const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
  const privateKey = env.VAPID_PRIVATE_KEY || "";
  const subject = env.VAPID_SUBJECT || "";
  return /^[\w-]{87}$/.test(publicKey) && /^[\w-]{43}$/.test(privateKey) && /^(mailto:|https:\/\/)/.test(subject)
    ? { publicKey, privateKey, subject } : null;
}

export async function validatedPushConfig(env: CloudflareEnv) {
  const config = pushConfig(env);
  if (!config) return null;
  try {
    await signingKey(config.publicKey, config.privateKey, config.subject);
    return config;
  } catch { return null; }
}

export async function createConnectReminders(db: D1Database) {
  const batchSize = 50;
  await db.batch([
    db.prepare(`insert or ignore into connect_notification (userId,event,category,title,body,entity,entityId,key)
      select q.clientId,'quote_expiry','quotations','Quotation expires soon','Review this quotation before it expires.','quotation',q.id,'quote-expiry:'||q.id||':'||q.expiry
      from quotation q left join connect_preference p on p.userId=q.clientId
      where q.clientId is not null and q.status in ('sent','viewed') and q.archived=0 and q.deleted=0
        and q.expiry>date('now','+5 hours') and q.expiry<=date('now','+5 hours','+'||coalesce(json_extract(p.config,'$.quotationDays'),3)||' days')
        and not exists(select 1 from quotation newer where newer.number=q.number and newer.revision>q.revision and newer.deleted=0)
        and not exists(select 1 from connect_notification n where n.userId=q.clientId and n.key='quote-expiry:'||q.id||':'||q.expiry)
      order by q.expiry,q.id limit ?`).bind(batchSize),
    db.prepare(`insert or ignore into connect_notification (userId,event,category,title,body,entity,entityId,key)
      select pr.clientId,'invoice_due','invoices','Invoice due soon','Check the invoice and its due date in your workspace.','invoice',i.id,'invoice-due:'||i.id||':'||i.dueDate
      from invoice i join project pr on pr.id=i.projectId left join connect_preference p on p.userId=pr.clientId
      where i.status='sent' and i.dueDate>unixepoch() and i.dueDate<=unixepoch()+86400*coalesce(json_extract(p.config,'$.invoiceDays'),3)
        and not exists(select 1 from connect_notification n where n.userId=pr.clientId and n.key='invoice-due:'||i.id||':'||i.dueDate)
      order by i.dueDate,i.id limit ?`).bind(batchSize),
    db.prepare(`insert or ignore into connect_notification (userId,event,category,title,body,entity,entityId,key)
      select pr.clientId,'invoice_overdue','invoices','Invoice overdue','An outstanding invoice has passed its due date.','invoice',i.id,'invoice-overdue:'||i.id||':'||i.dueDate
      from invoice i join project pr on pr.id=i.projectId where i.status in ('sent','overdue') and i.dueDate<=unixepoch() and i.dueDate>unixepoch()-432000
        and not exists(select 1 from connect_notification n where n.userId=pr.clientId and n.key='invoice-overdue:'||i.id||':'||i.dueDate)
      order by i.dueDate,i.id limit ?`).bind(batchSize),
    db.prepare(`insert or ignore into connect_notification (userId,event,category,title,body,entity,entityId,key)
      select m.clientId,'meeting_reminder','meetings','Meeting coming up','Check the scheduled time and joining details in your workspace.','meeting',m.id,'meeting-reminder:'||m.id||':'||m.scheduledAt
      from meeting m left join connect_preference p on p.userId=m.clientId
      where m.clientId is not null and m.status='scheduled' and m.scheduledAt>unixepoch()
        and m.scheduledAt<=unixepoch()+60*coalesce(json_extract(p.config,'$.meetingMinutes'),60)
        and not exists(select 1 from connect_notification n where n.userId=m.clientId and n.key='meeting-reminder:'||m.id||':'||m.scheduledAt)
      order by m.scheduledAt,m.id limit ?`).bind(batchSize),
    db.prepare(`insert or ignore into connect_notification (userId,event,category,title,body,entity,entityId,key)
      select pr.clientId,'review_reminder','milestones','Milestone is waiting for review','An approval still needs your attention.','milestone',m.id,'review-reminder:'||m.id||':'||m.updatedAt
      from milestone m join project pr on pr.id=m.projectId left join connect_preference p on p.userId=pr.clientId
      where m.status='awaiting_approval' and coalesce(json_extract(p.config,'$.milestoneDays'),2)>0
        and m.updatedAt <= unixepoch()-86400*coalesce(json_extract(p.config,'$.milestoneDays'),2)
        and m.updatedAt > unixepoch()-2592000
        and not exists(select 1 from connect_notification n where n.userId=pr.clientId and n.key='review-reminder:'||m.id||':'||m.updatedAt)
      order by m.updatedAt,m.id limit ?`).bind(batchSize),
    db.prepare(`insert or ignore into connect_notification (userId,event,category,title,body,entity,entityId,key)
      select u.id,'inquiry_followup','requests','Inquiry follow-up due','Review this open inquiry in Leads & Conversions.','inquiry',i.id,'followup:'||i.id||':'||i.followUpAt
      from inquiry i join user u on u.role='admin'
      where i.stage not in ('lost','converted') and i.followUpAt between unixepoch()-432000 and unixepoch()
        and not exists(select 1 from connect_notification n where n.userId=u.id and n.key='followup:'||i.id||':'||i.followUpAt)
      order by i.followUpAt,i.id,u.id limit ?`).bind(batchSize),
    db.prepare(`insert or ignore into connect_notification (userId,event,category,title,body,entity,entityId,key)
      select u.id,'quote_followup','quotations','Quotation follow-up due','Review the quotation and any recipient response.','quotation',q.id,'quote-followup:'||q.id
      from quotation q join user u on u.role='admin'
      where q.status in ('sent','viewed') and q.archived=0 and q.deleted=0 and q.expiry>=date('now','+5 hours')
      and q.sentAt<=unixepoch()-86400*coalesce(json_extract(q.branding,'$.reminderDays'),7)
      and not exists(select 1 from quotation newer where newer.number=q.number and newer.revision>q.revision and newer.deleted=0)
      and not exists(select 1 from connect_notification n where n.userId=u.id and n.key='quote-followup:'||q.id)
      order by q.sentAt,q.id,u.id limit ?`).bind(batchSize),
  ]);
}

export async function connectDispatch(env: CloudflareEnv, transport = sendPush) {
  const config = pushConfig(env);
  if (!config) return;
  const db = env.DB;
  const [, queued] = await db.batch<{userId:string}>([
    db.prepare(`insert or ignore into connect_delivery(id,notificationId,deviceId)
      select lower(hex(randomblob(16))),n.id,d.id from connect_notification n join connect_device d on d.userId=n.userId
      join session s on s.id=d.sessionId and s.userId=d.userId
      left join connect_preference p on p.userId=n.userId
      where n.id in (select id from connect_notification where dispatchedAt is null order by createdAt,id limit 50)
      and n.createdAt>unixepoch()-172800 and n.archivedAt is null and d.active=1
      and coalesce(json_extract(p.config,'$.enabled'),0)=1
      and (n.event!='test' or n.entityId=d.id)`),
    db.prepare(`update connect_notification set dispatchedAt=unixepoch()
      where id in (select id from connect_notification where dispatchedAt is null order by createdAt,id limit 50) returning userId`),
  ]);
  await Promise.allSettled([...new Set(queued.results.map(item=>item.userId))].map(async id=>publishConnectNotice(env,id)));
  const lease = crypto.randomUUID();
  const { results } = await db.prepare(`update connect_delivery set lease=?,nextAt=unixepoch()+120,attempts=attempts+1
    where id in (select id from connect_delivery where status='pending' and nextAt<=unixepoch() order by nextAt limit 8)
    returning id, notificationId, deviceId, attempts`).bind(lease).all<{id:string;notificationId:string;deviceId:string;attempts:number}>();
  await Promise.allSettled(results.map(async job => {
    const info = await db.prepare(`select d.*,n.event,n.category,n.entityId,n.createdAt as notificationCreated,n.archivedAt,p.config,
      case n.event
        when 'message_received' then exists(select 1 from message_conversation c join chat_message m on m.conversationId=c.id
          join user u on u.id=n.userId join user client on client.id=c.clientId and client.role='client'
          left join chat_participant member on member.conversationId=c.id and member.userId=n.userId
          where c.id=n.entityId and n.key='chat:'||m.id and m.deletedAt is null and coalesce(member.muted,0)=0
          and (m.senderRole='admin' and u.role='client' and u.id=c.clientId or m.senderRole='client' and u.role='admin'))
        when 'meeting_reminder' then exists(select 1 from meeting where id=n.entityId and status='scheduled' and scheduledAt>unixepoch() and n.key='meeting-reminder:'||id||':'||scheduledAt)
        when 'invoice_due' then exists(select 1 from invoice where id=n.entityId and status='sent' and dueDate>unixepoch() and n.key='invoice-due:'||id||':'||dueDate)
        when 'invoice_overdue' then exists(select 1 from invoice where id=n.entityId and status in ('sent','overdue') and dueDate<=unixepoch() and n.key='invoice-overdue:'||id||':'||dueDate)
        when 'review_reminder' then exists(select 1 from milestone where id=n.entityId and status='awaiting_approval' and n.key='review-reminder:'||id||':'||updatedAt)
        when 'inquiry_followup' then exists(select 1 from inquiry where id=n.entityId and stage not in ('lost','converted') and n.key='followup:'||id||':'||followUpAt)
        when 'quote_expiry' then exists(select 1 from quotation q where q.id=n.entityId and q.status in ('sent','viewed') and q.archived=0 and q.deleted=0 and q.expiry>=date('now','+5 hours')
           and not exists(select 1 from quotation newer where newer.number=q.number and newer.revision>q.revision and newer.deleted=0))
        when 'quote_followup' then exists(select 1 from quotation q where q.id=n.entityId and q.status in ('sent','viewed') and q.archived=0 and q.deleted=0 and q.expiry>=date('now','+5 hours')
           and not exists(select 1 from quotation newer where newer.number=q.number and newer.revision>q.revision and newer.deleted=0))
        else 1 end as current
      from connect_device d join session s on s.id=d.sessionId and s.userId=d.userId
        join connect_notification n on n.id=? and n.userId=d.userId
        left join connect_preference p on p.userId=d.userId where d.id=? and d.active=1
        and (n.event not in (${staffOnlyEventsSql}) or exists(select 1 from user where id=n.userId and role='admin'))`)
      .bind(job.notificationId,job.deviceId).first<{id:string; endpoint:string; p256dh:string; authSecret:string; event:string; category:string;
        config:string|null; notificationCreated:number; archivedAt:number|null; current:number}>();
    const preferences = readPreferences(info?.config ?? null);
    const set = (state: string, code: number | null, seconds: number, refund = false) =>
      db.prepare(`update connect_delivery set status=?,lastCode=?,nextAt=unixepoch()+?,lease=null,attempts=attempts-? where id=? and lease=?`)
        .bind(state,code,seconds,refund ? 1 : 0,job.id,lease);
    if (!info || !info.current || !preferences.enabled || (info.event!=="test" && !preferences.categories.some((item) => item===info.category)) ||
      info.archivedAt || info.notificationCreated < Date.now()/1000 - 172800) {
      await set("skipped",null,0).run();
      return;
    }
    if (info.event!=="test" && inQuietHours(preferences)) {
      await set("pending",null,900,true).run();
      return;
    }
    const result = await transport(info.endpoint,info.p256dh,info.authSecret,{
      id:job.notificationId, device:job.deviceId, timestamp:info.notificationCreated*1000,
      silent:!preferences.sound, preview:preferences.sensitive, test:info.event==="test",
    },config);
    const code = result.status;
    const delivered = code !== null && code >= 200 && code < 300;
    const inactive = code === 410 || code === 404;
    const retry = job.attempts < 5 && (code === null ? result.failure?.retryable === true : code === 408 || code === 429 || code >= 500);
    const retryDelay = retry ? Math.max(result.retryAfter ?? 0, Math.min(3600, 60 * 2 ** job.attempts)) : 0;
    console.info("connect_push_delivery", { event:info.event, deliveryId:job.id, attempt:job.attempts,
      stage:result.failure?.stage ?? (code !== null && code >= 300 && code < 400 ? "redirect" : "provider"),
      provider:result.provider, status:code, outcome:delivered?"accepted":inactive?"expired":retry?"retry":"failed",
      exception:result.failure?.exception, message:result.failure?.message, stack:result.failure?.stack,
      providerError:result.providerError, retryAfter:retry ? retryDelay : undefined });
    await db.batch([
      db.prepare(`update connect_device set ${delivered ? "succeededAt" : "failedAt"}=unixepoch(),active=case when ? then 0 else active end
        where id=? and exists(select 1 from connect_delivery where id=? and lease=?)`)
        .bind(Number(inactive),job.deviceId,job.id,lease),
      set(delivered ? "sent" : retry ? "pending" : "failed",code,retryDelay),
    ]);
  })).then(outcomes => {
    for (const [index, outcome] of outcomes.entries()) if (outcome.status==="rejected")
      console.error("connect_push_storage_failed", {deliveryId:results[index].id, attempt:results[index].attempts});
  });
}
