// The generated OpenNext entries are available after npm run cf:build.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- The module is absent before OpenNext generates it.
// @ts-ignore Generated Worker module
import handler from "./.open-next/worker.js";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- The module is absent before OpenNext generates it.
// @ts-ignore Generated Durable Object exports
export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";
import { connectDispatch, createConnectReminders } from "./lib/connect-worker";
import { openMessagingSocket } from "./lib/messaging-live";
import { enqueueChatNotifications } from "./lib/messaging-notices";
import { isPublishedCmsUrl, publishedCmsCacheControl } from "./lib/published-cms";
export { MessagingLive } from "./lib/messaging-durable-object";
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/messages/socket") return openMessagingSocket(request,env);
    if (request.method === "GET" && isPublishedCmsUrl(url)) {
      const publicRequest = new Request(url);
      const cache = (caches as CacheStorage & { default: Cache }).default;
      const cached = await cache.match(publicRequest).catch(() => undefined);
      if (cached) return cached;

      const response: Response = await handler.fetch(publicRequest, env, ctx);
      if (response.ok && !response.headers.has("Set-Cookie") &&
          response.headers.get("Cache-Control") === publishedCmsCacheControl &&
          response.headers.get("Content-Type")?.startsWith("application/json")) {
        ctx.waitUntil(cache.put(publicRequest, response.clone()).catch(() => undefined));
      }
      return response;
    }
    if (url.pathname !== "/connect-sw.js" || !["GET","HEAD"].includes(request.method) || !env.ASSETS)
      return handler.fetch(request, env, ctx);
    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set("Cache-Control","no-cache");
    headers.set("Service-Worker-Allowed","/");
    headers.set("X-Content-Type-Options","nosniff");
    return new Response(response.body,{status:response.status,headers});
  },
  async scheduled(event, env) {
    if (new Date(event.scheduledTime).getUTCMinutes() % 5 === 0) {
      try { await createConnectReminders(env.DB); }
      catch { console.error("connect_reminder_batch_failed"); }
    }
    try { await enqueueChatNotifications(env); } catch { console.error("message_notification_outbox_failed"); }
    await connectDispatch(env);
  },
} satisfies ExportedHandler<CloudflareEnv>;
