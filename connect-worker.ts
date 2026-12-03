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
export { MessagingLive } from "./lib/messaging-durable-object";
export default {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname === "/api/messages/socket") return openMessagingSocket(request,env);
    if (new URL(request.url).pathname !== "/connect-sw.js" || !["GET","HEAD"].includes(request.method) || !env.ASSETS)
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
