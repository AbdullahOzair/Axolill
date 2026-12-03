import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const origin="https://axonill.example";
const id="a".repeat(32);
const device="c9853fd8-5e79-4717-b03c-9af0a6904a37";
const worker=readFileSync(new URL("../public/connect-sw.js",import.meta.url),"utf8");

function serviceWorker(fetch, windows = []) {
  const handlers=new Map();
  const notifications=[];
  const opened=[];
  const self={location:{origin},navigator:{},addEventListener:(type,fn)=>handlers.set(type,fn),
    registration:{showNotification:async (title,options)=>notifications.push({title,options})},
    clients:{matchAll:async()=>windows,openWindow:async url=>opened.push(url)}};
  vm.runInNewContext(worker,{self,fetch,URL,AbortController,setTimeout,clearTimeout});
  async function dispatch(type,event) {
    const work=[];
    handlers.get(type)({...event,waitUntil(task){work.push(task);}});
    await Promise.all(work);
  }
  return {dispatch,notifications,opened};
}

test("background push displays generic system notification without cookies or preview requests",async()=>{
  let lookedUp=false;
  const sw=serviceWorker(async()=>{lookedUp=true;throw Error("Offline");});
  await sw.dispatch("push",{data:{json:()=>({id,device,preview:false,timestamp:1234000})}});
  assert.equal(lookedUp,false);
  const [entry]=sw.notifications;
  assert.equal(entry.title,"Axonill Connect");
  assert.equal(entry.options.tag,`connect-${id}`);
  assert.equal(entry.options.timestamp,1234000);
  assert.equal(entry.options.silent,undefined);
  assert.equal(entry.options.icon,"/icons/icon-192.png");
  assert.equal(entry.options.badge,"/icons/notification-badge.png");
});

test("expired preview session still produces a generic alert and preserves sound settings",async()=>{
  const sw=serviceWorker(async()=>new Response(null,{status:401}));
  await sw.dispatch("push",{data:{json:()=>({id,device,preview:true,silent:true})}});
  assert.equal(sw.notifications[0].options.body,"You have a new workspace update.");
  assert.equal(sw.notifications[0].options.silent,true);
});

test("an authenticated preview is displayed only when requested and invalid payloads are ignored",async()=>{
  const sw=serviceWorker(async()=>Response.json({title:"New message",body:"Axonill Support sent you a message.",silent:false}));
  await sw.dispatch("push",{data:{json:()=>({id,device,preview:true})}});
  await sw.dispatch("push",{data:{json:()=>({id:"https://example.invalid",device})}});
  assert.equal(sw.notifications.length,1);
  assert.equal(sw.notifications[0].title,"New message");
});

test("notification click navigates an existing app or opens the protected notification route",async()=>{
  const actions=[];
  const existing={url:`${origin}/portal/messages`,navigate:async url=>{
    actions.push(url); return {focus:async()=>actions.push("focused")};
  }};
  const sw=serviceWorker(fetch,[existing]);
  const event={notification:{close(){},data:{id}}};
  await sw.dispatch("notificationclick",event);
  assert.deepEqual(actions,[`${origin}/connect/open/${id}`,"focused"]);
  assert.deepEqual(sw.opened,[]);
  const closed=serviceWorker(fetch);
  await closed.dispatch("notificationclick",event);
  assert.deepEqual(closed.opened,[`${origin}/connect/open/${id}`]);
});
