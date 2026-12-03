import assert from "node:assert/strict";
import { createECDH } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { connectDispatch, createConnectReminders } from "../lib/connect-worker";
import { sendPush } from "../lib/connect-push";
import { enqueueChatNotifications } from "../lib/messaging-notices";

function createDatabase() {
  const sqlite=new DatabaseSync(":memory:");
  for(const name of readdirSync("drizzle").filter(item=>item.endsWith(".sql")).sort())sqlite.exec(readFileSync(`drizzle/${name}`,"utf8"));
  const statement=(sql, params=[])=>({
    bind:(...values)=>statement(sql,values),
    first:async()=>sqlite.prepare(sql).get(...params)??null,
    all:async()=>({results:sqlite.prepare(sql).all(...params)}),
    run:async()=>({meta:sqlite.prepare(sql).run(...params)}),
    batchResult:()=>({results:sqlite.prepare(sql).all(...params)}),
  });
  const calls = { reads: 0, batches: 0 };
  const db={prepare:(sql) => {
    const query = statement(sql);
    return { ...query, all: async () => { calls.reads++; return query.all(); } };
  },batch:async (items)=>{
    calls.batches++;
    sqlite.exec("begin");
    try {
      const results=items.map(item=>item.batchResult());
      sqlite.exec("commit");return results;
    } catch (error) { sqlite.exec("rollback");throw error; }
  }};
  return { sqlite, db, calls };
}

test("outbox sends encrypted provider requests independently of read state and session expiry", async () => {
  const { sqlite, db } = createDatabase();
  sqlite.exec(`insert into user(id,name,email,role) values('client','Client','client@example.invalid','client'),('admin','Admin','admin@example.invalid','admin');
    insert into session(id,token,userId,expiresAt,updatedAt) values ('old','old','client',1,1),('active','active','client',unixepoch()+100,1),('staff','staff','admin',unixepoch()+100,1);
    insert into connect_preference(userId,config) values('client','{"enabled":true}'),('admin','{"enabled":true}');
    insert into message_conversation(id,clientId) values('thread','client');
    insert into chat_message(id,conversationId,senderId,senderRole,content) values('message','thread','admin','admin','Confidential test text');
    insert into connect_notification(userId,event,category,title,body,entity,entityId,key,readAt) values
    ('client','message_received','messages','New message','Private sender','conversation','thread','chat:message',unixepoch()),
    ('admin','contact_received','requests','New contact','Private lead details','request','request','contact:request',null);`);
  const deviceKeys=createECDH("prime256v1");deviceKeys.generateKeys();
  const device=sqlite.prepare(`insert into connect_device(id,userId,sessionId,endpoint,p256dh,authSecret,label,browser,platform) values(?,?,?,?,?,?,'Device','Browser','OS')`);
  for(const [id,user,session] of [["phone","client","old"],["desktop","client","active"],["staff-phone","admin","staff"],["limited","admin","staff"],["invalid-key","admin","staff"]]){
    device.run(id,user,session,`https://fcm.googleapis.com/fcm/send/${id}`,id==="invalid-key"?"invalid":deviceKeys.getPublicKey().toString("base64url"),Buffer.alloc(16,5).toString("base64url"));
  }
  const keys=createECDH("prime256v1");keys.generateKeys();
  const env={DB:db,NEXT_PUBLIC_VAPID_PUBLIC_KEY:keys.getPublicKey().toString("base64url"),VAPID_PRIVATE_KEY:keys.getPrivateKey().toString("base64url"),
    VAPID_SUBJECT:"mailto:test@example.invalid",MESSAGING_LIVE:{idFromName:(name)=>name,get:()=>({fetch:async()=>new Response(null,{status:204})})}};
  const calls=[];
  const transport=(endpoint,key,secret,envelope,config)=>sendPush(endpoint,key,secret,envelope,config,async (target,init)=>{
    calls.push(String(target));
    assert.equal(new Headers(init?.headers).get("Content-Encoding"),"aes128gcm");
    assert.match(new Headers(init?.headers).get("Authorization")??"",/^vapid t=/);
    assert.equal(envelope.preview,false);
    assert.equal(envelope.silent,false);
    assert.equal("body" in envelope,false);
    assert.equal("title" in envelope,false);
    assert.ok(!Buffer.from(init?.body).includes("Confidential test text"));
    if (String(target).endsWith("/limited")) return new Response(null,{status:429,headers:{"retry-after":"600"}});
    return new Response(null,{status:String(target).endsWith("/desktop")?410:201});
  });
  await connectDispatch(env,transport);
  await connectDispatch(env,transport);
  assert.deepEqual(calls.map(item=>item.split("/").at(-1)).sort(),["desktop","limited","phone","staff-phone"]);
  assert.equal(sqlite.prepare("select active from connect_device where id='desktop'").get()?.active,0);
  assert.equal(sqlite.prepare("select active from connect_device where id='invalid-key'").get()?.active,1);
  assert.equal(sqlite.prepare("select count(*) as total from connect_delivery where status='sent'").get()?.total,2);
  assert.ok(sqlite.prepare("select nextAt-unixepoch() as delay from connect_delivery where deviceId='limited'").get().delay >= 599);
  assert.equal(sqlite.prepare("select lastCode from connect_delivery where deviceId='invalid-key'").get().lastCode,null);
  sqlite.close();
});

