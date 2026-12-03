import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allowedPushEndpoint, base64url, decode, encryptPush, sendPush, vapidHeader, validPushKeys } from "../lib/connect-push";
import { clientPreferencesPatch, defaultPreferences, inQuietHours, preferencesSchema } from "../lib/connect-model";

test("mobile settings accept partial preferences and keep scheduling fields out of the patch", () => {
  assert.deepEqual(clientPreferencesPatch.parse({ quiet: true, categories: ["meetings", "meetings"] }), {
    quiet: true, categories: ["meetings"],
  });
  assert.equal(clientPreferencesPatch.safeParse({ invoiceDays: 0 }).success, false);
  assert.equal(clientPreferencesPatch.safeParse({ zone: "invalid-zone" }).success, false);
});

test("push only targets known vendors over HTTPS without credentials or redirects", () => {
  for(const url of ["https://fcm.googleapis.com/fcm/send/device","https://updates.push.services.mozilla.com/wpush/v2/token","https://web.push.apple.com/token","https://wns2-region.notify.windows.com/token"])assert.equal(allowedPushEndpoint(url),true,url);
  for(const url of ["http://fcm.googleapis.com/token","https://fcm.googleapis.com.atacker.example/token","https://user@fcm.googleapis.com/token","https://localhost/","https://127.0.0.1/token","https://web.push.apple.com:444/token"])assert.equal(allowedPushEndpoint(url),false,url);
});

test("VAPID ES256 signature verifies and is scoped to the provider origin", async () => {
  const pair=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
  const pub=base64url(new Uint8Array(await crypto.subtle.exportKey("raw",pair.publicKey)));
  const priv=(await crypto.subtle.exportKey("jwk",pair.privateKey)).d!;
  const header=await vapidHeader("https://web.push.apple.com/token",pub,priv,"mailto:example@example.com",1000);
  const match=header.match(/^vapid t=([\w.-]+), k=([\w-]+)$/)!;
  assert.equal(match[2],pub);
  const [head,payload,sig]=match[1].split(".");
  assert.deepEqual(JSON.parse(new TextDecoder().decode(decode(payload))),{aud:"https://web.push.apple.com",exp:43201,sub:"mailto:example@example.com"});
  assert.ok(await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},pair.publicKey,decode(sig),new TextEncoder().encode(head+"."+payload)));
});

test("aes128gcm body decrypts with the subscription's ECDH and auth secret", async () => {
  const recipient=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]);
  const publicKey=new Uint8Array(await crypto.subtle.exportKey("raw",recipient.publicKey));
  const auth=crypto.getRandomValues(new Uint8Array(16));
  assert.ok(validPushKeys(base64url(publicKey),base64url(auth)));
  const body=new Uint8Array(await encryptPush(base64url(publicKey),base64url(auth),"Axonill"));
  assert.equal(body[20],65);
  const salt=body.slice(0,16), sender=body.slice(21,86);
  const peer=await crypto.subtle.importKey("raw",sender,{name:"ECDH",namedCurve:"P-256"},false,[]);
  const shared=await crypto.subtle.deriveBits({name:"ECDH",public:peer},recipient.privateKey,256);
  const hkdf=async(raw:BufferSource,saltBytes:BufferSource,info:BufferSource,bits:number)=>{
    const key=await crypto.subtle.importKey("raw",raw,"HKDF",false,["deriveBits"]);
    return crypto.subtle.deriveBits({name:"HKDF",hash:"SHA-256",salt:saltBytes,info},key,bits);
  };
  const encoder=new TextEncoder();
  const info=Uint8Array.from([...encoder.encode("WebPush: info\0"),...publicKey,...sender]);
  const ikm=await hkdf(shared,auth,info,256);
  const cek=await hkdf(ikm,salt,encoder.encode("Content-Encoding: aes128gcm\0"),128);
  const iv=await hkdf(ikm,salt,encoder.encode("Content-Encoding: nonce\0"),96);
  const key=await crypto.subtle.importKey("raw",cek,"AES-GCM",false,["decrypt"]);
  const plain=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv},key,body.slice(86)));
  assert.equal(plain.at(-1),2);
  assert.equal(new TextDecoder().decode(plain.slice(0,-1)),"Axonill");
  const vapid=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
  const status=await sendPush("https://web.push.apple.com/token",base64url(publicKey),base64url(auth),{id:"a".repeat(32),device:"example-device"},
    {publicKey:base64url(new Uint8Array(await crypto.subtle.exportKey("raw",vapid.publicKey))),privateKey:(await crypto.subtle.exportKey("jwk",vapid.privateKey)).d!,subject:"mailto:test@example.com"},
    async(_url,init)=>{assert.equal(init?.redirect,"manual");assert.equal(new Headers(init?.headers).get("Content-Encoding"),"aes128gcm");return new Response(null,{status:410});});
  assert.equal(status.status,410);
});

