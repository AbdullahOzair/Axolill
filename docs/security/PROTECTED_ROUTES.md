# Protected and public entry points

This document is the route inventory checked by `node scripts/check-access-inventory.mjs`. A classification is source-review evidence. See [the authorization matrix](AUTHORIZATION_MATRIX.md) for fixture coverage and gaps.

| Method | Route | Policy |
| --- | --- | --- |
| PATCH, DELETE | `/api/admin/creative-orbit/[id]` | Admin |
| GET, POST, PUT, PATCH | `/api/admin/creative-orbit` | Admin |
| GET | `/api/admin/google-calendar/callback` | Admin + signed, expiring OAuth state and browser cookie |
| GET | `/api/admin/google-calendar/connect` | Admin + cross-site navigation check |
| GET, DELETE | `/api/admin/google-calendar` | Admin |
| POST | `/api/admin/inquiries/[id]/convert` | Admin + inquiry state/version |
| POST | `/api/admin/inquiries/[id]/meeting` | Admin + inquiry state and configured Calendar connection |
| GET, PATCH | `/api/admin/inquiries/[id]` | Admin |
| GET | `/api/admin/inquiries/analytics` | Admin |
| GET | `/api/admin/inquiries` | Admin, including exports |
| GET, PATCH | `/api/admin/inquiries/settings` | Admin |
| GET, PATCH | `/api/admin/leads/[id]` | Admin |
| GET | `/api/admin/quotations/[id]/pdf` | Admin |
| GET, PATCH, POST | `/api/admin/quotations/[id]` | Admin + action-specific state and version |
| GET | `/api/admin/quotations/analytics` | Admin |
| POST | `/api/admin/quotations/config` | Admin |
| GET | `/api/admin/quotations/options` | Admin |
| GET, POST | `/api/admin/quotations` | Admin |
| GET, POST | `/api/auth/[...all]` | Public auth entry. Better Auth enforces operation-specific session, OAuth, or challenge requirements. Selected actions rate-limited. MFA management restricted to admin |
| GET | `/api/clients` | Admin |
| GET, POST | `/api/connect/[[...path]]` | Session + owner. Staff-only event filters. Preview and delivery-status routes require the corresponding device session. Mutations rate-limited |
| GET, POST | `/api/connect-quotation/[id]` | Client + quotation ownership and visibility. Response requires recipient proof and rate limit |
| POST | `/api/contact` | Public with origin, body limit, and rate limit |
| GET | `/api/contact` | Admin |
| GET | `/api/creative-orbit` | Public, published assets |
| GET | `/api/inquiries/availability` | Public booking metadata |
| POST | `/api/inquiries/events` | Public anonymous analytics with origin, event schema, and rate limit |
| POST | `/api/inquiries` | Public inquiry with origin, request validation, idempotency, and rate limit |
| GET | `/api/inquiries/services` | Public, eligible services |
| GET | `/api/invoices/[id]` | Admin or parent-project owner |
| PATCH, DELETE | `/api/invoices/[id]` | Admin + quotation-linked terms and status checks |
| GET | `/api/invoices` | Admin or project-scoped list |
| POST | `/api/invoices` | Admin |
| GET | `/api/media/[...key]` | Public CMS raster assets, admin for lead files with record check |
| POST | `/api/media` | Admin + file validation |
| PATCH | `/api/meetings/[id]` | Admin confirmation/decline or owner acknowledgment |
| POST | `/api/meetings/google` | Admin + selected client and project checks |
| POST | `/api/meetings/request` | Session + request rate limit |
| GET | `/api/meetings` | Admin or client-owned list |
| POST | `/api/meetings` | Signed Cal.com webhook. Email-to-account linkage requires follow-up |
| GET, POST | `/api/messages/[[...path]]` | Session + operation-specific membership, author, or role checks and write rate limits |
| GET, POST | `/api/portal/intake` | Client + owned requests. Submission rate and attachment limits |
| GET | `/api/portfolio` | Public published items, admin drafts |
| POST | `/api/portfolio` | Admin |
| PATCH, DELETE | `/api/portfolio/[id]` | Admin |
| GET, DELETE | `/api/projects/[id]/files/[fileId]` | Admin or project owner read. Admin delete. File scoped to project |
| GET, POST | `/api/projects/[id]/files` | Admin or project owner. Uploads rate-limited |
| PATCH, DELETE | `/api/projects/[id]/milestones/[milestoneId]` | Admin or owner making a valid review transition. Admin delete |
| GET, POST | `/api/projects/[id]/milestones` | Admin or project owner read. Admin create |
| GET | `/api/projects/[id]` | Admin or owner |
| PATCH, DELETE | `/api/projects/[id]` | Admin |
| GET | `/api/projects` | Admin or client-owned list |
| POST | `/api/projects` | Admin |
| GET | `/api/quotations/share/[token]/pdf` | Expiring, revocable quotation link and rate limit |
| GET, POST | `/api/quotations/share/[token]` | Expiring, revocable quotation link and rate limit. Recipient proof for response |
| GET | `/api/services` | Public published items, admin drafts |
| POST | `/api/services` | Admin |
| PATCH, DELETE | `/api/services/[id]` | Admin |
| GET | `/api/team` | Public published items, admin drafts |
| POST | `/api/team` | Admin |
| PATCH, DELETE | `/api/team/[id]` | Admin |
| GET | `/api/technologies` | Public published items, admin drafts |
| POST | `/api/technologies` | Admin |
| GET | `/api/technologies/[id]` | Public published item, admin drafts |
| PATCH, DELETE | `/api/technologies/[id]` | Admin |
| GET | `/api/testimonials` | Public published items, admin drafts |
| POST | `/api/testimonials` | Admin |
| PATCH, DELETE | `/api/testimonials/[id]` | Admin |
| GET | `/connect/open/[id]` | Session + notification ownership and destination authorization |
| WORKER | `/api/messages/socket` | Same origin, signed session ticket, live session and role checks |
| SCHEDULED | `connect-worker.ts` | Cloudflare Cron, Worker bindings |
| DURABLE | `lib/messaging-durable-object.ts` | Internal namespace, session rechecks and conversation ownership |

