import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync,readFileSync,writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url));
const fixture=path.resolve(process.env.AXONILL_TEST_FIXTURE??"");
const origin=new URL(process.env.AXONILL_TEST_URL??"http://localhost:8791");
assert.ok(["localhost","127.0.0.1"].includes(origin.hostname));
assert.equal(path.dirname(fixture),path.join(root,".wrangler"));
assert.ok(path.basename(fixture).startsWith("security-check-"));
const config=JSON.parse(readFileSync(path.join(fixture,"wrangler.json"),"utf8"));
assert.ok(config.workers_dev===false&&!config.routes&&!config.account_id);
const api="/api/connect";
const cookies=(response)=>response.headers.getSetCookie().map((item)=>item.split(";")[0]);
async function request(route,{method="GET",body,session,expected=200,foreign=false}={}) {
  const headers=new Headers();
  if(method!=="GET")headers.set("origin",foreign?"https://example.invalid":origin.origin);
  if(session)headers.set("cookie",session.join("; "));
  if(body!==undefined&&!(body instanceof FormData))headers.set("content-type","application/json");
  const response=await fetch(new URL(route,origin),{method,headers,redirect:"manual",signal:AbortSignal.timeout(30000),
    body:body===undefined||body instanceof FormData?body:JSON.stringify(body)});
  const data=response.headers.get("content-type")?.includes("json")?await response.json():null;
  assert.ok([expected].flat().includes(response.status),method+" "+route+" returned "+response.status+": "+(data?.error??""));
  return {response,data};
}
const lastBrowser=path.join(fixture,"connect-browser.json");
if(existsSync(lastBrowser)){
  const previous=JSON.parse(readFileSync(lastBrowser,"utf8"));
  if(previous.deviceId)await request(api,{session:previous.cookies,method:"POST",body:{action:"remove",id:previous.deviceId},expected:[200,401]});
}
async function signUp(name) {
  const identity={name,email:"connect-"+randomUUID()+"@example.com",password:randomBytes(22).toString("hex")};
  const {response,data}=await request("/api/auth/sign-up/email",{method:"POST",body:identity});
  return {identity,id:data.user.id,session:cookies(response)};
}
const adminIdentity=JSON.parse(readFileSync(path.join(fixture,"quotation-test-admin.json"),"utf8"));
const admin=cookies((await request("/api/auth/sign-in/email",{method:"POST",body:adminIdentity})).response);
const first=await signUp("Connect client");
const second=await signUp("Other client");
const client=(route,options={})=>request(route,{session:first.session,...options});
const staff=(route,options={})=>request(route,{session:admin,...options});
const post=(body,expected=200)=>client(api,{method:"POST",body,expected});
const feed=async (sender=client)=>(await sender(api)).data.notifications;
const anonymous=await request("/workspace",{expected:307});
assert.match(anonymous.response.headers.get("location"),/login\?next=%2Fworkspace/);
assert.equal((await staff("/workspace",{expected:307})).response.headers.get("location"),"/admin");
assert.equal((await client("/workspace",{expected:307})).response.headers.get("location"),"/portal");
await request("/");
await staff("/admin");
assert.equal((await request("/manifest.webmanifest")).data.start_url,"/workspace");
assert.match(await (await request("/login")).response.text(),/apple-touch-icon[^>]+icons\/apple-touch-icon\.png/);
const sw=(await request("/connect-sw.js")).response;
assert.match(sw.headers.get("content-type"),/javascript/);
assert.match(sw.headers.get("cache-control"),/no-cache|no-store|max-age=0/);
await request(api,{expected:401});
await request("/api/portal/intake",{expected:401});
await client(api,{method:"POST",body:{action:"read-all"},expected:403,foreign:true});

const publicId=randomUUID();
await request("/api/inquiries",{method:"POST",expected:201,body:{type:"IDEA",requestId:publicId,category:"A website or application",
  name:"Connect fixture inquiry",email:"inquiry-"+publicId+"@example.com",company:"Fixture",phone:"+923001234567",
  country:"PK",budget:38000,currency:"PKR",description:"New website",objectives:"Better reach",timeline:"A month"}});
assert.ok((await feed(staff)).some((item)=>item.entityId===publicId&&item.event==="inquiry_received"));
const intake=new FormData();
for(const [key,value] of Object.entries({projectName:"Connect brief",projectType:"Web Development",description:"A new studio website",
  features:"[]",budgetRange:"Under $5k",timeline:"Flexible",wantsCall:"false"}))intake.set(key,value);
