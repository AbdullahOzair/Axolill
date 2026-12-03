"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { fetchJson } from "@/lib/use-api";

export type ChatSignal = { type: "changed" | "typing" | "connected" | "presence"; conversation?: string; role?: "admin" | "client"; sequence?:number };
const Live = createContext({ unread: 0, publicId: undefined as string | undefined, online:false,
  signal: null as (ChatSignal & { nonce:number }) | null, publish: (_event:object) => { void _event; }, refresh: () => {} });

export function useMessaging() { return useContext(Live); }

export function MessagingProvider({ enabled, onConnectionChange, children }: {
  enabled: boolean;
  onConnectionChange: (connected: boolean) => void;
  children: ReactNode;
}) {
  const socket=useRef<WebSocket>(null);
  const [online,setOnline]=useState(false);
  const [count,setCount]=useState<{unread:number;publicId?:string}>({unread:0});
  const [signal,setSignal]=useState<(ChatSignal & { nonce:number })|null>(null);
  const unreadRequest = useRef<Promise<void> | null>(null);
  const unreadChanged = useRef(false);
  const refresh=useCallback(function refresh(afterChange = false) {
    if (!enabled || document.hidden) return;
    if (unreadRequest.current) {
      unreadChanged.current ||= afterChange;
      return;
    }
    unreadRequest.current = fetchJson<typeof count>("/api/messages/unread", { cache: "no-store" })
      .then(setCount).catch(() => undefined).finally(() => {
        unreadRequest.current = null;
        if (unreadChanged.current) {
          unreadChanged.current = false;
          refresh();
        }
      });
  },[enabled]);
  const publish=useCallback((event:object)=>{
    if(socket.current?.readyState===WebSocket.OPEN)socket.current.send(JSON.stringify(event));
  },[]);
  useEffect(()=>{
    if(!enabled)return;
    let stopped=false, attempt=0, retry=0;
    let opening=false, unauthorized=false;
    const connect=async()=>{
      if(stopped || unauthorized || opening || socket.current || document.hidden || !navigator.onLine)return;
      opening=true;
      try {
        const response = await fetch("/api/messages/ticket", { method: "POST" });
        if (response.status === 401 || response.status === 403) { unauthorized = true; return; }
        if (!response.ok) throw new Error("Could not connect to messaging.");
        const { ticket } = await response.json() as { ticket: string };
        if(stopped || document.hidden)return;
        const url=new URL("/api/messages/socket",location.href);
        url.protocol=location.protocol==="https:"?"wss:":"ws:";
        const ws=new WebSocket(url,["axonill",ticket]);
        socket.current=ws;
        ws.onopen=()=>{if(stopped)return;attempt=0;setOnline(true);onConnectionChange(true);refresh();window.dispatchEvent(new Event("connect-notified"));setSignal({type:"connected",nonce:performance.now()});};
        ws.onmessage=(event)=>{
          const value=JSON.parse(event.data) as ChatSignal | {type:"notification"};
          if(value.type==="notification") { window.dispatchEvent(new Event("connect-notified")); return; }
          if(value.type==="changed")refresh(true);
          const role=location.pathname.startsWith("/admin")?"admin":"client";
          if(value.type==="changed" && value.role && value.role!==role && value.sequence && value.conversation) {
            void fetchJson("/api/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
              action:"receipt",conversation:value.conversation,through:value.sequence,read:false,
            })}).catch(()=>undefined);
          }
          setSignal({...value,nonce:performance.now()});
        };
        ws.onclose=(event)=>{
          if(socket.current===ws)socket.current=null;
          if(stopped)return;
          setOnline(false);
          onConnectionChange(false);
          unauthorized = event.code === 1008 && event.reason === "Session expired";
          if(!unauthorized)schedule();
        };
      } catch { if(!stopped)schedule(); }
      finally { opening=false; }
    };
    const schedule=()=>{window.clearTimeout(retry);retry=window.setTimeout(()=>void connect(),Math.min(30_000,1000*2**attempt++)+Math.random()*500);};
    const resume=()=>{if(!document.hidden && !unauthorized){refresh();void connect();}};
    window.addEventListener("online",resume);
    document.addEventListener("visibilitychange",resume);
    const heartbeat=window.setInterval(()=>publish({type:"ping"}),30_000);
    refresh();void connect();
    return()=>{
      stopped=true;window.clearTimeout(retry);window.clearInterval(heartbeat);
      onConnectionChange(false);
      window.removeEventListener("online",resume);document.removeEventListener("visibilitychange",resume);
      socket.current?.close();socket.current=null;
    };
  },[enabled,onConnectionChange,publish,refresh]);
  return <Live.Provider value={{unread:count.unread,publicId:count.publicId,online,signal,publish,refresh}}>{children}</Live.Provider>;
}

export function ChatBadge() {
  const {unread}=useMessaging();
  return unread>0 ? <span aria-label={`${unread} unread messages`} className="ml-auto rounded-full bg-blue-600 px-1.5 text-xs font-semibold whitespace-nowrap text-white">{unread>99?"99+":unread}</span> : null;
}