## Pages and metadata

| Method | Route | Policy |
| --- | --- | --- |
| PAGE | `/` | Public |
| PAGE | `/login` | Public |
| PAGE | `/signup` | Public |
| PAGE | `/portfolio/[slug]` | Public published portfolio |
| PAGE | `/quotation/[token]` | Expiring, revocable quotation link |
| PAGE | `/workspace` | Session for role routing. No private resource response |
| PAGE | `/portal` | Client |
| PAGE | `/portal/requests` | Client + owned intake |
| PAGE | `/portal/requests/new` | Client |
| PAGE | `/portal/alerts` | Client + owned notices |
| PAGE | `/portal/book` | Client |
| PAGE | `/portal/connect-settings` | Client + owned devices |
| PAGE | `/portal/messages` | Client + conversation ownership |
| PAGE | `/portal/quotations` | Client + issued quotations |
| PAGE | `/portal/quotations/[id]` | Client + issued quotation ownership |
| PAGE | `/admin/login` | Public sign-in page |
| PAGE | `/admin/enroll-mfa` | Admin enrollment session, no dashboard privilege |
| PAGE | `/admin` | Admin |
| PAGE | `/admin/alerts` | Admin + owned notices |
| PAGE | `/admin/clients` | Admin |
| PAGE | `/admin/connect-settings` | Admin + owned devices |
| PAGE | `/admin/content/creative-orbit` | Admin |
| PAGE | `/admin/content/portfolio` | Admin |
| PAGE | `/admin/content/services` | Admin |
| PAGE | `/admin/content/team` | Admin |
| PAGE | `/admin/content/technologies` | Admin |
| PAGE | `/admin/content/testimonials` | Admin |
| PAGE | `/admin/conversions` | Admin |
| PAGE | `/admin/leads` | Admin |
| PAGE | `/admin/meetings` | Admin |
| PAGE | `/admin/messages` | Admin |
| PAGE | `/admin/projects` | Admin |
| PAGE | `/admin/quotations/[[...section]]` | Admin |
| PAGE | `/admin/settings/calendar` | Admin |
| PAGE | `/admin/settings/security` | Admin |
| METADATA | `/manifest.webmanifest` | Public PWA metadata |
| STATIC | `/connect-sw.js` | Public service worker script with revalidation |

Framework-generated HEAD and OPTIONS handling, static marketing assets, and Next.js internal asset routes follow the corresponding platform defaults. The inventory does not treat these as authored API methods.

For a source file with a new server action, add an `ACTION` entry keyed by that file path. List each action's policy and relevant tests in the policy cell.
