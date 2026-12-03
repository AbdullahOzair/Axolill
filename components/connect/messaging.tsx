"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CheckCheck, Clock, Info, MessageSquare, Mic, Paperclip, Plus, Search, Send, Smile, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { fetchJson } from "@/lib/use-api";
import { useMessaging } from "./messaging-live";
import { connectChanged } from "./runtime";
import { useVoiceMessage } from "./messaging-voice";
import "./messaging.css";

type Thread = {id:string;name:string;email:string;image:string|null;publicId:string;preview:string|null;updatedAt:number|null;unread:number;pinned:number;muted:number;archived:number;online?:boolean};
type Directory = Pick<Thread,"id"|"name"|"email"|"publicId">;
type Message = {sequence:number;id:string;senderId:string;senderRole:string;sender:string|null;content:string;createdAt:number;editedAt:number|null;deletedAt:number|null;
  projectId:string|null;replyId:string|null;quote:string|null;name:string|null;mime:string|null;bytes:number|null;reactions:string;receipt:"sent"|"delivered"|"read"};
type Details = {clientId?:string;profile:Pick<Thread,"name"|"email"|"image"|"publicId"|"pinned"|"muted"|"archived">|null;
  projects:{id:string;name:string}[];media:{messageId:string;name:string;mime:string;bytes:number}[];online:boolean;lastSeen:number};