test("scheduled chat notifications batch 25 messages and preserve recipient isolation", async () => {
  const { sqlite, db, calls } = createDatabase();
  sqlite.exec(`insert into user(id,name,email,role) values
    ('client','Client','client@example.invalid','client'),
    ('other','Other client','other@example.invalid','client'),
    ('admin','Admin','admin@example.invalid','admin'),
    ('muted','Muted admin','muted@example.invalid','admin');
    insert into message_conversation(id,clientId) values('thread','client');
    insert into chat_participant(conversationId,userId,muted) values('thread','muted',1);`);
  const addMessage = sqlite.prepare(`insert into chat_message(id,conversationId,senderId,senderRole,content,deletedAt)
    values(?,'thread',?,?,'Private body',?)`);
  for (let i = 0; i < 27; i++) {
    const role = i % 2 ? "admin" : "client";
    addMessage.run(String(i), role, role, i === 2 ? 1 : null);
  }
  await enqueueChatNotifications({ DB: db });
  assert.deepEqual(calls, { reads: 1, batches: 1 });
  assert.equal(sqlite.prepare("select count(*) as total from chat_message where notifiedAt is null").get().total, 2);
  await enqueueChatNotifications({ DB: db });
  await enqueueChatNotifications({ DB: db });
  assert.deepEqual(calls, { reads: 3, batches: 2 });
  const rows = sqlite.prepare("select userId,key,body from connect_notification order by key").all();
  assert.equal(rows.length, 26);
  for (const row of rows) {
    const i = Number(row.key.slice(5));
    assert.notEqual(i, 2);
    assert.equal(row.userId, i % 2 ? "client" : "admin");
    assert.ok(!row.body.includes("Private body"));
  }
  sqlite.close();
});

test("scheduled reminders bound the batch and advance past existing notifications", async () => {
  const { sqlite, db } = createDatabase();
  sqlite.exec("insert into user(id,name,email,role) values('client','Client','client@example.invalid','client')");
  const insert = sqlite.prepare(`insert into meeting(id,clientId,title,attendeeName,attendeeEmail,status,scheduledAt)
    values(?,'client','Meeting','Client','client@example.invalid','scheduled',unixepoch()+?)`);
  for (let i = 0; i < 52; i++) insert.run(String(i), 120 + i);
  await createConnectReminders(db);
  const reminders = sqlite.prepare("select count(*) as total from connect_notification where event='meeting_reminder'");
  assert.equal(reminders.get().total, 50);
  await createConnectReminders(db);
  await createConnectReminders(db);
  assert.equal(reminders.get().total, 52);
  sqlite.close();
});
