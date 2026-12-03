import { getCloudflareContext } from "@opennextjs/cloudflare";
import { z } from "zod";
import { badRequest, filesBucket, forbidden, json, mutationJson, notFound, parseBody, parseMultipart, requireSession } from "@/lib/api";
import { getServerSession } from "@/lib/auth";
import { PRIVATE_CACHE, withApiErrors } from "@/lib/http-security";
import { messageFileLimit, messageFileType } from "@/lib/messaging-files";
import { messagingPresence, messagingTicket, participants, publishMessageChange } from "@/lib/messaging-live";
import { chatConversations, chatHistory, chatUnread, conversationAccess, openConversation } from "@/lib/messaging-store";
import { safeFileName } from "@/lib/r2-upload";
import { connectDispatch } from "@/lib/connect-worker";
import { enqueueChatNotifications } from "@/lib/messaging-notices";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{path?:string[]}> };
const uuid = z.uuid();
const sendInput = z.object({ id:uuid, conversation:uuid, content:z.string().trim().max(4000), replyId:uuid.nullable(),projectId:z.string().max(180).nullable() });
const operations = z.discriminatedUnion("action",[
  z.object({action:z.literal("open"),client:z.string().min(1).max(180)}),
  z.object({action:z.literal("receipt"),conversation:uuid,through:z.number().int().positive(),read:z.boolean()}),
  z.object({action:z.literal("edit"),conversation:uuid,id:uuid,content:z.string().trim().min(1).max(4000)}),
  z.object({action:z.literal("delete"),conversation:uuid,id:uuid}),
  z.object({action:z.literal("react"),conversation:uuid,id:uuid,emoji:z.enum(["👍","❤️","😊","🎉","👀","🙏"]).nullable()}),
  z.object({action:z.literal("preference"),conversation:uuid,key:z.enum(["pinned","muted","archived"]),enabled:z.boolean()}),
]);
const positive = (value: string|null, fallback: number) => /^\d{1,15}$/.test(value??"") ? Number(value) : fallback;

export const GET = withApiErrors("messages.read",async (request:Request,context:Context)=>{
  const auth = await requireSession(); if (auth instanceof Response) return auth;
  const actor = auth.user;
  const {env} = getCloudflareContext();
  const db=env.DB;
  const path = (await context.params).path ?? [];
  const [area,id] = path;
  if (path.length>2) return notFound();
  const query=new URL(request.url).searchParams;
  const search=(query.get("q")??"").trim().toLowerCase().slice(0,100);
  if (area === "unread" && !id) {
    const [unread,identity] = await Promise.all([chatUnread(db,actor),actor.role==='client' ? db.prepare("select printf('AX-CL-%06d',number) as publicId from client_identity where userId=?").bind(actor.id).first<{publicId:string}>():null]);
    return json({unread,publicId:identity?.publicId});
  }
  if (area === "directory" && !id) {
    if (actor.role!=="admin") return forbidden();
    const {results}=await db.prepare(`select u.id,u.name,u.email,printf('AX-CL-%06d',i.number) as publicId from user u join client_identity i on i.userId=u.id
      where u.role='client' and (?='' or instr(lower(u.name),?)>0 or instr(lower(u.email),?)>0 or instr(lower(printf('AX-CL-%06d',i.number)),?)>0) order by u.name limit 20`)
      .bind(search,search,search,search).all();
    return json({clients:results});
  }
  if (!area) {
    if (actor.role==='client') await openConversation(db,actor.id);
    const filter = actor.role==='client' ? "all" : query.get("filter")??"all";
    const {results}=await chatConversations(db,actor,actor.role==='admin'?search:"",filter,positive(query.get("offset"),0));
    const conversations=await Promise.all(results.slice(0,40).map(async ({clientId,...row})=>({
      ...row, online:actor.role==='admin' ? (await messagingPresence(env,clientId).catch(()=>null))?.online??false : undefined,
    })));
    return json({conversations,more:results.length>40});
  }
  if (area === "attachment" && id && uuid.safeParse(id).success) {
    const file=await db.prepare(`select a.key,a.name,a.mime from chat_attachment a join chat_message m on m.id=a.messageId
      join message_conversation c on c.id=m.conversationId join user u on u.id=c.clientId and u.role='client'
      where a.messageId=? and m.deletedAt is null and (c.clientId=? or ?='admin')`).bind(id,actor.id,actor.role).first<{key:string;name:string;mime:string}>();
    if (!file) return notFound();
    const bucket=filesBucket();
    const metadata=await bucket.head(file.key);
    if (!metadata) return notFound();
    const range=request.headers.get("Range");
    let segment:{offset:number;length:number}|undefined;
    if (range) {
      const match = /^bytes=(\d{1,12})-(\d{0,12})$/.exec(range);
      const offset = match ? Number(match[1]) : metadata.size;
      const end = Math.min(metadata.size - 1, match?.[2] ? Number(match[2]) : metadata.size - 1);
      if (offset>end) return new Response(null,{status:416,headers:{"Content-Range":`bytes */${metadata.size}`,"Cache-Control":PRIVATE_CACHE}});
      segment={offset,length:end-offset+1};
    }
    const object=await bucket.get(file.key,segment?{range:segment}:undefined);
    if (!object) return notFound();
    const inline=file.mime.startsWith("image/")||file.mime.startsWith("audio/");
    return new Response(object.body,{status:segment?206:200,headers:{"Content-Type":file.mime,"Content-Length":String(segment?.length??object.size),"Cache-Control":PRIVATE_CACHE,
      "Accept-Ranges":"bytes",...(segment?{"Content-Range":`bytes ${segment.offset}-${segment.offset+segment.length-1}/${metadata.size}`} : {}),
      "X-Content-Type-Options":"nosniff","Content-Disposition":`${inline ? "inline" : "attachment"}; filename="${safeFileName(file.name)||'attachment'}"`}});
  }
  if (!id || !uuid.safeParse(id).success || !["history","details"].includes(area)) return notFound();
  const access=await conversationAccess(db,id,actor); if (!access) return notFound();
  if (area === "details") {
    const [projects,media,accounts,profile] = await Promise.all([
      db.prepare("select id,name from project where clientId=? order by name limit 50").bind(access.clientId).all(),
      db.prepare(`select a.messageId,a.name,a.mime,a.bytes from chat_attachment a join chat_message m on m.id=a.messageId
        where m.conversationId=? and m.deletedAt is null order by m.sequence desc limit 20`).bind(id).all(),
      actor.role==='admin'? [access.clientId] : (await participants(db,access.clientId)).filter(user=>user!==actor.id),
      db.prepare(`select u.name,u.email,u.image,printf('AX-CL-%06d',i.number) as publicId,
        coalesce(p.pinned,0) as pinned,coalesce(p.muted,0) as muted,coalesce(p.archived,0) as archived
        from user u join client_identity i on i.userId=u.id left join chat_participant p on p.userId=? and p.conversationId=?
        where u.id=?`).bind(actor.id,id,access.clientId).first(),
    ]);
    const activity=await Promise.all(accounts.map(account=>messagingPresence(env,account).catch(()=>null)));
    return json({clientId:actor.role==='admin'?access.clientId:undefined,profile,projects:projects.results,media:media.results,online:activity.some(item=>item?.online),
      lastSeen:Math.max(0,...activity.map(item=>item?.lastSeen??0))});
  }
  const before=positive(query.get("before"),Number.MAX_SAFE_INTEGER);
  const after=positive(query.get("after"),0);
  const {results}=await chatHistory(db,actor,id,before,search,after);
  const messages=results.slice(0,40);
  return json({messages:after?messages:messages.reverse(),more:results.length>40});
});

