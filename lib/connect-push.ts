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
  const signing = await signingKey(publicKey, privateKey, subject);
  const payload = base64url(text(JSON.stringify({ typ: "JWT", alg: "ES256" }))) + "." +
    base64url(text(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signing, text(payload)));
  return "vapid t=" + payload + "." + base64url(signature) + ", k=" + publicKey;
}

async function importSigningKey(publicKey: string, privateKey: string, subject: string) {
  const key = decode(publicKey);
  const scalar = decode(privateKey);
  if (key.length !== 65 || key[0] !== 4 || scalar.length !== 32 || base64url(key) !== publicKey ||
      base64url(scalar) !== privateKey || !/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/i.test(subject))
    throw new Error("Invalid VAPID configuration");
  if (subject.startsWith("https:")) {
    const url = new URL(subject);
    if (url.username || url.password || url.hash || url.hostname === "localhost") throw new Error("Invalid VAPID configuration");
  }
  const signing = await crypto.subtle.importKey("jwk", {
    kty: "EC", crv: "P-256", x: base64url(key.slice(1, 33)), y: base64url(key.slice(33)), d: privateKey, ext: true,
  }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const verification = await crypto.subtle.importKey("raw", key, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const challenge = text("Axonill Connect VAPID key check");
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signing, challenge);
  if (!await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verification, signature, challenge))
    throw new Error("VAPID key pair does not match");
  return signing;
}

let cachedSigning: { publicKey: string; privateKey: string; subject: string; key: CryptoKey } | undefined;
export async function signingKey(publicKey: string, privateKey: string, subject: string) {
  if (cachedSigning?.publicKey === publicKey && cachedSigning.privateKey === privateKey && cachedSigning.subject === subject)
    return cachedSigning.key;
  const key = await importSigningKey(publicKey, privateKey, subject);
  cachedSigning = { publicKey, privateKey, subject, key };
  return key;
}

export type PushEnvelope = { id:string; device:string; timestamp?:number; silent?:boolean; preview?:boolean; test?:boolean };
type PushStage = "subscription" | "encryption" | "vapid" | "fetch";
type PushFailure = { stage: PushStage; exception: string; message: string; stack: string[]; retryable: boolean };
export type PushResult = {
  status: number | null;
  provider: string | null;
  retryAfter?: number;
  providerError?: string;
  failure?: PushFailure;
};

function pushFailure(stage: PushStage, error: unknown): PushFailure {
  const name = error instanceof Error ? error.name : "";
  const exception = ["Error", "TypeError", "DataError", "OperationError", "NotSupportedError", "TimeoutError", "AbortError", "InvalidAccessError"].includes(name) ? name : "Error";
  const detail = error instanceof Error ? error.message : "";
  const message = stage === "fetch" && /invalid redirect value/i.test(detail) ? "Workers rejected the fetch redirect mode." :
    exception === "TimeoutError" || exception === "AbortError" ? "The push transport timed out or was aborted." :
    detail === "VAPID key pair does not match" ? detail : ({
      subscription: "The stored subscription endpoint or key is invalid.",
      encryption: "Web Crypto could not encrypt the push payload.",
      vapid: "Web Crypto could not validate the VAPID configuration or sign the token.",
      fetch: "The outbound push request failed before an HTTP response arrived.",
    })[stage];
  const stack = error instanceof Error ? (error.stack ?? "").split("\n").slice(1, 8)
    .flatMap(frame => frame.match(/\bat\s+(?:async\s+)?(importSigningKey|vapidHeader|encryptPush|hkdf|sendPush|connectDispatch)\b/)?.[1] ?? []) : [];
  return { stage, exception, message, stack, retryable: stage === "fetch" && !/invalid redirect value/i.test(detail) };
}

function retryAfter(value: string | null) {
  if (!value) return undefined;
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isFinite(seconds) ? Math.min(172800, Math.max(0, seconds)) : undefined;
}

const providerReasons = new Set([
  "BadJwtToken", "BadVapidPublicKey", "BadWebPushRequest", "VapidPkHashMismatch", "BadAuthorizationHeader", "BadTtl",
  "BadUrgency", "BadTopic", "BadWebPushTopic", "PayloadTooLarge", "TooManyRequests", "Unregistered", "ExpiredToken",
  "UNREGISTERED", "INVALID_ARGUMENT", "UNAUTHENTICATED", "PERMISSION_DENIED", "RESOURCE_EXHAUSTED", "UNAVAILABLE",
  "SENDER_ID_MISMATCH", "THIRD_PARTY_AUTH_ERROR", "QUOTA_EXCEEDED", "NOT_FOUND", "INTERNAL",
]);

async function safeProviderError(response: Response) {
  if (!response.body) return undefined;
  const reader = response.body.getReader();
  try {
    if (response.ok || !response.headers.get("content-type")?.includes("json")) return undefined;
    const buffer = new Uint8Array(4096);
    let length = 0;
    while (length < buffer.length) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.length > buffer.length - length) return undefined;
      buffer.set(value, length);
      length += value.length;
    }
    const data = JSON.parse(new TextDecoder().decode(buffer.subarray(0, length)));
    return [data?.reason, data?.error?.status, data?.error?.details?.[0]?.errorCode]
      .find(reason => typeof reason === "string" && providerReasons.has(reason)) as string | undefined;
  } catch { return undefined; }
  finally { void reader.cancel().catch(() => undefined); }
}

export async function sendPush(endpoint: string, p256dh: string, auth: string, data: PushEnvelope,
  config: { publicKey:string; privateKey:string; subject:string }, fetcher: typeof fetch = fetch): Promise<PushResult> {
  let stage: PushStage = "subscription";
  const provider = allowedPushEndpoint(endpoint) ? new URL(endpoint).hostname : null;
  try {
    if (!provider || !validPushKeys(p256dh, auth)) throw new Error("Invalid notification subscription");
    stage = "encryption";
    const body = await encryptPush(p256dh, auth, JSON.stringify(data));
    stage = "vapid";
    const authorization = await vapidHeader(endpoint, config.publicKey, config.privateKey, config.subject);
    stage = "fetch";
    // Workers rejects redirect: "error". Manual mode keeps credentials at the validated origin.
    const response = await fetcher(endpoint, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/octet-stream", "Content-Encoding": "aes128gcm", Authorization: authorization,
        TTL: "900", Urgency: "high", Topic: data.id }, body });
    const result: PushResult = { provider, status: response.status, retryAfter: retryAfter(response.headers.get("retry-after")) };
    try { result.providerError = await safeProviderError(response); } catch { /* Preserve the received HTTP status. */ }
    return result;
  } catch (error) {
    return { provider, status: null, failure: pushFailure(stage, error) };
  }
}
