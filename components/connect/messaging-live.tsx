"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { fetchJson } from "@/lib/use-api";

export type ChatSignal = { type: "changed" | "typing" | "connected" | "presence"; conversation?: string; role?: "admin" | "client"; sequence?:number };
const Live = createContext({ unread: 0, publicId: undefined as string | undefined, online:false,
  signal: null as (ChatSignal & { nonce:number }) | null, publish: (_event:object) => { void _event; }, refresh: () => {} });

export function useMessaging() { return useContext(Live); }

export function MessagingProvider({ enabled, children }: {enabled:boolean;children:ReactNode}) {
  const socket=useRef<WebSocket>(null);
  const [online,setOnline]=useState(false);
  const [count,setCount]=useState<{unread:number;publicId?:string}>({unread:0});
  const [signal,setSignal]=useState<(ChatSignal & { nonce:number })|null>(null);
  const refresh=useCallback(()=>{
    if(enabled) void fetchJson<typeof count>("/api/messages/unread",{cache:"no-store"}).then(setCount).catch(()=>undefined);
  },[enabled]);
  const publish=useCallback((event:object)=>{
    if(socket.current?.readyState===WebSocket.OPEN)socket.current.send(JSON.stringify(event));
  },[]);
  useEffect(()=>{
    if(!enabled)return;
    let stopped=false, attempt=0, retry=0;
    let opening=false;
    const connect=async()=>{
      if(stopped || opening || socket.current || !navigator.onLine)return;
      opening=true;
      try {
        const {ticket}=await fetchJson<{ticket:string}>("/api/messages/ticket",{method:"POST"});
        if(stopped)return;
        const url=new URL("/api/messages/socket",location.href);
        url.protocol=location.protocol==="https:"?"wss:":"ws:";
        const ws=new WebSocket(url,["axonill",ticket]);
        socket.current=ws;
        ws.onopen=()=>{attempt=0;setOnline(true);refresh();window.dispatchEvent(new Event("connect-notified"));setSignal({type:"connected",nonce:performance.now()});};
        ws.onmessage=(event)=>{
          const value=JSON.parse(event.data) as ChatSignal | {type:"notification"};
          if(value.type==="notification") { window.dispatchEvent(new Event("connect-notified")); return; }
          if(value.type==="changed")refresh();
          const role=location.pathname.startsWith("/admin")?"admin":"client";
          if(value.type==="changed" && value.role && value.role!==role && value.sequence && value.conversation) {
            void fetchJson("/api/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
              action:"receipt",conversation:value.conversation,through:value.sequence,read:false,
            })}).catch(()=>undefined);
          }
          setSignal({...value,nonce:performance.now()});
        };
        ws.onclose=()=>{if(socket.current===ws)socket.current=null; if(!stopped){setOnline(false);schedule();}};
      } catch { if(!stopped)schedule(); }
      finally { opening=false; }
    };
    const schedule=()=>{window.clearTimeout(retry);retry=window.setTimeout(()=>void connect(),Math.min(30_000,1000*2**attempt++)+Math.random()*500);};
    const resume=()=>{if(!document.hidden){refresh();void connect();}};
    window.addEventListener("online",resume);
    document.addEventListener("visibilitychange",resume);
    const heartbeat=window.setInterval(()=>publish({type:"ping"}),30_000);
    refresh();void connect();
    return()=>{
      stopped=true;window.clearTimeout(retry);window.clearInterval(heartbeat);
      window.removeEventListener("online",resume);document.removeEventListener("visibilitychange",resume);
      socket.current?.close();socket.current=null;
    };
  },[enabled,publish,refresh]);
  return <Live.Provider value={{unread:count.unread,publicId:count.publicId,online,signal,publish,refresh}}>{children}</Live.Provider>;
}

export function ChatBadge() {
  const {unread}=useMessaging();
  return unread>0 ? <span aria-label={`${unread} unread messages`} className="ml-auto rounded-full bg-blue-600 px-1.5 text-xs font-semibold whitespace-nowrap text-white">{unread>99?"99+":unread}</span> : null;
}
