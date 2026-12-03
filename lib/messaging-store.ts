import type { SessionUser } from "@/lib/api";

export const conversationAccess = (db: D1Database, id: string, user: SessionUser) => db.prepare(`select c.clientId from message_conversation c
  join user u on u.id=c.clientId and u.role='client' where c.id=? and (c.clientId=? or ?='admin')`).bind(id,user.id,user.role).first<{clientId:string}>();

export async function openConversation(db: D1Database, clientId: string) {
  await db.prepare(`insert or ignore into message_conversation(id,clientId) select ?,id from user where id=? and role='client'`)
    .bind(crypto.randomUUID(),clientId).run();
  return db.prepare(`select c.id from message_conversation c join user u on u.id=c.clientId and u.role='client' where c.clientId=?`).bind(clientId).first<{id:string}>();
}

export async function chatUnread(db: D1Database, actor: SessionUser) {
  const row = await db.prepare(`select count(*) as total from chat_message m join message_conversation c on c.id=m.conversationId
    join user u on u.id=c.clientId and u.role='client' left join chat_participant p on p.userId=? and p.conversationId=c.id
    where (c.clientId=? or ?='admin') and m.senderRole<>? and m.deletedAt is null and m.sequence>coalesce(p.read,0) and coalesce(p.archived,0)=0`)
    .bind(actor.id,actor.id,actor.role,actor.role).first<{total:number}>();
  return row?.total??0;
}

export function chatConversations(db: D1Database, actor: SessionUser, query: string, filter: string, offset: number) {
  return db.prepare(`select c.id,c.clientId,u.name,u.email,u.image,printf('AX-CL-%06d',i.number) as publicId,
      case when m.content='' then 'Attachment' else m.content end as preview,m.createdAt as updatedAt,
      coalesce(p.pinned,0) as pinned,coalesce(p.muted,0) as muted,coalesce(p.archived,0) as archived,
      (select count(*) from chat_message x where x.conversationId=c.id and x.senderRole<>? and x.deletedAt is null and x.sequence>coalesce(p.read,0)) as unread
    from message_conversation c join user u on u.id=c.clientId and u.role='client' join client_identity i on i.userId=u.id
    left join chat_participant p on p.conversationId=c.id and p.userId=?
    left join chat_message m on m.sequence=(select x.sequence from chat_message x where x.conversationId=c.id and x.deletedAt is null order by x.sequence desc limit 1)
    where (c.clientId=? or ?='admin') and (?='' or instr(lower(u.name),?)>0 or instr(lower(u.email),?)>0 or instr(lower(printf('AX-CL-%06d',i.number)),?)>0)
    and (?='client' or coalesce(p.archived,0)=?) and (?<>'pinned' or coalesce(p.pinned,0)=1)
    and (?<>'unread' or exists(select 1 from chat_message x where x.conversationId=c.id and x.senderRole<>? and x.deletedAt is null and x.sequence>coalesce(p.read,0)))
    order by pinned desc,m.sequence desc,c.id limit 41 offset ?`)
    .bind(actor.role,actor.id,actor.id,actor.role,query,query,query,query,actor.role,Number(filter==='archived'),filter,filter,actor.role,offset).all<{clientId:string;id:string}>();
}

export function chatHistory(db: D1Database, actor: SessionUser, conversation: string, before: number, search: string, after: number) {
  return db.prepare(`select m.sequence,m.id,m.senderId,m.senderRole,u.name as sender,m.content,m.createdAt,m.editedAt,m.deletedAt,m.projectId,
    case when r.deletedAt is null then r.content else null end as quote,r.id as replyId,
    a.name,a.mime,a.bytes,
    coalesce((select json_group_array(json_object('emoji',x.emoji,'mine',x.userId=?)) from chat_reaction x where x.messageId=m.id),'[]') as reactions,
    case when exists(select 1 from chat_participant p join user member on member.id=p.userId
      where p.conversationId=m.conversationId and member.role<>m.senderRole and p.read>=m.sequence) then 'read'
      when exists(select 1 from chat_participant p join user member on member.id=p.userId
      where p.conversationId=m.conversationId and member.role<>m.senderRole and p.delivered>=m.sequence) then 'delivered' else 'sent' end as receipt
    from chat_message m left join user u on u.id=m.senderId left join chat_message r on r.id=m.replyId
    left join chat_attachment a on a.messageId=m.id and m.deletedAt is null
    where m.conversationId=? and m.sequence<? and m.sequence>? and (?='' or m.deletedAt is null and instr(lower(m.content),?)>0)
    order by case when ?>0 then m.sequence end asc,m.sequence desc limit 41`)
    .bind(actor.id,conversation,before,after,search,search,after).all();
}
