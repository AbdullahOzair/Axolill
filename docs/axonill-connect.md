# Axonill Connect

## Mobile push delivery

Message notifications previously skipped the entire account whenever one connected session was viewing the conversation. The push handler also required a live authenticated preview request before displaying any received notification. Either condition could keep an alert off a subscribed phone. Push delivery now operates per registered device. The encrypted payload carries the event ID, timestamp and display preferences. The service worker shows a generic alert even when a preview is unavailable, and any optional preview still requires authorization. Tapping an alert opens the protected destination through the existing login flow.

An outbound push previously called Workers fetch with `redirect: "error"`. Workerd throws a `TypeError` before sending that request, and the old dispatcher logged the exception as status `0`. The transport now uses `redirect: "manual"` and treats any redirect response as a permanent failure.

The Worker logs `connect_push_delivery` with the event type, delivery ID, attempt, stage, provider hostname, HTTP status and outcome. A null HTTP status indicates that no response arrived. Exception details and provider reasons are restricted to safe fields. `accepted` confirms that a Web Push provider accepted a request. Physical banner and Lock Screen display still depends on device settings and browser behavior. The authenticated settings endpoint verifies the Worker’s VAPID key pair and serves the same public key used for signing. Confirm the existing `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` bindings in the live Worker. Keep the existing key pair so installed subscriptions remain valid.

