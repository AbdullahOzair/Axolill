const text = (value: string) => new TextEncoder().encode(value);
export const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
export const decode = (value: string) => Uint8Array.from(atob(value.replaceAll("-","+").replaceAll("_","/")), (c) => c.charCodeAt(0));
const concat = (...values: Uint8Array[]) => {
  const result = new Uint8Array(values.reduce((size, value) => size + value.byteLength, 0));
  let index = 0;
  for (const value of values) { result.set(value,index); index += value.byteLength; }
  return result;
};
export function allowedPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    const exact = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com", "push.services.mozilla.com"];
    const azure = /^[a-z0-9][a-z0-9-]*\.notify\.windows\.com$/.test(url.hostname);
    return url.protocol === "https:" && !url.port && !url.username && !url.password && !url.hash && url.pathname.length > 1 &&
      (exact.includes(url.hostname) || azure || /^[a-z0-9]+\.push\.apple\.com$/.test(url.hostname));
  } catch { return false; }
}
export function validPushKeys(p256dh: string, secret: string) {
  if (!/^[\w-]{87}$/.test(p256dh) || !/^[\w-]{22}$/.test(secret)) return false;
  const key = decode(p256dh);
  return key.length === 65 && key[0] === 4 && decode(secret).length === 16 &&
    base64url(key) === p256dh && base64url(decode(secret)) === secret;
}

async function hkdf(input: BufferSource, salt: BufferSource, info: BufferSource, length: number) {
  const key = await crypto.subtle.importKey("raw", input, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

export async function encryptPush(recipient: string, authSecret: string, message: string) {
  const bytes = text(message);
  if (bytes.length > 3993) throw new Error("Push payload too large");
  const publicBytes = decode(recipient);
  const peer = await crypto.subtle.importKey("raw", publicBytes, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const sender = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const senderPublic = new Uint8Array(await crypto.subtle.exportKey("raw", sender.publicKey));
  const secret = await crypto.subtle.deriveBits({ name: "ECDH", public: peer }, sender.privateKey, 256);
  const ikm = await hkdf(secret, decode(authSecret), concat(text("WebPush: info\0"), publicBytes, senderPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(ikm, salt, text("Content-Encoding: aes128gcm\0"), 16);
  const iv = await hkdf(ikm, salt, text("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, concat(bytes, Uint8Array.of(2))));
  return concat(salt, Uint8Array.of(0, 0, 16, 0, senderPublic.length), senderPublic, encrypted).buffer;
}

export async function vapidHeader(endpoint: string, publicKey: string, privateKey: string, subject: string, now = Date.now()) {
  const key = decode(publicKey);
  const scalar = decode(privateKey);
  if (key.length !== 65 || key[0] !== 4 || scalar.length !== 32 || !/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/i.test(subject))
    throw new Error("Invalid VAPID configuration");
  const signing = await crypto.subtle.importKey("jwk", {
    kty: "EC", crv: "P-256", x: base64url(key.slice(1, 33)), y: base64url(key.slice(33)), d: privateKey, ext: true,
  }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const payload = base64url(text(JSON.stringify({ typ: "JWT", alg: "ES256" }))) + "." +
    base64url(text(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signing, text(payload)));
  return "vapid t=" + payload + "." + base64url(signature) + ", k=" + publicKey;
}
export async function sendPush(endpoint: string, p256dh: string, auth: string, data: { id:string; device:string },
  config: { publicKey:string; privateKey:string; subject:string }, fetcher: typeof fetch = fetch) {
  if (!allowedPushEndpoint(endpoint) || !validPushKeys(p256dh, auth)) return 410;
  const [body, authorization] = await Promise.all([
    encryptPush(p256dh, auth, JSON.stringify(data)), vapidHeader(endpoint, config.publicKey, config.privateKey, config.subject),
  ]);
  const response = await fetcher(endpoint, { method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/octet-stream", "Content-Encoding": "aes128gcm", Authorization: authorization,
      TTL: "900", Urgency: "normal", Topic: data.id }, body });
  await response.body?.cancel();
  return response.status;
}