intake.set("files",new Blob(["%PDF-1.4\nReference"],{type:"application/pdf"}),"brief.pdf");
const lead=(await client("/api/portal/intake",{method:"POST",body:intake,expected:201})).data.leadId;
const brief=(await client("/api/portal/intake")).data.requests.find((entry)=>entry.id===lead);
assert.deepEqual([brief.title,brief.timeline,brief.stage,brief.attachments[0].name],["Connect brief","Flexible","new","brief.pdf"]);
assert.deepEqual((await request("/api/portal/intake",{session:second.session})).data.requests,[]);
assert.ok((await feed(staff)).some((item)=>item.entityId===lead&&item.event==="request_file"));
assert.ok((await feed()).some((item)=>item.entityId===lead&&item.event==="request_received"));

const due=new Date(Date.now()+2*86400000).toISOString().slice(0,10);
const project=(await staff("/api/projects",{method:"POST",expected:201,body:{clientId:first.id,name:"Connect project",service:"Website build",startDate:"2026-12-02",targetDate:"2027-03-25"}})).data.project;
const projectNotice=(await feed()).find((item)=>item.event==="project_created"&&item.entityId===project.id);
assert.ok(projectNotice);
await request("/connect/open/"+projectNotice.id,{session:second.session,expected:307}).then(({response})=>assert.match(response.headers.get("location"),/alerts\?unavailable=1$/));
const next=(await client("/connect/open/"+projectNotice.id,{expected:307})).response.headers.get("location");
assert.equal(next,"/portal?project="+project.id);
assert.match((await client("/portal/requests/new",{expected:307})).response.headers.get("location"),/\/portal\?new=1#intake-form$/);
assert.match((await client(next)).response.headers.get("cache-control"),/private.*no-store|no-store.*private/);
assert.match(await (await client("/portal/requests?request="+lead)).response.text(),/Connect brief/);
await staff("/api/projects/"+project.id,{method:"PATCH",body:{progress:30,stage:"design"}});
const milestone=(await staff("/api/projects/"+project.id+"/milestones",{method:"POST",expected:201,body:{title:"Design review",status:"awaiting_approval",dueDate:due}})).data.milestone;
const review=(await feed()).find((item)=>item.entityId===milestone.id&&item.event==="milestone_added_ready");
assert.ok(review);
const invoice=(await staff("/api/invoices",{method:"POST",expected:201,body:{projectId:project.id,number:"CONNECT-"+randomUUID(),amount:500,currency:"PKR",dueDate:due,status:"sent"}})).data.invoice;
assert.ok((await feed()).some((item)=>item.entityId===invoice.id&&item.event==="invoice_created"));
await client("/api/projects/"+project.id+"/milestones/"+milestone.id,{method:"PATCH",body:{status:"approved"}});
assert.ok((await feed(staff)).some((item)=>item.entityId===milestone.id&&item.event==="milestone_reviewed"));

const quotes="/api/admin/quotations";
const options=(await staff(quotes+"/options?source="+lead)).data;
const created=(await staff(quotes,{method:"POST",expected:201,body:{
  ...options.input, title:"Connect quotation", clientId:first.id, createClient:false,
  lines:[{...options.input.lines[0],name:"Website",unitPrice:150000}], discount:0,
}})).data.quote;
const act=async(action,fields={})=>(await staff(quotes+"/"+created.id,{method:"POST",body:{action,...fields}})).data;
const pending=(await act("submit",{version:created.version})).quote;
const approved=(await act("approve",{version:pending.version})).quote;
const share=await act("share",{version:approved.version,days:2});
await act("sent",{version:approved.version,note:"Confirmed delivery in isolated fixture"});
assert.ok((await feed()).some((item)=>item.entityId===created.id&&item.event==="quote_sent"));
const quoteRoute="/api/connect-quotation/"+created.id;
await request(quoteRoute,{session:second.session,expected:404});
await client(quoteRoute,{method:"POST",body:{action:"accept",code:"0".repeat(32)},expected:403});
await client(quoteRoute,{method:"POST",body:{action:"accept",code:share.code}});
assert.ok((await feed(staff)).some((item)=>item.entityId===created.id&&item.event==="quote_response"));
const accepted=(await staff(quotes+"/"+created.id)).data.quote;
const issued=await act("invoice",{version:accepted.version,projectId:project.id,due});
await staff("/api/invoices/"+issued.invoiceId,{method:"PATCH",body:{status:"sent"}});
await act("payment",{amount:50000,receipt:"CONNECT-"+randomUUID(),receivedOn:new Date().toISOString().slice(0,10)});
assert.ok((await feed()).some((item)=>item.entityId===issued.invoiceId&&item.event==="receipt_recorded"));

const settings=(await client(api+"/devices")).data;
assert.equal(settings.preferences.sensitive,false);
assert.ok(settings.publicKey);
const devicePayload=async()=>{
  const pair=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]);
  return {endpoint:"https://fcm.googleapis.com/fcm/send/"+randomUUID(),p256dh:Buffer.from(await crypto.subtle.exportKey("raw",pair.publicKey)).toString("base64url"),
    auth:randomBytes(16).toString("base64url"),label:"Test browser",browser:"Edge",platform:"Windows"};
};
const device=await devicePayload();
await post({action:"device",subscription:{...device,endpoint:"http://127.0.0.1/"}},400);
const deviceId=(await post({action:"device",subscription:device},201)).data.id;
const otherDevice=(await post({action:"device",subscription:await devicePayload()},201)).data.id;
assert.equal((await client(api+"/devices")).data.devices.length,2);
assert.doesNotMatch(JSON.stringify((await client(api+"/devices")).data),/fcm\.googleapis|authSecret|p256dh/);
await request(api,{session:second.session,method:"POST",body:{action:"device",subscription:{...(await devicePayload()),endpoint:device.endpoint}},expected:400});
await request(api+"/push/"+deviceId+"/"+review.id,{session:second.session,expected:404});
assert.equal((await client(api+"/push/"+deviceId+"/"+review.id)).data.title,"Axonill Connect");
const testNotice=(await post({action:"test",id:deviceId},202)).data;
assert.equal(testNotice.queued,true);
assert.match(testNotice.id,/^[a-f0-9]{32}$/);
assert.ok(["queued","attempting","retry","accepted","expired","failed","skipped"].includes(
  (await client(api+"/test/"+testNotice.id)).data.state));
