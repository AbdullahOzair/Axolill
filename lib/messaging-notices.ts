import { participants } from "./messaging-live";

export async function enqueueChatNotifications(env: CloudflareEnv) {
  const {results} = await env.DB.prepare(`select m.sequence,m.id,m.senderId,m.senderRole,m.conversationId,c.clientId
    from chat_message m join message_conversation c on c.id=m.conversationId
    where m.notifiedAt is null order by m.sequence limit 25`).all<{
      sequence:number;id:string;senderId:string|null;senderRole:string;conversationId:string;clientId:string;
    }>();
  for (const message of results) {
    const recipients = (await participants(env.DB,message.clientId)).filter(id=>id!==message.senderId &&
      (message.senderRole==="client" ? id!==message.clientId : id===message.clientId));
    const writes = recipients.map(id=>env.DB.prepare(`insert or ignore into connect_notification
      (userId,event,category,title,body,entity,entityId,key)
      select ?,'message_received','messages','New message',coalesce(u.name,'Axonill Support')||' sent you a message.','conversation',m.conversationId,?
      from chat_message m left join user u on u.id=m.senderId left join chat_participant p on p.conversationId=m.conversationId and p.userId=?
      where m.id=? and m.deletedAt is null and coalesce(p.muted,0)=0`)
      .bind(id,`chat:${message.id}`,id,message.id));
    await env.DB.batch([...writes,env.DB.prepare("update chat_message set notifiedAt=unixepoch() where id=?").bind(message.id)]);
  }
}
