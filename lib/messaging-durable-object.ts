import { DurableObject } from "cloudflare:workers";
import { publishMessageChange, validSession, type Identity } from "./messaging-live";

type SocketState = Identity & { view?: string; last?: number; typingAt?: number };

export class MessagingLive extends DurableObject<CloudflareEnv> {
  private readonly viewTraffic = new WeakMap<WebSocket, { started: number; count: number }>();
  async fetch(request: Request) {
    const url = new URL(request.url);
    if (url.pathname === "/connect" && request.headers.get("Upgrade") === "websocket") {
      const identity = JSON.parse(request.headers.get("X-Messaging-Identity")??"null") as Identity | null;
      if (!identity) return new Response(null,{status:401});
      if (!await validSession(this.env,identity)) return new Response(null,{status:401});
      if (this.ctx.getWebSockets().length >= 16) return new Response(null,{status:429});
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({...identity,last:Date.now()});
      if(this.ctx.getWebSockets().length===1)this.ctx.waitUntil(this.sharePresence(identity));
      return new Response(null,{status:101,webSocket:client,headers:{"Sec-WebSocket-Protocol":"axonill"}});
    }
    if (url.pathname === "/presence") {
      const sockets = this.ctx.getWebSockets().filter(socket=>socket.readyState===WebSocket.OPEN);
      const recent = sockets.map(socket=>socket.deserializeAttachment() as SocketState).filter(session=>Date.now()-(session.last??0)<75_000);
      return Response.json({online:recent.length>0,viewing:recent.some(session=>session.view===url.searchParams.get("view")),
        lastSeen:recent.length?Date.now():await this.ctx.storage.get<number>("lastSeen")??0});
    }
    if (url.pathname !== "/broadcast" || request.method !== "POST") return new Response(null,{status:404});
    const signal = await request.text();
    await Promise.all(this.ctx.getWebSockets().map(async socket=>{
      const identity = socket.deserializeAttachment() as SocketState;
      if (!await validSession(this.env,identity)) { socket.close(1008,"Session expired"); return; }
      if (socket.readyState === WebSocket.OPEN) socket.send(signal);
    }));
    return new Response(null,{status:204});
  }

  private async sharePresence(identity: Identity) {
    if(identity.role!=="client")return;
    const conversation=await this.env.DB.prepare("select id from message_conversation where clientId=?").bind(identity.id).first<{id:string}>();
    if(conversation)await publishMessageChange(this.env,identity.id,{type:"presence",conversation:conversation.id,role:identity.role},identity.id);
  }

  async webSocketClose(socket:WebSocket) {
    const peers=this.ctx.getWebSockets().filter(peer=>peer!==socket&&peer.readyState===WebSocket.OPEN);
    if(peers.length)return;
    await this.ctx.storage.put("lastSeen",Date.now());
    const identity=socket.deserializeAttachment() as SocketState;
    if(identity)await this.sharePresence(identity);
  }

  async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== "string" || message.length > 256) { socket.close(1008,"Invalid message"); return; }
    const identity = socket.deserializeAttachment() as SocketState;
    const now = Date.now();
    let input: {type?: string; conversation?: string | null};
    try { input = JSON.parse(message); } catch { socket.close(1008,"Invalid message"); return; }
    if (!input || typeof input !== "object" || !["view","typing","ping"].includes(input.type??"")) { socket.close(1008,"Invalid event"); return; }
    if (input.type === "view") {
      let window = this.viewTraffic.get(socket);
      if (!window || now - window.started >= 1000) {
        window = { started: now, count: 0 };
        this.viewTraffic.set(socket, window);
      }
      if (window.count >= 4) return;
      window.count++;
    } else if (now-(identity.last??0)<200) return;
    if (!await validSession(this.env,identity)) { socket.close(1008,"Session expired"); return; }
    identity.last=now;
    if (input.type === "ping" || (input.type === "view" && input.conversation === null)) {
      if (input.type === "view") delete identity.view;
      socket.serializeAttachment(identity);
      return;
    }
    if (typeof input.conversation !== "string" || !/^[a-f0-9-]{36}$/i.test(input.conversation)) return;
    const row=await this.env.DB.prepare(`select c.clientId from message_conversation c join user u on u.id=c.clientId and u.role='client'
      where c.id=? and (c.clientId=? or ?='admin')`).bind(input.conversation,identity.id,identity.role).first<{clientId:string}>();
    if (!row) return;
    if (input.type === "view") identity.view=input.conversation;
    if (input.type === "typing" && now-(identity.typingAt??0)>2000) {
      identity.typingAt=now;
      await publishMessageChange(this.env,row.clientId,{type:"typing",conversation:input.conversation,role:identity.role},identity.id);
    }
    socket.serializeAttachment(identity);
  }
}
