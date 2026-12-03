# Axonill Connect messaging

Clients can open **Messages** at `/portal/messages`. Staff use `/admin/messages` and can start a thread from the existing client directory. Each client has a permanent private thread with Axonill. Staff access follows the existing administrator role. The app has two authenticated roles, so there is no separate staff-assignment workflow.

## Implementation

- `app/api/messages/[[...path]]/route.ts` serves authenticated conversation history, search, unread counts, ticket issuance, attachments, and message actions. WebSocket tickets expire after 30 seconds and travel in the subprotocol header. The Worker verifies the origin and the Durable Object checks the live session and role. WebSocket events carry update signals. Message content is retrieved through the protected API.
- `components/connect/messaging*` contains the shared desktop and mobile UI, connection and unread state, and voice recording. Navigation links are in the existing client portal and admin sidebar. The client profile displays the public client ID. Delivery and read indicators use the first acknowledgment from the other side of the conversation.
- `lib/db/messaging-schema.ts` and `drizzle/0013_axonill_messaging.sql` add public client identities, conversations, messages, receipt cursors and per-account preferences, attachments, and reactions. The migration backfills IDs and database triggers assign IDs to new clients. Existing internal IDs still control access. D1 stores the file metadata and the existing private `FILES` R2 bucket stores the bytes.
- `connect-worker.ts` and `lib/messaging-durable-object.ts` add the hibernating `MessagingLive` object. Wrangler declares `MESSAGING_LIVE` and the `axonill-messaging-v1` class migration. OpenNext’s packaged Worker is required for local socket testing. The Next.js development proxy does not serve this custom Worker’s socket endpoint. [Cloudflare WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) · [OpenNext custom Worker](https://opennext.js.org/cloudflare/howtos/custom-worker)
- `lib/messaging-notices.ts` connects new messages to the existing Connect notification queue. Message and lead writes wake delivery immediately, with Cron as a retry path. Muted conversations are skipped. Desktop WebSocket presence and read status no longer suppress push to the account’s other devices. Lock-screen notifications use generic text by default. The app uses existing VAPID settings and subscriptions. No Cloudflare Queue, additional secrets, or runtime npm dependencies are required.

## Local and production rollout

In PowerShell from the repository:

```powershell
npm.cmd run db:migrate:local
npm.cmd run cf:build
npm.cmd exec -- wrangler dev --local
```

`next.config.ts` initializes `initOpenNextCloudflareForDev` only during `next dev`. Wrangler's `getPlatformProxy` provides bindings to a Node.js process but does not load the custom Worker and its internal Durable Object. Running it during `next build` produced a missing-class warning even though `connect-worker.ts` exports `MessagingLive`. OpenNext provides the bindings when the packaged Worker runs.

The package generated in `.open-next/worker.js` provides OpenNext's handler and adapter exports. `wrangler.jsonc` points to `connect-worker.ts`, which re-exports those adapter classes and `MessagingLive`. Use the direct `wrangler dev --local` command above for messaging previews. OpenNext's `cf:preview` and `cf:deploy` helpers may also initialize a platform proxy to extract environment values before invoking Wrangler. A warning at that stage describes the proxy. The Wrangler preview's binding list and successful WebSocket upgrades verify the actual Worker entry point.

Before an authorized production deploy, confirm the intended Worker already has the `DB` and private `FILES` bindings, its existing VAPID values, Cron Trigger, and HTTPS domain. Wrangler registers `MESSAGING_LIVE` and its existing `axonill-messaging-v1` class migration from `wrangler.jsonc`. In the Cloudflare dashboard, verify the binding and deployed Cron after release. The build fix adds no migration. Reconcile any earlier pending Connect migrations with the target branch before applying them to production.

```powershell
npm.cmd run cf:build
if ($LASTEXITCODE -ne 0) { throw "Build failed." }
npm.cmd run db:migrate:remote
if ($LASTEXITCODE -ne 0) { throw "Database migration failed." }
npm.cmd run cf:deploy
```

## Verification

The additive migration passed against a populated local D1 fixture. ESLint returned zero errors, TypeScript passed, and Next.js and OpenNext built successfully. The 19 existing regression tests passed. The local messaging workflow passed cross-client isolation, concurrent WebSocket tabs, receipts, replies and reactions, attachment authorization and byte ranges, edit and deletion checks, reconnect recovery, and notification outbox and deep-link checks. Edge verified desktop admin and 390px client layouts and recorded, uploaded, and played a voice message with a simulated microphone. Physical devices and live push-provider delivery still require release verification.

After restricting the development proxy to `next dev`, the production build logged zero internal Durable Object or missing-class warnings. The packaged Wrangler preview invoked `MESSAGING_LIVE` in local Workerd and passed WebSocket origin and ticket checks, revoked-session closure, online and offline presence, typing, and reconnect recovery.

Run `tests/messaging-workflow.mjs` against an isolated Wrangler fixture prepared with `node tests/cloudflare-security.mjs --prepare` and provision a fixture administrator using `scripts/create-admin.ts`. Set `AXONILL_TEST_FIXTURE` to the fixture path, start its local Worker on port 8791, and set `AXONILL_CHAT_CRON=1` to check the notification queue and exact deep link. The script rejects configurations that declare production routes or an account ID.

On physical Android and iPhone devices, open the installed app, confirm readable layouts in both themes, record and play a voice message, then test delivery with the app closed on a device with push permission. Test access with separate client accounts, verify tapping an alert opens the intended conversation, and verify reconnecting recovers missed messages. Messages use the existing private storage and access controls. The system provides no end-to-end encryption.
