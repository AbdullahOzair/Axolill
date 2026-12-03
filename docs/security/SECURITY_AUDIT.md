# Axonill security audit

Reviewed December 3, 2026 against source commit `3d9164a`. The review covered the Next.js route tree, access-control helpers, Cloudflare Worker and Durable Object entry points, D1 schema and migrations, R2 storage, public and protected components, integration adapters, service worker, npm lockfile, and reachable Git history. Initial conclusions below reflect the source before remediation. Production account settings and real customer data were outside this review. The OWASP ASVS Level 2 and API Security Top 10 informed the review. This report records targeted verification and does not establish ASVS conformance.

## Confirmed application findings

| ID and severity | Evidence and impact | Remediation, verification, and compatibility |
| --- | --- | --- |
| AX-01 Medium · CWE-400, API4 | [MessagingLive](../../lib/messaging-durable-object.ts#L48) exempts view events from throttling. Session and conversation lookups can run repeatedly for those events even when the socket is already bound to an account. | Bound the rate of view lookups independently from ping and typing. Verify the existing authenticated messaging workflow, including conversation switches, presence, and session revocation. |
| AX-02 Medium · CWE-770, API4 | [Project file upload](../../app/api/projects/%5Bid%5D/files/route.ts#L49) bounds payload bytes and verifies project ownership. It has no per-user rate limit and parses multipart data before storing files to R2. Repeated uploads consume Worker memory and storage operations. | Use the existing Cloudflare limiter before multipart parsing. Keep the file size and supported content unchanged. Verify ordinary owned uploads and rate-limit behavior in isolation. |
| AX-03 Medium · CWE-362 | [Meeting confirmation](../../app/api/meetings/%5Bid%5D/route.ts#L87) checks the requested state, creates an external calendar event, then writes by ID. Concurrent staff confirmations can create multiple calendar events while retaining only one event ID. | Use an atomic claim and explicit reconciliation of external side effects. Verify competing confirmations with a synthetic calendar integration. A persistent claim and live Calendar behavior require a separately approved design. |
| AX-04 Low · CWE-693, API8 | [Next.js headers](../../next.config.ts#L25) send a report-only CSP. The browser receives security headers, while the reported policy cannot enforce script or object restrictions. [Theme bootstrap](../../components/theme-provider.tsx#L94) and third-party embeds need compatibility checks before enforcing script restrictions. | Enforce a small baseline for framing, plugins, and base tags while retaining report-only script directives. Verify the packaged headers and preserve existing embeds and WebSocket traffic. |
| AX-05 Low · CWE-1104 | The repository has no GitHub Actions security checks. Advisory review, secret scanning, static analysis, and production-build verification currently rely on manual execution. | Add least-privilege checks without deployment credentials. Verify workflow syntax locally and check the first GitHub Actions run after the change is pushed. |

## Lockfile advisories

The npm audit reported 17 affected package records, which include dependency-chain records. It identified seven distinct advisories in six packages. Severity in this table comes from the registry. These findings apply to installed tooling paths. Reachability in the deployed Worker was not established.

| ID and severity | Dependency and evidence | Remediation and verification |
| --- | --- | --- |
| AX-D01 Critical | `cross-spawn`, regular-expression resource exhaustion in development and build tooling. [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) | Refresh the compatible dependency resolution and rerun install, audit, lint, and builds. |
| AX-D02 High | `ws` via Miniflare and Wrangler. [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) | Verify a compatible upgrade of the Wrangler dependency chain using local Worker and WebSocket tests. |
| AX-D03 Moderate | Old `esbuild` bundled for the Drizzle configuration loader. [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99) | Registry proposes a breaking Drizzle Kit change. Keep the finding open pending approval and schema-tool verification. |
| AX-D04 Moderate | `glob` in the OpenNext build dependency chain. [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c) | Evaluate the compatible OpenNext patch with full builds. |
| AX-D05 Moderate | `minimatch` in transitive tooling. [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | Update compatible tooling and re-audit. |
| AX-D06 Moderate | A second `minimatch` advisory in transitive tooling. [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | Update compatible tooling and re-audit. |
| AX-D07 Moderate | `terser` in the build chain. [GHSA-6jpm-p5cq-9q44](https://github.com/advisories/GHSA-6jpm-p5cq-9q44) | Evaluate the compatible OpenNext update with full builds. |

## Control review

| Area | Assessment | Repository evidence and remaining checks |
| --- | --- | --- |
| Injection and request handling | Secure in reviewed query paths. Partially implemented input limits. | ORM predicates and D1 parameters at inspected query boundaries. Zod and shared streamed body limits protect JSON and multipart. The inline theme bootstrap is static. Public analytics accepts bounded client-reported events by design. |
| Authentication and authorization | Partially implemented | Better Auth uses server sessions, protected role fields, secure cookies under HTTPS, origin checks, and Cloudflare rate limits. Project, invoice, quotation, meeting, file and messaging reads have ownership gates. Admin TOTP is opt-in. Client email verification, reset delivery, and mandatory admin MFA need a product rollout and recovery plan. Restricted staff is not applicable to the current admin/client role model. |
| Secrets and Git history | Reviewed with limited signature coverage | Workspace-only env files are ignored. Scoped Git signature and environment path history checks found one historical example placeholder and no confirmed credential. Broad Gitleaks coverage and production binding access policies still need verification. No value is recorded here. |
| Configuration and caching | Partially implemented | Private APIs return private no-store responses. PWA caches a public allowlist and uses network access for private data. CSP enforcement was partial. Actual edge cache overrides, HSTS, WAF, bot protections, alternative Worker host policy and R2 public access require dashboard verification. |
| APIs and availability | Partially implemented | Admin writes use server role and origin gates. Public inquiry, contact, booking and auth routes have Cloudflare rate controls. Large project uploads and socket view events require additional limits. Unbounded admin-style lists and chart ranges should be profiled against realistic synthetic data before introducing pagination changes. |
| D1 and finance | Partially implemented | D1 uses SQLite constraints and server-side authorization in place of native RLS. Quotation totals are computed server-side. Receipt and quote state guards are present. Meeting side effects need concurrency protection. Backup and recovery require manual verification. |
| Files | Partially implemented | CMS media uses image allowlists and basic signature checks. Private project files are streamed as downloads with no-store and ownership checks. Messaging uses separate attachment checks. Project attachments still accept general file formats. An extension policy and malware review need agreement on supported client deliverables. |
| Messaging | Partially implemented | Origin, signed short-lived tickets, session rechecks, and account-specific Durable Objects provide isolation. Conversation membership is checked before view and typing operations. Per-socket view throttling is incomplete. |
| PWA and Web Push | Secure in reviewed app paths. Requires device verification. | Service worker caches public assets only. Subscription ownership is session-scoped. Push transport validates providers, rejects redirects, and encrypts a minimal envelope. Deep links recheck resource authorization. Live VAPID configuration and physical banners require release checks. |
| Google and third parties | Partially implemented | OAuth state is signed, time-limited, browser-bound and admin-bound. Calendar tokens are encrypted at rest. Calendar PKCE and external idempotency need separate validation. A real Google connection was outside the isolated review. |
| Privacy and logging | Partially implemented | Analytics consent controls and generic private push previews are present. Sensitive handlers avoid dumping raw provider or database errors. Confirm production log access, log retention, customer retention, and account-deletion procedures with the operator. |
| Supply chain | Vulnerable | Registry audit findings listed above. No CI checks at baseline. |

Sources and implementation references include the [OWASP ASVS](https://asvs.owasp.org/), [OWASP API Security Top 10](https://api-security.owasp.org/), [Cloudflare cache rules](https://developers.cloudflare.com/cache/how-to/cache-rules/settings/), and [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).

## Advanced verification follow-up

The follow-up identified two open high-severity application authorization findings involving email-only account association, along with one low-severity notification-visibility gap addressed in code. The live homepage additionally reported an operational availability issue. The existing Calendar confirmation claim, migration 0014 and MFA rollout switch were retained. See the [risk register](SECURITY_RISK_REGISTER.md), [entry-point inventory](PROTECTED_ROUTES.md), and [production verification](PRODUCTION_VERIFICATION.md) for current evidence and approval requirements.

## API inventory

Direct call markers identify the source checks. Delegated handlers can enforce additional controls.

| Route | HTTP methods | Direct access and rate markers |
| --- | --- | --- |
| `/api/admin/creative-orbit/[id]` | PATCH, DELETE | requireAdmin |
| `/api/admin/creative-orbit` | GET, POST, PUT, PATCH | requireAdmin |
| `/api/admin/google-calendar/callback` | GET | requireAdmin |
| `/api/admin/google-calendar/connect` | GET | requireAdmin |
| `/api/admin/google-calendar` | GET, DELETE | requireAdmin |
| `/api/admin/inquiries/[id]/convert` | POST | requireAdmin |
| `/api/admin/inquiries/[id]/meeting` | POST | requireAdmin |
| `/api/admin/inquiries/[id]` | GET, PATCH | requireAdmin |
| `/api/admin/inquiries/analytics` | GET | requireAdmin |
| `/api/admin/inquiries` | GET | requireAdmin |
| `/api/admin/inquiries/settings` | GET, PATCH | requireAdmin |
| `/api/admin/leads/[id]` | GET, PATCH | requireAdmin |
| `/api/admin/quotations/[id]/pdf` | GET | requireAdmin |
| `/api/admin/quotations/[id]` | GET, PATCH, POST | requireAdmin |
| `/api/admin/quotations/analytics` | GET | requireAdmin |
| `/api/admin/quotations/config` | POST | requireAdmin |
| `/api/admin/quotations/options` | GET | requireAdmin |
| `/api/admin/quotations` | GET, POST | requireAdmin |
| `/api/auth/[...all]` | GET, POST | limitEndpoint, requireAdmin |
| `/api/clients` | GET | requireAdmin |
| `/api/connect-quotation/[id]` | GET, POST | limitEndpoint |
| `/api/connect/[[...path]]` | GET, POST | getServerSession, requireSession |
| `/api/contact` | POST, GET | limitEndpoint, requireAdmin |
| `/api/creative-orbit` | GET |  |
| `/api/inquiries/availability` |  |  |
| `/api/inquiries/events` | POST | allowPublicInquiry |
| `/api/inquiries` | POST | allowPublicInquiry |
| `/api/inquiries/services` | GET |  |
| `/api/invoices/[id]` | GET, PATCH, DELETE | loadProject, requireAdmin, requireSession |
| `/api/invoices` | GET, POST | loadProject, requireAdmin, requireSession |
| `/api/media/[...key]` | GET | requireAdmin |
| `/api/media` | POST | requireAdmin |
| `/api/meetings/[id]` | PATCH | requireSession |
| `/api/meetings/google` | POST | requireAdmin |
| `/api/meetings/request` | POST | limitEndpoint, requireSession |
| `/api/meetings` | POST, GET | requireSession |
| `/api/messages/[[...path]]` | GET, POST | getServerSession, requireSession |
| `/api/portal/intake` | GET, POST | limitEndpoint |
| `/api/portfolio/[id]` |  |  |
| `/api/portfolio` |  |  |
| `/api/projects/[id]/files/[fileId]` | GET, DELETE | loadProject, requireAdmin, requireSession |
| `/api/projects/[id]/files` | GET, POST | loadProject, requireSession |
| `/api/projects/[id]/milestones/[milestoneId]` | PATCH, DELETE | loadProject, requireAdmin, requireSession |
| `/api/projects/[id]/milestones` | GET, POST | loadProject, requireAdmin, requireSession |
| `/api/projects/[id]` | GET, PATCH, DELETE | loadProject, requireAdmin, requireSession |
| `/api/projects` | GET, POST | requireAdmin, requireSession |
| `/api/quotations/share/[token]/pdf` | GET | limitEndpoint, lookupQuotationShare |
| `/api/quotations/share/[token]` | GET, POST | limitEndpoint, lookupQuotationShare |
| `/api/services/[id]` |  |  |
| `/api/services` |  |  |
| `/api/team/[id]` |  |  |
| `/api/team` |  |  |
| `/api/technologies/[id]` | GET | getServerSession |
| `/api/technologies` |  |  |
| `/api/testimonials/[id]` | PATCH, DELETE | requireAdmin |
| `/api/testimonials` | GET, POST | getServerSession, requireAdmin |