export const POST = withApiErrors("messages.write",async (request:Request,context:Context)=>{
  const auth=await requireSession(request); if (auth instanceof Response) return auth;
  const actor=auth.user;
  const {env,ctx}=getCloudflareContext();
  const db=env.DB;
  const path=(await context.params).path??[];
  if (path.length>1) return notFound();
  if (path[0]==="ticket") {
    const current=await getServerSession();
    if (!current) return notFound();
    if (!(await env.AUTH_RATE_LIMITER.limit({key:`message-ticket:${actor.id}`})).success) return json({error:"Please wait before reconnecting."},429);
    return json({ticket:await messagingTicket({id:actor.id,role:actor.role,session:current.session.id},env.BETTER_AUTH_SECRET)});
  }
  if (path[0]==="send") {
    if (!(await env.INQUIRY_ANALYTICS_RATE_LIMITER.limit({key:`message-send:${actor.id}`})).success) return json({error:"Please wait before sending more messages."},429);
    const form=await parseMultipart(request,messageFileLimit+64*1024); if (form instanceof Response) return form;
    const parsed=sendInput.safeParse({id:form.get("id"),conversation:form.get("conversation"),content:form.get("content"),replyId:form.get("replyId"),projectId:form.get("projectId")});
    if (!parsed.success) return badRequest("Check your message and try again.");
    const message=parsed.data;
    const access=await conversationAccess(db,message.conversation,actor); if (!access) return notFound();
    const existing=await db.prepare("select id from chat_message where id=? and senderId=? and conversationId=?").bind(message.id,actor.id,message.conversation).first();
    if (existing) return json({id:message.id});
    if (message.replyId && !await db.prepare("select 1 from chat_message where id=? and conversationId=? and deletedAt is null").bind(message.replyId,message.conversation).first()) return notFound();
    if (message.projectId && !await db.prepare("select 1 from project where id=? and clientId=?").bind(message.projectId,access.clientId).first()) return notFound();
    const file=form.get("file");
    if (!message.content && !(file instanceof File)) return badRequest("Write a message or attach a file.");
    const insert=db.prepare(`insert into chat_message(id,conversationId,senderId,senderRole,content,replyId,projectId) values(?,?,?,?,?,?,?) returning sequence`)
      .bind(message.id,message.conversation,actor.id,actor.role,message.content,message.replyId,message.projectId);
    let attachmentKey:string|undefined;
    let sequence:number|undefined;
    try {
      if (file instanceof File) {
        const mime=file.size>0 && file.size<=messageFileLimit ? await messageFileType(file) : null;
        if (!mime) return badRequest("Choose a supported image, document or recording up to 12 MB.");
        attachmentKey=`messages/${message.conversation}/${crypto.randomUUID()}`;
        await filesBucket().put(attachmentKey,await file.arrayBuffer(),{httpMetadata:{contentType:mime}});
        const [saved]=await db.batch<{sequence:number}>([insert,db.prepare("insert into chat_attachment(messageId,key,name,mime,bytes) values(?,?,?,?,?)")
          .bind(message.id,attachmentKey,safeFileName(file.name)||"attachment",mime,file.size)]);
        sequence=saved.results[0]?.sequence;
      } else sequence=(await insert.first<{sequence:number}>())?.sequence;
    } catch (error) {
      if (attachmentKey) await filesBucket().delete(attachmentKey).catch(()=>undefined);
      if (await db.prepare("select 1 from chat_message where id=? and senderId=? and conversationId=?").bind(message.id,actor.id,message.conversation).first()) return json({id:message.id});
      throw error;
    }
    ctx.waitUntil(publishMessageChange(env,access.clientId,{type:"changed",conversation:message.conversation,sequence,role:actor.role}).catch(()=>undefined));
    ctx.waitUntil(enqueueChatNotifications(env).then(() => connectDispatch(env)).catch(() => console.error("message_notification_dispatch_failed")));
    return mutationJson(actor,"message.send",{id:message.id},201);
  }
  if (path.length) return notFound();
  const input=await parseBody(request,operations);if(input instanceof Response)return input;
  if (!(await env.INQUIRY_ANALYTICS_RATE_LIMITER.limit({key:`message-${input.action}:${actor.id}`})).success) return json({error:"Please try again shortly."},429);
  if(input.action==="open") {
    if(actor.role!=="admin")return forbidden();
    const result=await openConversation(db,input.client);
    return result?mutationJson(actor,"message.open",result):notFound();
  }
  const access=await conversationAccess(db,input.conversation,actor);if(!access)return notFound();
  let changed = true;
  let changedSequence:number|undefined;
  if (input.action==="receipt") {
    const last=await db.prepare("select sequence from chat_message where conversationId=? and sequence<=? order by sequence desc limit 1").bind(input.conversation,input.through).first<{sequence:number}>();
    if (!last) return json({saved:true});
    const result=await db.prepare(`insert into chat_participant(conversationId,userId,delivered,read) values(?,?,?,?)
      on conflict(conversationId,userId) do update set delivered=max(delivered,excluded.delivered),read=max(read,excluded.read)
      where delivered<excluded.delivered or read<excluded.read`).bind(input.conversation,actor.id,last.sequence,input.read?last.sequence:0).run();
    changed=Boolean(result.meta.changes);
    if (input.read) await db.prepare(`update connect_notification set readAt=coalesce(readAt,unixepoch()) where userId=? and entity='conversation' and entityId=?
      and key in (select 'chat:'||id from chat_message where conversationId=? and sequence<=?)`).bind(actor.id,input.conversation,input.conversation,last.sequence).run();
  } else if (input.action==="preference") {
    const column = {pinned:"pinned",muted:"muted",archived:"archived"}[input.key];
    await db.prepare(`insert into chat_participant(conversationId,userId,${column}) values(?,?,?) on conflict(conversationId,userId) do update set ${column}=excluded.${column}`)
      .bind(input.conversation,actor.id,Number(input.enabled)).run();
  } else if (input.action==="react") {
    const message=await db.prepare("select sequence from chat_message where id=? and conversationId=? and deletedAt is null").bind(input.id,input.conversation).first<{sequence:number}>();
    if(!message)return notFound();
    changedSequence=message.sequence;
    if(input.emoji) await db.prepare("insert into chat_reaction(messageId,userId,emoji) values(?,?,?) on conflict(messageId,userId) do update set emoji=excluded.emoji")
      .bind(input.id,actor.id,input.emoji).run();
    else await db.prepare("delete from chat_reaction where messageId=? and userId=?").bind(input.id,actor.id).run();
  } else {
    const result=input.action==="edit" ? await db.prepare("update chat_message set content=?,editedAt=unixepoch() where id=? and conversationId=? and senderId=? and deletedAt is null returning sequence")
      .bind(input.content,input.id,input.conversation,actor.id).first<{sequence:number}>() : await db.prepare("update chat_message set content='',deletedAt=unixepoch() where id=? and conversationId=? and senderId=? and deletedAt is null returning sequence")
      .bind(input.id,input.conversation,actor.id).first<{sequence:number}>();
    if(!result)return notFound();
    changedSequence=result.sequence;
  }
  if(changed)ctx.waitUntil(publishMessageChange(env,access.clientId,{type:"changed",conversation:input.conversation,sequence:changedSequence}).catch(()=>undefined));
  return input.action==="receipt" ? json({saved:true}) : mutationJson(actor,`message.${input.action}`,{saved:true});
});
