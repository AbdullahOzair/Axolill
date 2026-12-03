import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";

const root=fileURLToPath(new URL("../",import.meta.url));
const fixture=path.resolve(process.env.AXONILL_TEST_FIXTURE??"");
const origin=new URL(process.env.AXONILL_TEST_URL??"http://localhost:8791");
assert.ok(["localhost","127.0.0.1"].includes(origin.hostname));
assert.equal(path.dirname(fixture),path.join(root,".wrangler"));
const config=JSON.parse(readFileSync(path.join(fixture,"wrangler.json"),"utf8"));
assert.ok(config.workers_dev===false&&!config.routes&&!config.account_id);
const cookie=(response)=>response.headers.getSetCookie().map(item=>item.split(";")[0]).join("; ");
async function request(route,{session,body,method=body?"POST":"GET",status=200,headers={}}={}) {
  const response=await fetch(new URL(route,origin),{method,body:body instanceof FormData?body:body?JSON.stringify(body):undefined,
    headers:{...headers,...(session?{cookie:session}:{}),...(method!=="GET"?{origin:origin.origin}:{}),...(body&&!(body instanceof FormData)?{"content-type":"application/json"}:{})},
    redirect:"manual",signal:AbortSignal.timeout(30_000)});
  const data=response.headers.get("content-type")?.includes("json")?await response.json():null;
  assert.equal(response.status,status,`${method} ${route}: ${data?.error??""}`);
  return {data,response};
}
const signUp=async(name)=>{
  const identity={name,email:`messaging-${randomUUID()}@example.com`,password:randomUUID()};
  const {data,response}=await request("/api/auth/sign-up/email",{body:identity});
  return {id:data.user.id,session:cookie(response),identity};
};
const adminIdentity=JSON.parse(readFileSync(path.join(fixture,"quotation-test-admin.json"),"utf8"));
const admin=cookie((await request("/api/auth/sign-in/email",{body:adminIdentity})).response);
const first=await signUp("Messaging Client");
const second=await signUp("Other Messaging Client");
const api="/api/messages";
const operation=(session,body,status=200)=>request(api,{session,body,status});
await request(api,{status:401});
const firstList=await request(api,{session:first.session});
const conversation=firstList.data.conversations[0].id;
const other=(await request(api,{session:second.session})).data.conversations[0].id;
assert.notEqual(conversation,other);
assert.match(firstList.data.conversations[0].publicId,/^AX-CL-\d{6,}$/);
assert.equal((await request(`${api}/directory?q=${firstList.data.conversations[0].publicId}`,{session:admin})).data.clients[0].id,first.id);
await request(`${api}/directory`,{session:second.session,status:403});
await request(`${api}/history/${conversation}`,{session:second.session,status:404});
assert.equal((await operation(admin,{action:"open",client:first.id})).data.id,conversation);

