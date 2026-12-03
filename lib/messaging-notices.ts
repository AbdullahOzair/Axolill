export async function enqueueChatNotifications(env: CloudflareEnv) {
  const db = env.DB;
  const { results } = await db.prepare(`select id from chat_message
    where notifiedAt is null order by sequence limit 25`).all<{ id: string }>();
  if (!results.length) return;

  const ids = results.map(({ id }) => id);
  const placeholders = ids.map(() => "?").join(", ");
  await db.batch([
    db.prepare(`insert or ignore into connect_notification
      (userId,event,category,title,body,entity,entityId,key)
      select recipient.id,'message_received','messages','New message',
        coalesce(sender.name,'Axonill Support')||' sent you a message.',
        'conversation',m.conversationId,'chat:'||m.id
      from chat_message m
      join message_conversation c on c.id=m.conversationId
      join user recipient on (
        (m.senderRole='client' and recipient.role='admin' and recipient.id<>c.clientId) or
        (m.senderRole='admin' and recipient.role='client' and recipient.id=c.clientId)
      )
      left join user sender on sender.id=m.senderId
      left join chat_participant p on p.conversationId=m.conversationId and p.userId=recipient.id
      where m.id in (${placeholders}) and m.notifiedAt is null and m.deletedAt is null
        and recipient.id is not m.senderId and coalesce(p.muted,0)=0`).bind(...ids),
    db.prepare(`update chat_message set notifiedAt=unixepoch()
      where id in (${placeholders}) and notifiedAt is null`).bind(...ids),
  ]);
}