After an authorized release, reopen the installed app, accept the offered app update if displayed, and use **App Settings → Send test notification**. Use **Check test status** or **Refresh delivery status** if the provider has yet to respond. Verify a client message, staff reply, and new website lead with the app open, in the background, closed, and with the screen locked. Test two devices on the same account while the chat is open on desktop. On iPhone and iPad, launch Axonill Connect from its Home Screen icon and allow notifications from inside the app. Check Focus, banners, Lock Screen alerts, and sound in device settings. [WebKit Home Screen push documentation](https://webkit.org/blog/13878/)

The mobile push fix adds no D1 migration. Build with `npm.cmd run cf:build` and deploy with `npm.cmd run cf:deploy` after approval. If the target Worker has not yet received the earlier messaging schema, follow the messaging rollout guide before deployment.

The local Cloudflare Worker workflow covers message notifications in both directions, including a conversation open on another device, and scheduled reminder deduplication. The dispatch regression test encrypts real Web Push requests against a simulated provider to verify multiple device delivery and expired subscription cleanup. Production provider acceptance and physical-device alerts need release verification.

## Repository inventory

Axonill Connect runs inside Next.js 16.4.6 through OpenNext on the existing Cloudflare Worker. Better Auth, D1, Drizzle, R2, the current themes, and the public website are shared. The responsive client portal uses the dashboard and intake wizard from GitHub `main` at `8e29440` as its design baseline.

| Area | Existing implementation and Connect integration |
| --- | --- |
| Access | Administrator and client roles. The public team-member catalogue describes staff profiles. It has no login role or team permission model. |
| Client and admin portals | Existing admin business pages and a single responsive client dashboard. Connect adds mobile shortcuts, a project switcher, owned request history, and access to issued quotations. |
| Inquiries and intake | Public Leads & Conversions, legacy contact leads, and the existing client brief form. The notification transaction follows successful brief publication including optional attachments. |
| Quotations | Admin catalogue, templates, revisions, delivery, authenticated or external recipient verification, printable documents, and PDF generation use the existing quotation system. |
| Projects | Existing delivery stages, progress, milestones, and R2 files. Connect routes clients to the owned project and relevant item. |
| Billing | Existing invoices and quotation-linked receipts. Manual invoice status changes and actual receipt records produce distinct events. |
| Calendar | Current requests, Google Calendar and Meet confirmation, existing schedule changes, and cancellations. Reminder delivery uses the actual scheduled time. |
| Unavailable business modules | The current branch has no authenticated team workspace, private message threads, project change requests, project reports, payment-proof queue, or support ticket system. Connect keeps those menu items out. Future committed-event integrations include message received, change request submitted or decided, report published, payment proof reviewed, and support response. |

## Implementation checklist

- [x] Phase A added the manifest, role-based workspace entry, install controls, mobile navigation, public-asset cache, offline page, and opt-in updates.
- [x] Phase B added the persistent notification center, category and quiet-hour preferences, authorized deep links, Web Push, device management, and a test notification action.
- [x] Phase C connected implemented business events using D1 triggers. The triggering business write and notification are committed together. The client brief publishes after its uploads succeed.
- [x] Phase D added a Cloudflare Cron outbox, reminder deduplication, bounded delivery retries, invalid device cleanup, grouping, unread badges, and persistent cross-device read state.

## Files and storage

- Application entry and shell in `app/manifest.ts`, `app/workspace/page.tsx`, `app/layout.tsx`, and `components/connect/`.
- Signed-in routes in the client portal and admin dashboard include `alerts`, `connect-settings`, and notification destinations.
- Runtime and security in `public/connect-sw.js`, `public/connect-offline.html`, `connect-worker.ts`, and the `lib/connect-*` modules.
- Existing portal, lead intake, quotation response, and admin routes receive small integration changes. The schema and migration are in `lib/db/schema.ts` and `drizzle/0012_axonill_connect.sql`. Tests are in `tests/connect-push.test.ts` and `tests/connect-workflow.mjs`.
- Four new D1 tables cover notifications and outbox readiness, user preferences, session-bound devices, and individual delivery attempts. The migration also creates the business-event triggers. D1 deduplicates notification events per recipient and delivery jobs per device.
- No npm dependencies were added. Web Push uses Web Crypto P-256, HKDF, AES-GCM, and ES256. [Web Push encryption](https://www.rfc-editor.org/info/rfc8291/) · [VAPID](https://www.rfc-editor.org/info/rfc8292/)
- The supplied PNGs are retained byte-for-byte. Their actual dimensions are 192×193, 512×512, 513×512 (maskable), 181×181 (Apple), and 97×97 (badge). The logo artwork sits inside the safe area when visually inspected. A platform mask can crop the outer decoration. The legacy file stays available at `/apple-icon.png`, and the Home Screen metadata points to the supplied Apple icon.

## API and authorization

| Route | Purpose |
| --- | --- |
| `GET /api/connect` | Read the signed-in account’s inbox, filters, page cursor, or unread count. |
| `GET /api/connect/devices` | Read safe device metadata, preferences, and the public VAPID key. |
| `POST /api/connect` | Register or remove a device, save preferences, request a test, read, archive, or restore inbox records. |
| `GET /api/connect/push/:device/:id` | Validate the active session, device, notification ownership, category, and destination before returning display text to the service worker. |
| `GET /connect/open/:id` | Recheck ownership, then mark opened and redirect to a known internal destination. Preserves the opaque destination through sign-in. |
| `GET /api/connect-quotation/:id` | Download or preview an owned, issued quotation PDF. |
| `POST /api/connect-quotation/:id` | Record a response with the existing valid, unconsumed recipient verification code. |

Mutations use the existing session and origin guards. Only explicitly allowed provider hosts receive Web Push requests, and outbound redirects are blocked. Endpoints and cryptographic subscription keys are omitted from device responses and logs. Signing out invalidates the session-bound registration and clears displayed alerts and badges where supported. On a shared browser, enable push while signed in to the new account to reconcile the subscription.

## Cloudflare configuration and release

The existing Wrangler config now uses the custom Worker. It forwards application requests to OpenNext, serves the service worker with the correct scope and revalidation, and adds a one-minute Cron Trigger. Reminder generation runs every five minutes. Use the current D1, R2, and rate-limit bindings. [OpenNext Custom Worker](https://opennext.js.org/cloudflare/howtos/custom-worker) · [Cron Trigger configuration](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

In PowerShell from the repository:

```powershell
node scripts/generate-vapid.mjs
npm.cmd exec -- wrangler secret put NEXT_PUBLIC_VAPID_PUBLIC_KEY
npm.cmd exec -- wrangler secret put VAPID_PRIVATE_KEY
npm.cmd exec -- wrangler secret put VAPID_SUBJECT
```

Paste each generated key at its prompt. For the subject, use a real monitored `mailto:` address or an HTTPS contact URL. Keep the private key exclusively in Cloudflare secrets or the ignored local `.dev.vars` file. The public key is fetched at runtime from the signed-in settings API, so changing build-time public variables is unnecessary. Keep the key pair stable across releases. Changing it requires affected browsers to reconnect.

For local development, populate `.dev.vars` using `.dev.vars.example`, then run:

```powershell
npm.cmd run db:migrate:local
npm.cmd run cf:build
npm.cmd exec -- wrangler dev --local
```

For an authorized production release:

```powershell
npm.cmd run cf:build
if ($LASTEXITCODE -ne 0) { throw "Build failed." }
npm.cmd run db:migrate:remote
if ($LASTEXITCODE -ne 0) { throw "Database migration failed." }
npm.cmd run cf:deploy
```

In Cloudflare, confirm the intended Worker has the three VAPID values, the existing bindings, the HTTPS domain, and the deployed Cron Trigger. Wrangler registers the Cron Trigger from the repository config. Allow Cron changes time to propagate. Device delivery uses the browser push provider and requires working browser subscriptions and network connectivity.

## Installation and push smoke test

- Android Chrome. Sign in to the Client or Admin Portal, tap the download icon in the top header, and follow Chrome’s install prompt or instructions. [Chrome Android help](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid)
- iPhone or iPad. Open the portal in Safari and use **Share → Add to Home Screen**. Open the installed app and sign in before enabling push. [Safari on iPhone](https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/ios)
- Desktop Chrome or Edge. Choose **Install Axonill Connect** in the signed-in header or use the browser’s install icon. [Chrome desktop help](https://support.google.com/chrome/answer/9658361) · [Edge installation help](https://support.microsoft.com/en-us/edge/install-manage-or-uninstall-apps-in-microsoft-edge)
- From the profile dropdown, open **App Settings**, enter a device name, and choose **Enable on this browser**. Grant permission when asked. Use **Send test**, then refresh delivery status if needed. The header bell opens the notification center regardless of browser permission.
- Verify lock-screen text stays generic by default. Click a delivered alert, check the intended item, and try opening it as another account. Read an alert on one device and check the other device’s inbox.
- Start a form, test the update prompt, and verify the app refreshes only after you confirm. Simulate offline access to a workspace route and verify the reconnect message.
- Test the installed experience on physical Android and iPhone devices before public rollout. Browser support for install prompts, background delivery, sound, and app badges varies by browser, operating system, and local preferences.

## Verification and limitations

- The Next.js type check and OpenNext production build passed. ESLint exited successfully with 27 warnings and zero errors. All 18 unit and regression tests passed, including Web Push encryption, VAPID signatures, redirect and origin checks, quiet hours, and icon validation.
- The local D1 migration and packaged Worker integration tests passed. The workflow covered role redirects, inquiry and client brief publication, quotation acceptance with recipient verification, project progress and milestone approval, payment receipts, notification ownership, isolated devices and sessions, shared read state, logout, and duplicate reminder prevention.
- Desktop Chrome and Edge verified the manifest, service worker registration and public cache, mobile navigation, both themes, and no horizontal overflow at 1440px, 768px, and 390px. Both browsers showed the offline fallback when the local Worker was stopped. Edge also displayed a simulated, session-validated push notification, and Chrome verified the authorized push payload.
- Physical Android and iPhone installation, live Web Push delivery through browser providers, the user-confirmed update flow across two deployed versions, and connected Google Calendar scheduling still need release verification. Access to private project data requires a connection. Push sound and badges follow browser support. Delayed or suppressed push remains visible in the in-app inbox.

## Client portal mobile update

- `/portal` is the shared client dashboard for all devices. The request history uses the same request cards as the dashboard. `/portal/requests/new` opens the shared wizard and existing `/portal/book` links still open the scheduling calendar.
- `GET /api/portal/intake` uses the authenticated client’s request history and published attachments. Existing briefs without linked inquiry records use the stored lead status. Drafts now use account-specific browser storage. The earlier unscoped draft is left on the device and is excluded from automatic restore because its owner cannot be verified.
- Connect cache `v2` stores only the offline page and app icons. Activation removes older Connect cache versions, and portal documents and route data come from the network. Existing installations keep their manifest identity. Close all app windows or use **Refresh** on the update notice after saving work. If an installation stays on an old release, inspect the Worker asset and CDN rules for `/connect-sw.js` and `/portal`.
- The responsive dashboard was checked in Edge at 320, 375, 390, 768, 1024, and 1440px in both themes. A meeting request and the six-step project brief were submitted in the 320px browser. The local Edge profile updated from `v1` to `v2` after confirmation, removed its older Connect caches, and retained an unrelated test cache. The updated Worker showed the offline reconnect page when the local server stopped.
- The mobile update adds no database migration or npm dependency. Before releasing this checkout, integrate the mobile changes with GitHub `main` and reconcile the previously pending Connect migration with upstream’s `0012_unified_lead_pipeline.sql`. Keep both migrations and verify the combined schema in a local Cloudflare build first. Only the prior Connect feature requires its migration and VAPID configuration if this is its first production release.
