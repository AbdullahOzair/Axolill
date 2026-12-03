import { getCloudflareContext } from "@opennextjs/cloudflare";
import { z } from "zod";
import { badRequest, json, newId, notFound, parseBody, requireSession } from "@/lib/api";
import { getServerSession } from "@/lib/auth";
import { connectDevices, connectD1, listConnect, markConnect, noticeForUser, notificationDestination, notificationId, unreadCount } from "@/lib/connect-store";
import { connectDispatch, validatedPushConfig } from "@/lib/connect-worker";
import { allowedPushEndpoint, decode, validPushKeys } from "@/lib/connect-push";
import { clientPreferencesPatch, defaultPreferences, preferencesSchema, readPreferences, staffOnlyEventsSql } from "@/lib/connect-model";
import { withApiErrors } from "@/lib/http-security";

type Context = { params: Promise<{path?:string[]}> };
const subscription = z.object({ endpoint:z.string().max(2000), p256dh:z.string().max(87), auth:z.string().max(22),
  label:z.string().trim().min(1).max(80), browser:z.string().trim().max(60), platform:z.string().trim().max(60) });
const setting = z.discriminatedUnion("action",[
  z.object({action:z.literal("preferences"), config:preferencesSchema}),
  z.object({action:z.literal("client-preferences"), config:clientPreferencesPatch}),
  z.object({action:z.literal("device"), subscription}),
  z.object({action:z.enum(["remove","test"]), id:z.uuid()}),
  z.object({action:z.literal("read-all")}),
  z.object({action:z.enum(["read","archive","restore"]),id:z.string().regex(notificationId)}),
]);
export const dynamic = "force-dynamic";
export const GET = withApiErrors("connect.read",async (request:Request,context:Context)=>{
  const auth = await requireSession();
  if (auth instanceof Response) return auth;
  const [area,deviceId,id,extra] = (await context.params).path ?? [];
  const actor=auth.user;
  const d1=connectD1();
  if (!area) {
    const url = new URL(request.url);
    if (!url.searchParams.has("count")) return json(await listConnect(actor.id,url.searchParams));
    const [unread,project,recent] = await Promise.all([unreadCount(actor.id), actor.role==="client" ?
      d1.prepare("select id from project where clientId=? limit 1").bind(actor.id).first() : null,
      url.searchParams.has("recent") ? d1.prepare(`select id,title,body,createdAt from connect_notification where userId=? and readAt is null
        and archivedAt is null and createdAt>=unixepoch()-120 and (event not in (${staffOnlyEventsSql}) or ?='admin')
        order by createdAt desc,id desc limit 8`).bind(actor.id,actor.role).all() : null]);
    return json({unread,hasProjects:Boolean(project),recent:recent?.results});
  }
  const current = (await getServerSession())?.session.id;
  if (area==="devices" && !deviceId) {
    const [record, devices, config] = await Promise.all([
      d1.prepare("select config from connect_preference where userId=?").bind(actor.id).first<{config:string}>(),
      connectDevices(actor.id,current ?? null),
      validatedPushConfig(getCloudflareContext().env),
    ]);
    return json({preferences:readPreferences(record?.config ?? null), devices,
      publicKey:config?.publicKey ?? null});
  }
  if (area === "test" && deviceId && notificationId.test(deviceId) && !id && current) {
    const test = await d1.prepare(`select n.dispatchedAt, d.status, d.attempts, d.lease, d.lastCode
      from connect_notification n join connect_device v on v.id=n.entityId and v.userId=n.userId
      left join connect_delivery d on d.notificationId=n.id and d.deviceId=v.id
      where n.id=? and n.userId=? and n.event='test' and v.sessionId=?`)
      .bind(deviceId,actor.id,current).first<{dispatchedAt:number|null;status:string|null;attempts:number|null;lease:string|null;lastCode:number|null}>();
    if (!test) return notFound();
    const providerStatus = test.lastCode || null;
    const state = test.status === "sent" ? "accepted" : test.status === "failed" ?
      providerStatus === 404 || providerStatus === 410 ? "expired" : "failed" :
      test.status === "skipped" || (!test.status && test.dispatchedAt) ? "skipped" :
      test.lease ? "attempting" : test.attempts ? "retry" : "queued";
    return json({state, providerStatus});
  }
  if (area!=="push" || !deviceId || !id || extra || !notificationId.test(id) || !z.uuid().safeParse(deviceId).success || !current) return notFound();
  const match = await d1.prepare(`select p.config from connect_device d join session s on s.id=d.sessionId
    left join connect_preference p on p.userId=d.userId where d.id=? and d.sessionId=? and d.userId=? and s.expiresAt>unixepoch() and d.active=1`)
    .bind(deviceId,current,actor.id).first<{config:string}>();
  const notice=match && await noticeForUser(id,actor.id);
  const preferences=readPreferences(match?.config ?? null);
  if (!notice || !preferences.enabled || notice.archivedAt || notice.readAt ||
      (notice.event!=="test" && (!preferences.categories.some((item)=>item===notice.category) || !await notificationDestination(notice,actor))))
    return notFound();
  return json({title:preferences.sensitive ? notice.title : "Axonill Connect",
    body:preferences.sensitive ? notice.body : notice.event==="test" ? "Test notification received." : "You have a new workspace update.",
    silent:!preferences.sound, unread:await unreadCount(actor.id)});
});

