# Axonill Cloudflare CPU review

## Production findings

Cloudflare returned HTTP 503 with error 1102 during the earlier incident checks. The supplied production logs explicitly reported CPU-limit failures. The live trace captured the following successful invocations on deployment `ac3244e2-5b81-4c56-9eb8-8b3aaa032563`.

| Invocation | CPU | Wall time |
| --- | ---: | ---: |
| Homepage `GET /` | 827 ms | 870 ms |
| Login `GET /login` | 223 ms | 235 ms |
| Portfolio `GET /api/portfolio` | 180 ms | 473 ms |
| Scheduled trigger | 3 ms | 880 ms |

Each row is one sample. The trace captured no failed invocation, so its route, event type, function and deployment version remain unverified. The homepage is a priority because the trace shows substantial CPU use and the source confirms a request-time rendering dependency. The scheduled sample spent most of its elapsed time outside CPU execution. A busy scheduled run may have a different profile. Cloudflare tracks CPU separately from elapsed time spent waiting on D1, R2 and network responses. [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

## Changes and workload

| Area | Before | After |
| --- | --- | --- |
| Homepage | The Contact section used `connection()` and read orbit settings and images from D1 during the homepage render | The Next.js manifest confirms that `/` is prerendered. The orbit loads from its existing API when the site hydrates |
| Public CMS | The public site used five routes that also check session and draft access. Each visit queried D1 | Dedicated cookie-free published reads for those five collections and the orbit. Shared cache hits bypass Next and D1, and concurrent reads on the same client share a request |
| Images | Eligible `next/image` instances generated optimizer URLs. The Worker had no `IMAGES` binding | New pages use original asset URLs. Uploaded portfolio and orbit images retain their existing dimensions, source and quality |
| Login | Navigation could prefetch login and signup. Successful email login could run a route navigation and a refresh | Targeted auth links skip prefetch. Successful login uses one document navigation to the validated destination, including booking callbacks |
| Sessions | Multiple mounted user menus could request the session concurrently | Overlapping lookups share one request. Successful auth mutations invalidate the pending lookup |
| Chat outbox | A full 25-message backlog could make 51 D1 calls, including the initial fetch, recipient queries and write batches | Two D1 calls for the same batch. The transactional write preserves recipients, mute settings, deletion checks and unique notification keys |
| Reminders | Every five minutes, eligible records could be reconsidered even after notification | The existing unique recipient/event index filters repeat candidates. The earliest 50 due records per reminder type are processed per scan |
| Workspace notifications | Four fallback polls per visible minute, even with a connected WebSocket | One reconciliation poll per minute on a healthy connection, with immediate live updates and the original 15-second polling while disconnected |

The one-minute trigger still retries push and recovers unsent chat notifications. Changing its cadence would increase recovery latency. Push processing already batches 50 notifications and limits each claim to eight deliveries. An unusual reminder backlog above 50 per type drains across successive five-minute scans. The service worker already revalidates its script and excludes private data from application caches. Workspace polling stops when the tab is hidden and ends after an unauthorized response.

The CMS cache accepts only exact GET URLs ending in `?scope=published` on the six allowlisted routes. Cache misses use a request stripped of cookies and other caller headers. Draft-aware reads and private routes retain their previous authorization and cache headers. The new published responses use a 15-second browser TTL and a 30-second shared TTL. Cloudflare maintains Cache API entries per data center, so first visits to a cold location still do the D1 work. [Cloudflare Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)

In one packaged Workerd run, all six endpoints returned a cache hit on the second read. Five endpoints took 76–87 ms on the first read and 31–43 ms on repeat. Portfolio, the first endpoint requested, took 1,021 ms and then 45 ms. These are local wall times from one run and should be compared separately from production CPU.

Images use direct delivery to avoid adding a Cloudflare Images binding and transformation billing. Large uploads can still consume more bandwidth on small screens. Legacy clients can continue to request old optimizer URLs until they load the new app. [OpenNext image optimization](https://opennext.js.org/cloudflare/howtos/image)

The homepage's copy and CTA are present in the prerendered HTML. The orbit is enhanced after hydration, so the Contact section can grow when images arrive on a slow connection. Private portal queries, WebSocket session checks, and admin analytics still run behind their existing permissions. Admin analytics issues eight parallel aggregates, and push delivery performs encryption per claimed device. Those paths remain candidates for profiling if invocation traces identify them.

## Files

- Worker and images: `connect-worker.ts`, `next.config.ts`.
- CMS and homepage: `lib/published-cms.ts`, `lib/cms-api.ts`, `lib/use-api.ts`, `app/api/{creative-orbit,testimonials}/route.ts`, and `components/sections/{contact,portfolio,services,team,technologies,testimonials}.tsx`.
- Authentication and navigation: `lib/auth-client.ts`, `components/auth/{auth-form,admin-login-form}.tsx`, `components/user-menu.tsx`, and `components/portal/portal-header.tsx`.
- Notifications: `components/connect/{runtime,messaging-live}.tsx`, `lib/connect-worker.ts`, and `lib/messaging-notices.ts`.
- Regression coverage: `tests/cloudflare-security.mjs` and `tests/connect-dispatch.test.mjs`.

## Verification

- TypeScript checking, the Next.js production build, and OpenNext packaging completed successfully.
- The unit suite passed 29 tests, including notification recipient isolation, mute and delete checks, bounded processing and reminder deduplication.
- The access inventory verified 97 authored route methods and 40 page, metadata, static and Worker entries. The isolated security workflow verified 77 protected API methods and confirmed that an admin session can see drafts on the original CMS endpoint while the shared endpoint only returns published rows.
- Local Workerd workflows passed for inquiry submission, admin analytics, quotations, WebSocket authentication and reconnection, message isolation, notification scheduling, and PWA scope and preferences. Google OAuth and Calendar state rejection and Cal.com webhook verification were exercised locally. Real Google Calendar writes and delivery to a physical push device remain production or staging checks.
- Headless Edge recorded one homepage session lookup with zero automatic login prefetch or image optimizer requests. The 390px client workspace recorded one initial WebSocket ticket and one initial notification reconciliation.
- ESLint completed with zero errors and 27 existing warnings. The packaged Worker also emitted the existing duplicate `options` warning from the generated dependency bundle.

## Cloudflare follow-up

These performance changes require no new bindings, secrets, migrations, cron settings or CPU limits. The checkout also contains earlier security work with its own migration and rollout requirements.

After the next approved staging deployment, compare cold and warm homepage and CMS invocations against the production trace. Group CPU p50, p95 and p99 and resource-limit errors by Worker version and event type. Include login, messaging, the busiest scheduled minutes and asset delivery. Capture the route and version of any 1102 that recurs. If the current logs omit those fields, use live tail or enable sampled invocation logs for the affected version after reviewing log volume and privacy. [Cloudflare Workers metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/)

The published Workers Free CPU limit is 10 ms and the observed successful production routes used substantially more. Check the active Workers plan and configured CPU limit in the account before deciding whether a change is needed. There is no verified post-change production CPU or 1102 rate yet.
