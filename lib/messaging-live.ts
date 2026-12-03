import { base64url, decode } from "./connect-push";
import { adminMfaRequired } from "./admin-mfa";

export type Identity = { id: string; session: string; role: "admin" | "client" };
const encoder = new TextEncoder();
const key = (secret: string) => crypto.subtle.importKey("raw", encoder.encode(`axonill-messaging:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

export async function messagingTicket(identity: Identity, secret: string) {
  const payload = base64url(encoder.encode(JSON.stringify({ ...identity, expires: Date.now() + 30_000 })));
  const signature = await crypto.subtle.sign("HMAC", await key(secret), encoder.encode(payload));
  return `${payload}.${base64url(new Uint8Array(signature))}`;
}

export async function validSession(env: CloudflareEnv, {id, session, role}: Identity) {
  return Boolean(await env.DB.prepare(`select 1 from session s join user u on u.id=s.userId
    where s.id=? and s.userId=? and s.expiresAt>unixepoch() and u.role=?
      and (?=0 or u.role!='admin' or (u.twoFactorEnabled=1 and s.adminMfaVerified=1))`)
    .bind(session,id,role,Number(adminMfaRequired(env))).first());
}

export async function openMessagingSocket(request: Request, env: CloudflareEnv) {
  if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response(null,{status:426});
  if (request.headers.get("Origin") !== new URL(env.BETTER_AUTH_URL).origin) return new Response(null,{status:403});
  const protocols = request.headers.get("Sec-WebSocket-Protocol")?.split(/,\s*/);
  const ticket = protocols?.[1];
  if (protocols?.[0] !== "axonill" || !ticket || !/^[\w-]{1,1200}\.[\w-]{43}$/.test(ticket)) return new Response(null,{status:401});
  const [payload, signature] = ticket.split(".");
  try {
    if (!await crypto.subtle.verify("HMAC", await key(env.BETTER_AUTH_SECRET), decode(signature), encoder.encode(payload))) return new Response(null,{status:401});
    const claims = JSON.parse(new TextDecoder().decode(decode(payload))) as Identity & { expires: number };
    if (!(claims.expires > Date.now())) return new Response(null,{status:401});
    const identity = {id:claims.id,session:claims.session,role:claims.role};
    return await hub(env,identity.id).fetch("https://messages.internal/connect", {headers:{
      Upgrade:"websocket","Sec-WebSocket-Protocol":"axonill","X-Messaging-Identity":JSON.stringify(identity),
    }});
  } catch { return new Response(null,{status:401}); }
}

type Signal = { type: "changed" | "typing" | "presence"; conversation: string; role?: Identity["role"]; sequence?:number };
const hub = (env: CloudflareEnv, account: string) => env.MESSAGING_LIVE.get(env.MESSAGING_LIVE.idFromName(account));

export function publishConnectNotice(env: CloudflareEnv, account: string) {
  return hub(env,account).fetch("https://messages.internal/broadcast", {method:"POST",body:JSON.stringify({type:"notification"})});
}

export async function participants(db: D1Database, clientId: string) {
  const {results} = await db.prepare("select id from user where role='admin' or (id=? and role='client')").bind(clientId).all<{id:string}>();
  return results.map(({id})=>id);
}

export async function publishMessageChange(env: CloudflareEnv, clientId: string, signal: Signal, exclude?: string) {
  await Promise.allSettled((await participants(env.DB,clientId)).filter(id=>id!==exclude).map(id=>
    hub(env,id).fetch("https://messages.internal/broadcast",{method:"POST",body:JSON.stringify(signal)})));
}

export async function messagingPresence(env: CloudflareEnv, account: string, conversation?: string) {
  const result = await hub(env,account).fetch(`https://messages.internal/presence${conversation ? `?view=${encodeURIComponent(conversation)}` : ""}`);
  return (await result.json()) as {online:boolean; viewing:boolean; lastSeen:number};
}