type Draft = {id:string;conversation:string;content:string;replyId:string|null;projectId:string|null;file:File|null;status:"pending"|"failed";progress:number};
const endpoint="/api/messages";
const emojis=["👍","❤️","😊","🎉","👀","🙏"];
const time=(utc:number)=>new Date(utc*1000).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"});
const day=(utc:number)=>new Date(utc*1000).toLocaleDateString([], {month:"short",day:"numeric",year:"numeric"});
const errorText=(value:unknown)=>value instanceof Error?value.message:"Please try again.";
const request=(payload:object)=>fetchJson<{id?:string}>(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
const attachment=(id:string)=>`${endpoint}/attachment/${id}`;
const size=(bytes:number)=>bytes<1048576 ? `${Math.max(1,Math.round(bytes/1024))} KB` : `${(bytes/1048576).toFixed(1)} MB`;

function sendDraft(draft:Draft, progress:(value:number)=>void) {
  const form=new FormData();
  form.set("id",draft.id);form.set("conversation",draft.conversation);form.set("content",draft.content);
  if(draft.replyId)form.set("replyId",draft.replyId);
  if(draft.projectId)form.set("projectId",draft.projectId);
  if(draft.file)form.set("file",draft.file);
  return new Promise<void>((resolve,reject)=>{
    const xhr=new XMLHttpRequest();xhr.open("POST",`${endpoint}/send`);xhr.timeout=45_000;
    xhr.upload.onprogress=(event)=>{if(event.lengthComputable)progress(Math.round(event.loaded/event.total*100));};
    xhr.onload=()=>{
      if(xhr.status>=200&&xhr.status<300){resolve();return;}
      try { reject(new Error(JSON.parse(xhr.responseText).error||"Could not send message.")); }
      catch { reject(new Error("Could not send message.")); }
    };
    xhr.onerror=xhr.ontimeout=()=>reject(new Error("Connection lost. Try sending again."));
    xhr.send(form);
  });
}

export function Messaging({ admin, userId, initial }: {admin:boolean;userId:string;initial?:string}) {
  const {online,signal,publish,refresh:refreshUnread,publicId}=useMessaging();
  const [threads,setThreads]=useState<Thread[]>([]);
  const [listLoaded,setListLoaded]=useState(false);
  const [active,setActive]=useState(initial??"");
  const [profile,setProfile]=useState(false);
  const [directory,setDirectory]=useState(false);
  const [clients,setClients]=useState<Directory[]>([]);
  const [listSearch,setListSearch]=useState("");
  const [messageSearch,setMessageSearch]=useState("");
  const [filter,setFilter]=useState("all");
  const [listMore,setListMore]=useState(false);
  const [messages,setMessages]=useState<Message[]>([]);
  const [hasOlder,setHasOlder]=useState(false);
  const [details,setDetails]=useState<Details|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [typing,setTyping]=useState(false);
  const [newMessages,setNewMessages]=useState(false);
  const scroller=useRef<HTMLDivElement>(null);
  const threadId=useRef(active);
  const atEnd=useRef(true);
  const visibleSequence=useRef(0);
  const historyRevision=useRef(0);
  const listRevision=useRef(0);
  const typingTimeout=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const olderLock=useRef(false);
  const [text,setText]=useState("");
  const [file,setFile]=useState<File|null>(null);
  const [reply,setReply]=useState<Message|null>(null);
  const [editing,setEditing]=useState<string|null>(null);
  const [project,setProject]=useState("");
  const [emoji,setEmoji]=useState(false);
  const [pending,setPending]=useState<Draft[]>([]);
  const voice=useVoiceMessage(setFile,setError);
  const thread=details?.profile??threads.find((item)=>item.id===active);
  const lastSequence=messages.at(-1)?.sequence??0;
  const root=admin?"/admin":"/portal";

  const scrollEnd=useCallback(()=>{requestAnimationFrame(()=>{if(scroller.current)scroller.current.scrollTop=scroller.current.scrollHeight;});setNewMessages(false);},[]);
  const loadThreads=useCallback(async(offset=0)=>{
    const revision=++listRevision.current;
    const query=new URLSearchParams({filter,q:listSearch,offset:String(offset)});
    const payload=await fetchJson<{conversations:Thread[];more:boolean}>(`${endpoint}?${query}`,{cache:"no-store"});
    if(revision!==listRevision.current)return;
    setThreads(prior=>offset?[...prior,...payload.conversations.filter(item=>!prior.some(old=>old.id===item.id))]:payload.conversations);
    setListLoaded(true);
    setListMore(payload.more);
    if(!admin&&!threadId.current&&payload.conversations[0]&&!initial){
      // Keep the conversation list as the first view on small screens.
      if(window.matchMedia("(min-width: 768px)").matches){threadId.current=payload.conversations[0].id;setActive(threadId.current);}
    }
  },[admin,filter,listSearch,initial]);

  const loadHistory=useCallback(async(id:string,before?:number, sync=false)=>{
    if(!id)return;
    const revision=++historyRevision.current;
    const query=new URLSearchParams({q:messageSearch});
    if(before)query.set("before",String(before));
    const payload=await fetchJson<{messages:Message[];more:boolean}>(`${endpoint}/history/${id}?${query}`,{cache:"no-store"});
    if(id!==threadId.current||revision!==historyRevision.current)return;
    const el=scroller.current;
    const height=el?.scrollHeight??0;
    if(!before && sync && !messageSearch && visibleSequence.current && (payload.messages[0]?.sequence??0)>visibleSequence.current){
      // Fetch the whole gap when the browser was away for more than one page.
      const recovered:Message[]=[];
      let cursor=visibleSequence.current;
      while(cursor<(payload.messages.at(-1)?.sequence??0)){
        const batch=await fetchJson<{messages:Message[];more:boolean}>(`${endpoint}/history/${id}?after=${cursor}`,{cache:"no-store"});
        if(!batch.messages.length||id!==threadId.current||revision!==historyRevision.current)break;
        recovered.push(...batch.messages);cursor=batch.messages.at(-1)!.sequence;
        if(!batch.more)break;
      }
      if(id!==threadId.current||revision!==historyRevision.current)return;
      payload.messages=[...new Map([...recovered,...payload.messages].map(item=>[item.id,item])).values()].sort((a,b)=>a.sequence-b.sequence);
    }
    setMessages(prior=>before||sync ? [...new Map([...prior,...payload.messages].map(item=>[item.id,item])).values()].sort((a,b)=>a.sequence-b.sequence) : payload.messages);
    if(before||!sync)setHasOlder(payload.more);
    if(before){requestAnimationFrame(()=>{if(el)el.scrollTop+=el.scrollHeight-height;});}
    else if(atEnd.current||!sync)scrollEnd();
    else if((payload.messages.at(-1)?.sequence??0)>visibleSequence.current)setNewMessages(true);
    visibleSequence.current=Math.max(visibleSequence.current,payload.messages.at(-1)?.sequence??0);
    setLoading(false);
  },[messageSearch,scrollEnd]);

  const loadDetails=useCallback(async(id:string)=>{
    const result=await fetchJson<Details>(`${endpoint}/details/${id}`,{cache:"no-store"});
    if(id===threadId.current)setDetails(result);
  },[]);

  useEffect(()=>{const timer=setTimeout(()=>void loadThreads().catch(e=>setError(errorText(e))),180);return()=>clearTimeout(timer);},[loadThreads]);
  useEffect(()=>{
    if(!directory)return;
    const timer=setTimeout(()=>void fetchJson<{clients:Directory[]}>(`${endpoint}/directory?q=${encodeURIComponent(listSearch)}`).then(data=>setClients(data.clients)).catch(e=>setError(errorText(e))),180);
    return()=>clearTimeout(timer);
  },[directory,listSearch]);
  useEffect(()=>{if(active){const timer=setTimeout(()=>void loadHistory(active).catch(e=>{setError(errorText(e));setLoading(false);}),160);return()=>clearTimeout(timer);}},[active,loadHistory]);
  useEffect(()=>{if(active)void loadDetails(active).catch(e=>setError(errorText(e)));},[active,loadDetails]);
  useEffect(()=>()=>clearTimeout(typingTimeout.current),[]);
  useEffect(()=>{
    if(!signal)return;
    if(signal.type==="presence") {
      if(admin)void loadThreads().catch(()=>undefined);
      if(signal.conversation===active)void loadDetails(active).catch(()=>undefined);
    }
    if(signal.type==="typing" && signal.conversation===active && signal.role===(admin?"client":"admin")){
      clearTimeout(typingTimeout.current);
      typingTimeout.current=setTimeout(()=>setTyping(false),2800);
      setTyping(true);
      return;
    }
    if(signal.type==="changed"||signal.type==="connected"){
      void loadThreads().catch(e=>setError(errorText(e)));
      if(active && (!signal.conversation||signal.conversation===active)){
        void loadHistory(active,undefined,!messageSearch).catch(e=>setError(errorText(e)));
        void loadDetails(active).catch(()=>undefined);
        if(signal.sequence && !signal.role && !messageSearch) {
          const seq=signal.sequence;
          void fetchJson<{messages:Message[]}>(`${endpoint}/history/${active}?before=${seq+1}&after=${seq-1}`).then(({messages:[changed]})=>{
            if(changed&&threadId.current===active)setMessages(items=>items.map(item=>item.id===changed.id?changed:item));
          }).catch(()=>undefined);
        }
      }
    }
  },[signal,active,admin,loadThreads,loadHistory,loadDetails,messageSearch]);

  useEffect(()=>{
    const show=()=>publish({type:"view",conversation:active&&!document.hidden?active:null});
    show();document.addEventListener("visibilitychange",show);
    return()=>{document.removeEventListener("visibilitychange",show);publish({type:"view",conversation:null});};
  },[active,online,publish]);

  useEffect(()=>{
    if(!active||!lastSequence||messageSearch)return;
    const acknowledge=()=>{
      const read=!document.hidden&&document.hasFocus()&&atEnd.current;
      void request({action:"receipt",conversation:active,through:lastSequence,read}).then(()=>{refreshUnread();if(read)connectChanged();}).catch(()=>undefined);
    };
    // Mark read only after the active thread has been displayed.
    const timer=setTimeout(acknowledge,350);
    window.addEventListener("focus",acknowledge);
    return()=>{clearTimeout(timer);window.removeEventListener("focus",acknowledge);};
  },[active,lastSequence,messageSearch,refreshUnread]);

  function select(id:string) {
    if(id===threadId.current)return;
    clearTimeout(typingTimeout.current);
    threadId.current=id;visibleSequence.current=0;atEnd.current=true;
    voice.cancel();setActive(id);setMessages([]);setDetails(null);setProfile(false);setMessageSearch("");setTyping(false);setError("");
    setReply(null);setEditing(null);setText("");setFile(null);setProject("");setLoading(true);setNewMessages(false);setHasOlder(false);
    const url=new URL(window.location.href);
    if(id)url.searchParams.set("conversation",id);else url.searchParams.delete("conversation");
    window.history.replaceState(null,"",url);
  }
  async function mutate(payload:object) {
    try { await request(payload);await loadHistory(active,undefined,true);await loadThreads();void loadDetails(active).catch(()=>undefined); }
    catch(e){setError(errorText(e));}
  }
  async function deliver(draft:Draft) {
    setPending(prior=>[...prior.filter(item=>item.id!==draft.id),{...draft,status:"pending"}]);
    scrollEnd();
    try {
      await sendDraft(draft,progress=>setPending(prior=>prior.map(item=>item.id===draft.id?{...item,progress}:item)));
      if(threadId.current===draft.conversation)await loadHistory(draft.conversation,undefined,true);
      setPending(prior=>prior.filter(item=>item.id!==draft.id));
      void loadThreads().catch(()=>undefined);
    } catch(e){setPending(prior=>prior.map(item=>item.id===draft.id?{...item,status:"failed"}:item));setError(errorText(e));}
  }
  function send() {
    if(!active||(!text.trim()&&!file))return;
    if(editing){void mutate({action:"edit",conversation:active,id:editing,content:text});setEditing(null);}
    else void deliver({id:crypto.randomUUID(),conversation:active,content:text.trim(),replyId:reply?.id??null,projectId:project||null,file,status:"pending",progress:0});
    setText("");setFile(null);setReply(null);setError("");setEmoji(false);
  }
  function loadOlder() {
    if(!hasOlder||olderLock.current||!messages[0])return;
    olderLock.current=true;
    void loadHistory(active,messages[0].sequence).catch(e=>setError(errorText(e))).finally(()=>{olderLock.current=false;});
  }
  function onScroll() {
    const view=scroller.current;if(!view)return;
    const previously=atEnd.current;atEnd.current=view.scrollHeight-view.clientHeight-view.scrollTop<80;
    if(atEnd.current&&!previously){
      setNewMessages(false);
      if(lastSequence&&document.hasFocus()&&!messageSearch)void request({action:"receipt",conversation:active,through:lastSequence,read:true}).then(()=>{refreshUnread();connectChanged();}).catch(()=>undefined);
    }
    if(view.scrollTop<40)loadOlder();
  }

  const title=admin?thread?.name??"Client conversation":"Axonill Support";
  return <section className="chat-layout" data-active={Boolean(active)} data-profile={profile} aria-label="Messages">
    <aside className="chat-list">
      <div className="chat-bar"><h1>Messages</h1>{admin&&<Button variant="outline" size="icon" aria-label="New conversation" onClick={()=>setDirectory(!directory)}><Plus /></Button>}</div>
      {admin&&<><label className="chat-search"><Search aria-hidden="true"/><input value={listSearch} onChange={e=>setListSearch(e.target.value)} placeholder="Name, email or client ID" aria-label="Find client" /></label>
        {!directory&&<div className="chat-filters" aria-label="Conversation filters">{["all","unread","pinned","archived"].map(item=><button key={item} type="button" aria-pressed={filter===item} onClick={()=>setFilter(item)}>{item}</button>)}</div>}</>}
      {directory ? <div className="chat-list-scroll" aria-label="Client directory">{!clients.length&&<p className="chat-empty">No clients match your search.</p>}{clients.map(item=><button key={item.id} className="chat-thread" onClick={()=>void request({action:"open",client:item.id}).then(result=>{
        if(result.id){select(result.id);setDirectory(false);setListSearch("");setFilter("all");void loadThreads().catch(()=>undefined);}
      }).catch(e=>setError(errorText(e)))}><span><strong>{item.name}</strong><small>{item.publicId} · {item.email}</small></span></button>)}</div> :
        <div className="chat-list-scroll">{!threads.length&&<p className="chat-empty">{!listLoaded?"Loading conversations…":admin?"No conversations in this view.":"Opening your support conversation…"}</p>}{threads.map(item=><button className="chat-thread" key={item.id} aria-pressed={active===item.id} onClick={()=>select(item.id)}>
          <Avatar className="size-10">{admin&&item.image&&<AvatarImage src={item.image} alt=""/>}<AvatarFallback>{admin?item.name.slice(0,2).toUpperCase():"AX"}</AvatarFallback></Avatar>
          <span className="min-w-0 flex-1"><strong>{admin?item.name:"Axonill Support"}</strong><small>{admin?`${item.publicId}${item.online?" · Online":""}`:"Your private workspace chat"}</small><small>{item.preview||"Start a conversation"}</small></span>
          <span className="chat-thread-meta">{item.updatedAt&&<time>{time(item.updatedAt)}</time>}{item.unread>0&&<b>{item.unread}</b>}</span>
        </button>)}{listMore&&<Button variant="ghost" onClick={()=>void loadThreads(threads.length).catch(e=>setError(errorText(e)))}>Show more</Button>}</div>}
      {!active&&error&&<p className="chat-error" role="alert">{error}</p>}
    </aside>
    {!active?<div className="chat-idle"><MessageSquare aria-hidden="true"/><h2>Open a conversation</h2><p>Messages and shared files stay in your workspace.</p></div>:<div className="chat-main">
      <header className="chat-bar">
        <Button className="chat-back" size="icon" variant="ghost" aria-label="Back to conversations" onClick={()=>select("")}><ArrowLeft /></Button>
        <Avatar className="size-9">{admin&&thread?.image&&<AvatarImage src={thread.image} alt=""/>}<AvatarFallback>{admin?title.slice(0,2).toUpperCase():"AX"}</AvatarFallback></Avatar>
        <div className="min-w-0 flex-1"><h2>{title}</h2><small role="status">{typing?"Typing…":details?.online?"Online":!online?"Reconnecting…":details?.lastSeen?`Last seen ${day(details.lastSeen/1000)} at ${time(details.lastSeen/1000)}`:"Offline"}</small></div>
        <Button size="icon" variant="ghost" aria-label="Conversation information" aria-expanded={profile} onClick={()=>setProfile(!profile)}><Info /></Button>
      </header>
      <label className="chat-search chat-message-search"><Search aria-hidden="true"/><input aria-label="Search messages" placeholder="Search messages" value={messageSearch} onChange={e=>setMessageSearch(e.target.value)} /></label>
      {error&&<p role="alert" className="chat-error">{error} <button aria-label="Dismiss error" onClick={()=>setError("")}><X size={16}/></button></p>}
      <div ref={scroller} onScroll={onScroll} className="chat-history" aria-label="Conversation messages" tabIndex={0}>
        {hasOlder&&<Button className="mx-auto block" variant="ghost" size="sm" onClick={loadOlder}>Load earlier messages</Button>}
        {loading && <p role="status" className="chat-empty">Loading conversation…</p>}
        {!loading&&!messages.length&&<p className="chat-empty">{messageSearch?"No matching messages.":"Send a message to start the conversation."}</p>}
        {messages.map((message,index)=><div key={message.id}>
          {(!index||day(messages[index-1].createdAt)!==day(message.createdAt))&&<p className="chat-date">{day(message.createdAt)}</p>}
          <article className="chat-message" data-mine={message.senderId===userId}>
            {!message.deletedAt && message.senderId!==userId && message.senderRole==="admin" && <strong className="chat-author">{message.sender??"Axonill Support"}</strong>}
            {message.replyId&&!message.deletedAt&&<blockquote>{message.quote||"Earlier message"}</blockquote>}
            <p>{message.deletedAt?<em>Message deleted</em>:message.content}</p>
            {message.name&&<MessageFile id={message.id} name={message.name} mime={message.mime??""} bytes={message.bytes??0}/>}
            {message.projectId&&<small>Project: {details?.projects.find(item=>item.id===message.projectId)?.name??"Linked project"}</small>}
            <div className="chat-meta">{message.editedAt&&!message.deletedAt&&<small>Edited</small>}<time>{time(message.createdAt)}</time>
              {message.senderId===userId&&<span aria-label={message.receipt} title={message.receipt} className={message.receipt==="read"?"text-cyan-700 dark:text-cyan-300":""}>{message.receipt==="sent"?<Check size={14}/>:<CheckCheck size={15}/>}</span>}
            </div>
            {!message.deletedAt&&<><div className="chat-reactions">{(JSON.parse(message.reactions) as {emoji:string;mine:number}[]).map((item,i)=><span key={i}>{item.emoji}</span>)}</div>
              <details className="chat-message-actions"><summary aria-label="Message actions">•••</summary><div>
                <button onClick={()=>{setReply(message);setEditing(null);}}>Reply</button>
                {message.senderId===userId&&<><button onClick={()=>{setEditing(message.id);setReply(null);setFile(null);setText(message.content);}}>Edit</button>
                  <button onClick={()=>{if(window.confirm("Delete this message?"))void mutate({action:"delete",conversation:active,id:message.id});}}>Delete</button></>}
                {emojis.map(value=><button aria-label={`React ${value}`} key={value} onClick={()=>void mutate({action:"react",conversation:active,id:message.id,
                  emoji:(JSON.parse(message.reactions) as {emoji:string;mine:number}[]).some(item=>item.mine&&item.emoji===value)?null:value})}>{value}</button>)}
              </div></details></>}
          </article>
        </div>)}
        {pending.filter(item=>item.conversation===active && !messages.some(message=>message.id===item.id)).map(item=><article key={item.id} className="chat-message" data-mine="true"><p>{item.content||item.file?.name}</p>
          {item.status==="failed"?<Button variant="ghost" size="sm" onClick={()=>void deliver(item)}>Retry</Button>:<small className="chat-meta"><Clock size={14}/>{item.file?`Uploading ${item.progress}%`:"Sending"}</small>}</article>)}
      </div>
      {newMessages&&<Button variant="outline" size="sm" className="chat-new" onClick={scrollEnd}>New messages ↓</Button>}
      <form className="chat-composer" onSubmit={e=>{e.preventDefault();send();}}>
        {(reply||editing||file||voice.recording)&&<div className="chat-draft"><span>{voice.recording?`Recording · ${voice.seconds}s`:editing?"Editing message":reply?`Replying to ${reply.sender??"a message"}`:file?.name}</span>
          <button type="button" aria-label="Cancel draft action" onClick={()=>{if(voice.recording){voice.cancel();return;}if(editing)setText("");setEditing(null);setReply(null);setFile(null);}}><X size={16}/></button></div>}
        {emoji&&<div className="chat-emoji">{emojis.map(value=><button type="button" key={value} aria-label={`Insert ${value}`} onClick={()=>{setText(old=>old+value);setEmoji(false);}}>{value}</button>)}</div>}
        <div className="chat-composer-row">
          <label className="chat-file-input" aria-label="Attach a file"><Paperclip size={18}/><input type="file" disabled={Boolean(editing)||voice.recording} accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,.docx,.xlsx,.pptx,audio/*" onChange={e=>{const selected=e.target.files?.[0];if(selected)setFile(selected);e.target.value="";}} /></label>
          <Button type="button" variant="ghost" size="icon" aria-label="Insert emoji" aria-expanded={emoji} onClick={()=>setEmoji(!emoji)}><Smile /></Button>
          <textarea rows={1} aria-label="Message" placeholder="Write a message…" maxLength={4000} value={text} onChange={e=>{setText(e.target.value);publish({type:"typing",conversation:active});}} onKeyDown={e=>{
            if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing&&window.matchMedia("(pointer: fine)").matches){e.preventDefault();send();}
          }}/>
          {voice.supported&&<Button type="button" variant={voice.recording?"outline":"ghost"} size="icon" aria-label={voice.recording?"Stop recording":"Record voice message"} disabled={Boolean(editing)} onClick={voice.recording?voice.stop:()=>void voice.start()}>{voice.recording?<span aria-hidden="true">■</span>:<Mic/>}</Button>}
          <Button type="submit" size="icon" aria-label="Send message" disabled={voice.recording||(!text.trim()&&!file)}><Send /></Button>
        </div>
        {!!details?.projects.length&&!editing&&<select aria-label="Reference a project" value={project} onChange={e=>setProject(e.target.value)}><option value="">Reference a project</option>{details.projects.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select>}
      </form>
    </div>}
    {active&&profile&&<aside className="chat-profile" aria-label="Conversation information"><div className="chat-bar"><h2>Conversation info</h2><Button size="icon" variant="ghost" aria-label="Close conversation information" onClick={()=>setProfile(false)}><X/></Button></div>
      <div className="chat-profile-body"><strong>{title}</strong><small>{admin?thread?.publicId:publicId}</small>{admin&&thread?.email&&<p>{thread.email}</p>}
        {admin&&details?.clientId&&<Link href={`/admin/clients?client=${encodeURIComponent(details.clientId)}`}>View client profile</Link>}
        <h3>Preferences</h3>{(["pinned","muted","archived"] as const).filter(key=>admin||key==="muted").map(key=><Button variant="outline" size="sm" key={key} onClick={()=>void mutate({action:"preference",conversation:active,key,enabled:!thread?.[key]})}>
          {key==="pinned"?(thread?.pinned?"Unpin":"Pin"):key==="muted"?(thread?.muted?"Unmute":"Mute"):(thread?.archived?"Unarchive":"Archive")}</Button>)}
        <h3>Projects</h3>{details?.projects.map(item=><Link key={item.id} href={`${root}${admin?`/projects?connect=${item.id}`:`?project=${item.id}`}`}>{item.name}</Link>)}
        <h3>Shared files</h3>{details?.media.map(item=><a key={item.messageId} href={attachment(item.messageId)} download>{item.name} · {size(item.bytes)}</a>)}
      </div>
    </aside>}
  </section>;
}

function MessageFile({id,name,mime,bytes}:{id:string;name:string;mime:string;bytes:number}) {
  return <div className="chat-attachment">
    {/* eslint-disable-next-line @next/next/no-img-element -- signed-in binary must bypass the shared image optimizer */}
    {mime.startsWith("image/")&&<img src={attachment(id)} alt={name} loading="lazy"/>}
    {mime.startsWith("audio/")&&<audio controls preload="metadata" src={attachment(id)} aria-label={name} />}
    <a href={attachment(id)} download>{name} · {size(bytes)}</a>
  </div>;
}