const sockets=[];
const socketUrl=origin.href.replace(/^http/,"ws")+"api/messages/socket";
async function connect(session) {
  const {data}=await request(`${api}/ticket`,{session,method:"POST"});
  const ws=new WebSocket(socketUrl,["axonill",data.ticket],{origin:origin.origin});
  const signals=[];
  ws.on("message",value=>signals.push(JSON.parse(value.toString())));
  await new Promise((resolve,reject)=>{ws.once("open",resolve);ws.once("error",reject);});
  sockets.push(ws);
  return {ws,signals};
}
function rejectedUpgrade(protocols, source, status) {
  return new Promise((resolve,reject)=>{
    const socket=new WebSocket(socketUrl,protocols,{origin:source,handshakeTimeout:5000});
    socket.once("unexpected-response",(_request,response)=>{
      response.resume();
      if(response.statusCode===status)resolve();
      else reject(new Error(`Expected upgrade refusal ${status}, received ${response.statusCode}`));
    });
    socket.once("open",()=>{socket.close();reject(new Error("Unexpected WebSocket upgrade"));});
    socket.once("error",reject);
  });
}
async function waitSignal(signals,matcher) {
  for(let i=0;i<60;i++){
    const value=signals.find(matcher);
    if(value)return value;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw new Error("WebSocket signal was not delivered");
}
async function send(session,thread,{id=randomUUID(),content="A private message",replyId,file,status=201}={}) {
  const body=new FormData();body.set("id",id);body.set("conversation",thread);body.set("content",content);
  if(replyId)body.set("replyId",replyId);
  if(file)body.set("file",file);
  await request(`${api}/send`,{session,body,status});return id;
}
try {
  const adminSocket=await connect(admin);
  await request(`${api}/ticket`,{method:"POST",status:401});
  await rejectedUpgrade(["axonill"],origin.origin,401);
  const {data:valid}=await request(`${api}/ticket`,{session:first.session,method:"POST"});
  await rejectedUpgrade(["axonill",valid.ticket],"https://example.invalid",403);
  const clientSocket=await connect(first.session);
  await waitSignal(adminSocket.signals,item=>item.type==="presence"&&item.conversation===conversation);
  assert.equal((await request(`${api}/details/${conversation}`,{session:admin})).data.online,true);
  const extraSession=cookie((await request("/api/auth/sign-in/email",{body:first.identity})).response);
  const clientTab=await connect(extraSession);
  const otherSocket=await connect(second.session);
  const firstId=await send(admin,conversation,{content:"Private admin reply"});
  const change=await waitSignal(clientSocket.signals,item=>item.type==="changed"&&item.conversation===conversation&&item.sequence);
  await waitSignal(clientTab.signals,item=>item.sequence===change.sequence);
  assert.equal(otherSocket.signals.some(item=>item.conversation===conversation),false);
  await send(admin,conversation,{id:firstId,status:200});
  await send(second.session,conversation,{status:404});
  await operation(first.session,{action:"receipt",conversation,through:change.sequence,read:false});
  const history=async(session)=> (await request(`${api}/history/${conversation}`,{session})).data.messages;
  assert.equal((await history(admin)).find(item=>item.id===firstId).receipt,"delivered");
  assert.equal((await request(`${api}/unread`,{session:first.session})).data.unread,1);
  await operation(first.session,{action:"receipt",conversation,through:change.sequence,read:true});
  assert.equal((await history(admin)).find(item=>item.id===firstId).receipt,"read");
  assert.equal((await request(`${api}/unread`,{session:first.session})).data.unread,0);
  clientSocket.ws.send(JSON.stringify({type:"typing",conversation}));
  await waitSignal(adminSocket.signals,item=>item.type==="typing"&&item.conversation===conversation);
  const reply=await send(first.session,conversation,{content:"Reply with a file",replyId:firstId,file:new File(["%PDF-1.4\nAxonill fixture"],"brief.pdf",{type:"application/pdf"})});
  assert.equal((await history(admin)).find(item=>item.id===reply).quote,"Private admin reply");
  await request(`${api}/attachment/${reply}`,{session:second.session,status:404});
  const download=await request(`${api}/attachment/${reply}`,{session:admin,headers:{Range:"bytes=0-5"},status:206});
  assert.equal(await download.response.text(),"%PDF-1");
  await operation(first.session,{action:"edit",conversation,id:firstId,content:"Forbidden"},404);
  await operation(admin,{action:"edit",conversation,id:firstId,content:"Updated copy"});
  await operation(first.session,{action:"react",conversation,id:firstId,emoji:"👍"});
  assert.equal((await history(first.session)).find(item=>item.id===firstId).content,"Updated copy");
  assert.equal((await history(first.session)).find(item=>item.id===firstId).reactions.includes("👍"),true);
  await operation(first.session,{action:"delete",conversation,id:reply});
  await request(`${api}/attachment/${reply}`,{session:admin,status:404});
  const missedFrom=(await history(admin)).at(-1).sequence;
  const closed=new Promise(resolve=>clientTab.ws.once("close",resolve));
  await request("/api/auth/sign-out",{session:extraSession,method:"POST"});
  clientTab.ws.send(JSON.stringify({type:"ping"}));
  assert.equal(await Promise.race([closed,new Promise(resolve=>setTimeout(resolve,6000,0))]),1008);
  const signalsBeforeClose=adminSocket.signals.length;
  clientSocket.ws.close();
  for(let i=0;i<60&&!adminSocket.signals.slice(signalsBeforeClose).some(item=>item.type==="presence"&&item.conversation===conversation);i++)
    await new Promise(resolve=>setTimeout(resolve,100));
  assert.ok(adminSocket.signals.slice(signalsBeforeClose).some(item=>item.type==="presence"&&item.conversation===conversation));
  const offline=(await request(`${api}/details/${conversation}`,{session:admin})).data;
  assert.equal(offline.online,false);
  assert.ok(offline.lastSeen>0);
  const recovered=await send(admin,conversation,{content:"Sync after reconnect"});
  const renewed=await connect(first.session);
  assert.ok((await request(`${api}/history/${conversation}?after=${missedFrom}`,{session:first.session})).data.messages.some(item=>item.id===recovered));
  renewed.ws.close();
  await operation(admin,{action:"preference",conversation,key:"pinned",enabled:true});
  assert.ok((await request(`${api}?filter=pinned`,{session:admin})).data.conversations.some(item=>item.id===conversation));
  if(process.env.AXONILL_CHAT_CRON==="1") {
    otherSocket.ws.send(JSON.stringify({type:"view",conversation:other}));
    await new Promise(resolve=>setTimeout(resolve,300));
    await send(admin,other,{content:"This conversation is already open"});
    await new Promise(resolve=>setTimeout(resolve,8500));
    const time=Math.floor(Date.now()/60000)*60000;
    for(let i=0;i<2;i++)await request("/cdn-cgi/local/explorer/api/local/scheduled?worker=axonill-security-test",{
      body:{cron:"* * * * *",scheduled_time:time},
    });
    const feed=(await request("/api/connect?category=messages",{session:first.session})).data.notifications;
    const notices=feed.filter(item=>item.entityId===conversation);
    assert.equal(notices.length,2);
    assert.equal((await request("/api/connect?category=messages",{session:second.session})).data.notifications.some(item=>item.entityId===other),true);
    assert.equal((await request(`/connect/open/${notices[0].id}`,{session:first.session,status:307})).response.headers.get("location"),
      `/portal/messages?conversation=${conversation}`);
  }
  const portal=await request(`/portal/messages?conversation=${conversation}`,{session:first.session});
  assert.match(portal.response.headers.get("permissions-policy"),/microphone=\(self\)/);
  if(process.env.AXONILL_CHAT_BROWSER==="1")writeFileSync(path.join(fixture,"messaging-browser.json"),JSON.stringify({conversation,client:first.session,admin}),{mode:0o600});
  console.log("Upgrade authentication, origin and revoked sessions, presence, isolated delivery, typing, receipts, attachments, edit/delete and reconnect recovery passed.");
} finally { for(const socket of sockets) socket.close(); }