test("push keeps HTTP redirects and provider failures distinct from transport errors", async () => {
  const recipient=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]);
  const p256dh=base64url(new Uint8Array(await crypto.subtle.exportKey("raw",recipient.publicKey)));
  const auth=base64url(crypto.getRandomValues(new Uint8Array(16)));
  const vapid=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
  const config={publicKey:base64url(new Uint8Array(await crypto.subtle.exportKey("raw",vapid.publicKey))),
    privateKey:(await crypto.subtle.exportKey("jwk",vapid.privateKey)).d!,subject:"mailto:test@example.com"};
  const send=(fetcher:typeof fetch)=>sendPush("https://fcm.googleapis.com/fcm/send/private-fixture",p256dh,auth,
    {id:"a".repeat(32),device:crypto.randomUUID()},config,fetcher);
  let calls=0;
  const redirect=await send(async(...[,init])=>{
    calls++;
    assert.equal(init?.redirect,"manual");
    return new Response(null,{status:307,headers:{location:"https://example.invalid/private"}});
  });
  assert.equal(calls,1);
  assert.equal(redirect.status,307);
  const provider=await send(async()=>Response.json({error:{status:"RESOURCE_EXHAUSTED",message:"private-fixture"}},{
    status:429,headers:{"retry-after":"300"},
  }));
  assert.equal(provider.retryAfter,300);
  assert.equal(provider.providerError,"RESOURCE_EXHAUSTED");
  const failure=await send(async()=>{throw new TypeError("Invalid redirect value: private-fixture");});
  assert.equal(failure.status,null);
  assert.equal(failure.failure?.stage,"fetch");
  assert.equal(failure.failure?.exception,"TypeError");
  assert.equal(failure.failure?.retryable,false);
  assert.doesNotMatch(JSON.stringify({failure,provider,redirect}),/private-fixture/);
  const mismatch=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
  const invalid=await sendPush("https://fcm.googleapis.com/fcm/send/private-fixture",p256dh,auth,
    {id:"a".repeat(32),device:crypto.randomUUID()},
    {...config,privateKey:(await crypto.subtle.exportKey("jwk",mismatch.privateKey)).d!},async()=>{assert.fail("Invalid VAPID must not send");});
  assert.equal(invalid.failure?.stage,"vapid");
  assert.equal(invalid.status,null);
});

test("quiet hours use the saved user zone and support overnight windows", () => {
  const prefs={...defaultPreferences,quiet:true,zone:"Asia/Karachi"};
  assert.equal(inQuietHours(prefs,new Date("2026-12-02T18:00:00Z")),true);
  assert.equal(inQuietHours(prefs,new Date("2026-12-02T03:00:00Z")),false);
  assert.equal(preferencesSchema.safeParse({...prefs,zone:"invalid-zone"}).success,false);
});
test("the five supplied app icons are RGBA PNGs with their actual dimensions",()=>{
  for(const [name,width,height] of [["icon-192.png",192,193],["icon-512.png",512,512],["maskable-icon.png",513,512],["apple-touch-icon.png",181,181],["notification-badge.png",97,97]] as const) {
    const file=readFileSync("public/icons/"+name);
    assert.equal(file.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
    assert.equal(file.readUInt32BE(16),width);
    assert.equal(file.readUInt32BE(20),height);
    assert.equal(file[25],6);
  }
});
