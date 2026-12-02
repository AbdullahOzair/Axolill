"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { fetchJson } from "@/lib/use-api";
import { categories, categoryKeys, type ConnectPreferences } from "@/lib/connect-model";
import { connectChanged, ConnectHeading } from "./runtime";

const endpoint="/api/connect";
const update=(payload:object)=>fetchJson(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
const date=(stamp:number)=>new Date(stamp*1000).toLocaleString();
const errorMessage=(error:unknown)=>error instanceof Error?error.message:"Please try again.";
type Notice={id:string; title:string; body:string; event:string;category:keyof typeof categories;entity:string;entityId:string;createdAt:number;readAt:number|null};
type Page={notifications:Notice[]; next:string|null; unread:number};

export function ConnectCenter() {
  const search=useSearchParams();
  const [filter,setFilter]=useState("all");
  const [category,setCategory]=useState("");
  const [data,setData]=useState<Page|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const load=useCallback(async(before?:string,signal?:AbortSignal)=>{
    setLoading(true);setError("");
    try {
      const query=new URLSearchParams({filter,category});
      if(before)query.set("before",before);
      const result=await fetchJson<Page>(endpoint+"?"+query,{signal,cache:"no-store"});
      if(signal?.aborted)return;
      setData((previous)=>before&&previous?{...result,notifications:[...previous.notifications,...result.notifications]}:result);
    } catch(failure){if(!signal?.aborted)setError(errorMessage(failure));}
    finally{if(!signal?.aborted)setLoading(false);}
  },[category,filter]);
  useEffect(()=>{const controller=new AbortController();void load(undefined,controller.signal);return()=>controller.abort();},[load]);
  async function change(action:string,id?:string) {
    setBusy(true);setError("");
    try{await update({action,id});connectChanged();await load();}
    catch(failure){setError(errorMessage(failure));}
    finally{setBusy(false);}
  }
  const groups=new Map<string,Notice[]>();
  for(const item of data?.notifications??[]){
    const key=item.category+":"+item.entity+":"+item.entityId;
    groups.set(key,[...(groups.get(key)??[]),item]);
  }
  function entry(item:Notice) {
    return <li className="connect-card" key={item.id} data-unread={!item.readAt}>
      <div className="connect-row"><strong>{item.title}</strong><time dateTime={new Date(item.createdAt*1000).toISOString()}>{date(item.createdAt)}</time></div>
      <p>{item.body}</p>
      <div className="connect-row"><Link href={"/connect/open/"+item.id} prefetch={false}>Open related item</Link>
        <div className="connect-actions">{!item.readAt&&filter!=="archived"&&<Button size="sm" variant="ghost" disabled={busy} onClick={()=>void change("read",item.id)}>Mark read</Button>}
          <Button size="sm" variant="ghost" disabled={busy} onClick={()=>void change(filter==="archived"?"restore":"archive",item.id)}>{filter==="archived"?"Restore":"Archive"}</Button>
        </div></div>
    </li>;
  }
  return <ConnectHeading title="Notifications">
    {search.has("unavailable")&&<p className="connect-card" role="status">This item is unavailable or your account no longer has access.</p>}
    <div className="connect-card connect-controls">
      <label>Show <select value={filter} onChange={(event)=>setFilter(event.target.value)}>
        <option value="all">All</option><option value="unread">Unread</option><option value="archived">Archived</option></select></label>
      <label>Category <select value={category} onChange={(event)=>setCategory(event.target.value)}>
        <option value="">Every category</option>{categoryKeys.map((key)=><option key={key} value={key}>{categories[key]}</option>)}</select></label>
      <Button variant="outline" disabled={busy||!data?.unread} onClick={()=>void change("read-all")}>Mark all as read {data?.unread? "("+data.unread+")":""}</Button>
    </div>
    {error&&<p role="alert" className="connect-card">{error} <button type="button" onClick={()=>void load()}>Try again</button></p>}
    {loading&&!data&&<p className="connect-card" role="status">Loading notifications…</p>}
    {data&&groups.size===0&&!loading&&<p className="connect-card">No notifications match this view.</p>}
    <ul className="connect-list">{[...groups].map(([key,items])=>items.length===1?entry(items[0]):
      <li className="connect-card" key={key}><details><summary>{items[0].title} <small>· {items.length} updates</small></summary><ul className="connect-list">{items.map(entry)}</ul></details></li>)}</ul>
    {data?.next&&<Button variant="outline" disabled={loading} className="justify-self-start" onClick={()=>void load(data.next!)}>Show older notifications</Button>}
  </ConnectHeading>;
}

type Device={id:string;label:string;browser:string;platform:string;active:number;current:number;createdAt:number;succeededAt:number|null;failedAt:number|null};
type Settings={preferences:ConnectPreferences;devices:Device[];publicKey:string|null};
const bytes=(key:string)=>Uint8Array.from(atob(key.replaceAll("-","+").replaceAll("_","/")),(char)=>char.charCodeAt(0));
export function ConnectSettings() {
  const [settings,setSettings]=useState<Settings|null>(null);
  const [prefs,setPrefs]=useState<ConnectPreferences|null>(null);
  const [permission,setPermission]=useState("Checking browser support");
  const [label,setLabel]=useState("This device");
  const [status,setStatus]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const load=useCallback(async(reset=false)=>{
    const data=await fetchJson<Settings>(endpoint+"/devices",{cache:"no-store"});
    setSettings(data);
    setPrefs((previous)=>reset||!previous?data.preferences:previous);
  },[]);
  useEffect(()=>{
    const read=()=>setPermission("Notification" in window?"PushManager" in window?Notification.permission:"Push unavailable in this browser":"Notifications unavailable in this browser");
    read();window.addEventListener("focus",read);
    void load().catch((error)=>setError(errorMessage(error)));
    return()=>window.removeEventListener("focus",read);
  },[load]);
  async function run(action:()=>Promise<void>) {
    if(busy)return;
    setBusy(true);setStatus("");setError("");
    try{await action();}
    catch(failure){setError(errorMessage(failure));}
    finally{setBusy(false);}
  }
  const change=<K extends keyof ConnectPreferences>(key:K,value:ConnectPreferences[K])=>setPrefs((previous)=>previous?{...previous,[key]:value}:previous);
  const save=(event:FormEvent)=>{event.preventDefault();if(prefs)void run(async()=>{
    await update({action:"preferences",config:prefs});await load();setStatus("Preferences saved.");
  });};
  async function enable() {
    if(!settings?.publicKey || !("Notification" in window) || !("PushManager" in window) || !navigator.serviceWorker)
      throw new Error("Push is unavailable on this browser or deployment.");
    let access=Notification.permission;
    if(access==="default")access=await Notification.requestPermission();
    setPermission(access);
    if(access!=="granted")throw new Error("Allow notifications in this browser or continue using the notification center.");
    const worker=await navigator.serviceWorker.getRegistration("/");
    if(!worker?.active)throw new Error("The app is still getting ready. Refresh and try again.");
    const applicationServerKey=bytes(settings.publicKey);
    let subscribed=await worker.pushManager.getSubscription();
    const oldKey=subscribed?.options.applicationServerKey;
    if(oldKey && (new Uint8Array(oldKey).length!==applicationServerKey.length ||
      new Uint8Array(oldKey).some((byte,index)=>byte!==applicationServerKey[index]))) {
      await subscribed?.unsubscribe();subscribed=null;
    }
    subscribed??=await worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
    const payload=subscribed.toJSON();
    const browser=/Edg/i.test(navigator.userAgent)?"Edge":/Chrome/i.test(navigator.userAgent)?"Chrome":/Firefox/i.test(navigator.userAgent)?"Firefox":/Safari/i.test(navigator.userAgent)?"Safari":"Browser";
    const platform=/iPhone|iPad/i.test(navigator.userAgent)?"iOS or iPadOS":/Android/i.test(navigator.userAgent)?"Android":/Windows/i.test(navigator.userAgent)?"Windows":/Macintosh/i.test(navigator.userAgent)?"macOS":"Other";
    await update({action:"device",subscription:{endpoint:payload.endpoint,p256dh:payload.keys?.p256dh,auth:payload.keys?.auth,label,browser,platform}});
    await load(true);setStatus("Notifications enabled for this signed-in browser.");
  }
  return <ConnectHeading title="App and notifications">
    {error&&<p className="connect-card" role="alert">{error}</p>}
    {status&&<p className="connect-card" role="status">{status}</p>}
    {!prefs||!settings?<section className="connect-card">{error?<Button onClick={()=>void run(()=>load(true))}>Reload settings</Button>:<p role="status">Loading settings…</p>}</section>:<>
      <section className="connect-card"><h2>Push on this device</h2><p>Browser permission: {permission}</p>
        {!settings.publicKey&&<p>Web Push is awaiting deployment configuration. Your in-app notifications are available.</p>}
        <label>Device label<input value={label} maxLength={80} onChange={(event)=>setLabel(event.target.value)}/></label>
        <Button className="justify-self-start" disabled={busy||!settings.publicKey||!label.trim()} onClick={()=>void run(enable)}>
          {settings.devices.some((device)=>device.current&&device.active)?"Reconnect this browser":"Enable on this browser"}</Button>
        <p className="text-sm">On iPhone and iPad, open the installed Home Screen app before enabling push. If permission is blocked, change it in your browser or device settings.</p>
      </section>
      <form className="connect-card" onSubmit={save}>
        <h2>Notification preferences</h2><p>Push controls device delivery. Reminder timing also applies to in-app reminders.</p>
        <label><input type="checkbox" checked={prefs.enabled} onChange={(event)=>change("enabled",event.target.checked)}/>Send push to my registered devices</label>
        <label><input type="checkbox" checked={prefs.sound} onChange={(event)=>change("sound",event.target.checked)}/>Allow notification sound when supported</label>
        <label><input type="checkbox" checked={prefs.sensitive} onChange={(event)=>change("sensitive",event.target.checked)}/>Show update titles on the lock screen</label>
        <fieldset className="connect-controls"><legend>Push categories</legend>{categoryKeys.map((key)=><label key={key}><input type="checkbox" checked={prefs.categories.includes(key)}
          onChange={(event)=>change("categories",event.target.checked?[...prefs.categories,key]:prefs.categories.filter((category)=>category!==key))}/>{categories[key]}</label>)}</fieldset>
        <label><input type="checkbox" checked={prefs.quiet} onChange={(event)=>change("quiet",event.target.checked)}/>Quiet hours</label>
        <div className="connect-controls"><label>From<input type="time" value={prefs.start} onChange={(event)=>change("start",event.target.value)}/></label>
          <label>Until<input type="time" value={prefs.end} onChange={(event)=>change("end",event.target.value)}/></label>
          <label>Time zone<input value={prefs.zone} onChange={(event)=>change("zone",event.target.value)} required maxLength={70}/></label>
          <Button type="button" variant="outline" onClick={()=>change("zone",Intl.DateTimeFormat().resolvedOptions().timeZone)}>Use this device’s time zone</Button>
        </div>
        <fieldset className="connect-controls"><legend>Reminder timing (0 disables)</legend>
          {([["quotationDays","Quote expiry (days)",30],["invoiceDays","Invoice due (days)",30],["meetingMinutes","Meeting start (minutes)",2880],["milestoneDays","Pending milestone review (days)",30]] as const)
            .map(([key,title,max])=><label key={key}>{title}<input type="number" min="0" max={max} required value={prefs[key]} onChange={(event)=>change(key,Number(event.target.value))}/></label>)}
        </fieldset>
        <Button type="submit" disabled={busy} className="justify-self-start">Save preferences</Button>
      </form>
      <section className="connect-card"><h2>Registered devices</h2>
        {settings.devices.length?<ul className="connect-list">{settings.devices.map((device)=><li key={device.id}>
          <div className="connect-row"><div><strong>{device.label}{device.current?" · Current browser":""}</strong>
            <p>{device.browser} · {device.platform} · {device.active?"Active":"Inactive"}</p>
            {device.succeededAt&&<p>Last accepted by push service {date(device.succeededAt)}</p>}
            {device.failedAt&&(device.succeededAt??0)<device.failedAt&&<p>Last attempt failed {date(device.failedAt)}</p>}</div>
            <div className="connect-actions">{device.current>0&&device.active>0&&<Button variant="outline" disabled={busy||!settings.preferences.enabled} onClick={()=>void run(async()=>{
              await update({action:"test",id:device.id});setStatus("Test queued. Check this device for the notification.");connectChanged();
            })}>Send test</Button>}
              <Button variant="ghost" disabled={busy} onClick={()=>{if(window.confirm("Remove this device from your account?"))void run(async()=>{
                await update({action:"remove",id:device.id});
                if(device.current){const registration=await navigator.serviceWorker?.getRegistration("/");await (await registration?.pushManager.getSubscription())?.unsubscribe();}
                await load();setStatus("Device removed.");
              });}}>Remove</Button></div>
          </div></li>)}</ul>:<p>Enable push on a browser to register it here.</p>}
        <Button className="justify-self-start" variant="outline" disabled={busy} onClick={()=>void run(()=>load())}>Refresh delivery status</Button>
      </section>
    </>}
  </ConnectHeading>;
}