await request(api+"/test/"+testNotice.id,{session:second.session,expected:404});
await post({action:"read",id:review.id});
await client(api+"/push/"+deviceId+"/"+review.id,{expected:404});
await post({action:"remove",id:otherDevice});
assert.equal((await client(api+"/devices")).data.devices.length,1);
await post({action:"preferences",config:{...settings.preferences,enabled:false,quiet:true,zone:"Asia/Karachi"}});
const updated = (await post({action:"client-preferences",config:{sensitive:true,categories:["messages","meetings"]}})).data.preferences;
assert.equal(updated.quiet,true);
assert.equal(updated.zone,"Asia/Karachi");
assert.equal(updated.quotationDays,settings.preferences.quotationDays);
assert.deepEqual(updated.categories,["messages","meetings"]);
assert.equal((await client(api+"/devices")).data.preferences.sensitive,true);
await post({action:"client-preferences",config:{invoiceDays:0}},400);
await staff(api,{method:"POST",body:{action:"client-preferences",config:{sound:false}},expected:404});
await client(api+"/push/"+deviceId+"/"+review.id,{expected:404});
await post({action:"archive",id:review.id});
assert.ok((await client(api+"?filter=archived")).data.notifications.some((item)=>item.id===review.id));
await post({action:"restore",id:review.id});
await post({action:"read-all"});
assert.equal((await client(api+"?count=1")).data.unread,0);
const anotherSession=cookies((await request("/api/auth/sign-in/email",{method:"POST",body:first.identity})).response);
assert.equal((await request(api+"?count=1",{session:anotherSession})).data.unread,0);
await request(api+"/push/"+deviceId+"/"+review.id,{session:anotherSession,expected:404});

if(process.env.AXONILL_CONNECT_CRON==="1"){
  const time=Math.floor(Date.now()/300000)*300000;
  for(let count=0;count<2;count++)await request("/cdn-cgi/local/explorer/api/local/scheduled?worker=axonill-security-test",{method:"POST",body:{cron:"* * * * *",scheduled_time:time}});
  assert.equal((await feed()).filter((item)=>item.event==="invoice_due"&&item.entityId===invoice.id).length,1);
  console.log("Scheduled invoice reminder deduplication passed.");
}
await client("/api/auth/sign-out",{method:"POST"});
await client(api,{expected:401});
await request(api+"/push/"+deviceId+"/"+review.id,{session:second.session,expected:404});
const fresh=cookies((await request("/api/auth/sign-in/email",{method:"POST",body:first.identity})).response);
assert.equal((await request(api+"/devices",{session:fresh})).data.devices.length,0);
if(process.env.AXONILL_CONNECT_BROWSER==="1"){
  const id=(await request(api,{session:fresh,method:"POST",body:{action:"device",subscription:await devicePayload()},expected:201})).data.id;
  await staff("/api/projects/"+project.id,{method:"PATCH",body:{progress:55,stage:"develop"}});
  const items=(await request(api,{session:fresh})).data.notifications;
  const newest=items.find((item)=>item.event==="project_updated"&&item.entityId===project.id&&!item.readAt);
  assert.ok(newest);
  writeFileSync(path.join(fixture,"connect-browser.json"),JSON.stringify({cookies:fresh,emptyCookies:second.session,projectId:project.id,noticeId:newest.id,deviceId:id,leadId:lead}),{mode:0o600});
}
console.log("Connect passed manifest and scope, role routing, inquiry and intake outbox, milestones, verified quotation response, payment receipt events, ownership, device isolation, preferences, shared read state, and logout.");