export const POST = withApiErrors("connect.write",async (request:Request,context:Context)=>{
  const auth = await requireSession(request);
  if (auth instanceof Response) return auth;
  if ((await context.params).path?.length) return notFound();
  const actor=auth.user;
  const {env,ctx}=getCloudflareContext();
  const d1=env.DB;
  const body=await parseBody(request,setting);
  if (body instanceof Response) return body;
  const rateGuard = body.action==="test" ? env.CONTACT_RATE_LIMITER : env.INQUIRY_ANALYTICS_RATE_LIMITER;
  if (!(await rateGuard.limit({key:"connect:"+actor.id+":"+(body.action==="test"?"test":"manage")})).success)
    return json({error:"Too many changes. Try again in a minute."},429);
  if (body.action==="read-all" || body.action==="read" || body.action==="archive" || body.action==="restore") {
    await markConnect(actor.id,body.action,"id" in body?body.id:undefined);
    return json({unread:await unreadCount(actor.id)});
  }
  if (body.action==="preferences") {
    await d1.prepare("insert into connect_preference(userId,config) values(?,?) on conflict(userId) do update set config=excluded.config")
      .bind(actor.id,JSON.stringify(body.config)).run();
    return json({saved:true});
  }
  if (body.action === "client-preferences") {
    if (actor.role !== "client") return notFound();
    const record = await d1.prepare(`insert into connect_preference(userId,config)
      values(?,json_patch(?,?)) on conflict(userId) do update set config=json_patch(connect_preference.config,?)
      returning config`).bind(actor.id, JSON.stringify(defaultPreferences), JSON.stringify(body.config), JSON.stringify(body.config)).first<{config:string}>();
    return json({ preferences: readPreferences(record?.config ?? null) });
  }
  if (body.action==="remove") {
    await d1.prepare("delete from connect_device where id=? and userId=?").bind(body.id,actor.id).run();
    return json({saved:true});
  }
  if (!await validatedPushConfig(env)) return json({error:"Push delivery configuration is missing or invalid on this deployment."},503);
  const sessionId=(await getServerSession())?.session.id;
  if (!sessionId) return notFound();
  if (body.action==="device") {
    const item=body.subscription;
    if (!allowedPushEndpoint(item.endpoint) || !validPushKeys(item.p256dh,item.auth)) return badRequest("Unsupported notification subscription.");
    try { await crypto.subtle.importKey("raw",decode(item.p256dh),{name:"ECDH",namedCurve:"P-256"},false,[]); }
    catch { return badRequest("Invalid notification subscription key."); }
    const id=newId();
    const configuration = await d1.prepare("select config from connect_preference where userId=?").bind(actor.id).first<{config:string}>();
    const current=readPreferences(configuration?.config ?? null);
    const changed=await d1.batch([
      d1.prepare(`delete from connect_device where endpoint=? and (userId!=? or sessionId!=?) and p256dh=? and authSecret=?`).bind(item.endpoint,actor.id,sessionId,item.p256dh,item.auth),
      d1.prepare(`insert into connect_device(id,userId,sessionId,endpoint,p256dh,authSecret,label,browser,platform)
        select ?,?,?,?,?,?,?,?,? where exists(select 1 from session where id=? and userId=? and expiresAt>unixepoch())
        and ((select count(*) from connect_device where userId=? and active=1)<12 or exists(select 1 from connect_device where endpoint=? and userId=?))
        on conflict(endpoint) do update set active=1,p256dh=excluded.p256dh,authSecret=excluded.authSecret,label=excluded.label,browser=excluded.browser,
          platform=excluded.platform,updatedAt=unixepoch()
        where connect_device.userId=excluded.userId and connect_device.sessionId=excluded.sessionId returning id`)
        .bind(id,actor.id,sessionId,item.endpoint,item.p256dh,item.auth,item.label,item.browser,item.platform,sessionId,actor.id,actor.id,item.endpoint,actor.id),
      d1.prepare(`insert into connect_preference(userId,config)
        select ?,? where exists(select 1 from connect_device where endpoint=? and userId=? and sessionId=?)
        on conflict(userId) do update set config=json_set(config,'$.enabled',json('true'))`)
        .bind(actor.id,JSON.stringify({...defaultPreferences,...current,enabled:true}),item.endpoint,actor.id,sessionId),
    ]);
    return changed[1].results.length ? json({id:(changed[1].results[0] as {id:string}).id},201) : badRequest("This subscription could not be registered. Remove an older device or reset this browser?s notification subscription.");
  }
  if (body.action !== "test") return badRequest("Unknown action.");
  const sent=await d1.prepare(`insert into connect_notification(userId,event,category,title,body,entity,entityId,key)
    select userId,'test','announcements','Test notification','A test push was requested for this device.','device',id,?
    from connect_device where id=? and userId=? and sessionId=? and active=1
    and exists(select 1 from connect_preference where userId=connect_device.userId and json_extract(config,'$.enabled')=1) returning id`)
    .bind("test:"+newId(),body.id,actor.id,sessionId).first<{id:string}>();
  if (!sent) return notFound("Enable notifications on this browser before sending a test.");
  ctx.waitUntil(connectDispatch(env).catch(()=>console.error("connect_dispatch_failed")));
  return json({queued:true,id:sent.id},202);
});
