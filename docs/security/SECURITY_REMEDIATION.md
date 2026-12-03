# Security remediation

The initial evidence and affected routes are in [SECURITY_AUDIT.md](SECURITY_AUDIT.md). This pass preserved the existing roles, public pages, Worker bindings, D1 schema and user workflows.

| Finding | Disposition |
| --- | --- |
| AX-01 | Added an independent burst limit to WebSocket view events before database work. Existing session revalidation, conversation membership checks and typing behavior remain in place. |
| AX-02 | Added the existing Cloudflare distributed rate limiter to authorized project uploads before multipart parsing, keyed by user and action. This permits five upload requests per minute on the current binding. The parser enforces one file per upload. The size limit, file formats and download behavior remain as before. |
| AX-03 | Implemented for client-request confirmation. A persistent, atomic claim keeps concurrent requests from issuing separate Google events. Retrying uses the original organizer, Calendar connection, time, and Google event ID. Live Google Calendar verification is still required. |
| AX-04 | Enforced blocked plugins, same-origin base URLs and no embedding. These directives preserve the site’s outbound embeds. Script and style policy remains report-only while inline framework bootstrapping and third-party integrations are validated. Admin pages now explicitly send private no-store response headers. |
| AX-05 | Added CI workflows for installation, code and type checks, regression tests, the packaged Worker build, dependency auditing, redacted Git history scanning and static security analysis. Added a manually triggered passive baseline for an authorized staging deployment. |

OpenNext Cloudflare and shadcn received compatible patch releases. The lockfile resolves a patched `cross-spawn`. Overrides constrain Miniflare's `ws` and the OpenNext minifier's `terser` dependencies to fixed compatible releases. The lockfile records OpenNext AWS's optional `diff` peer transitively. No direct `diff` dependency was added.

Security log entries now include timestamps and severity. User-scoped rate-limit events include the authenticated account identifier so administrators can correlate repeated denials. Raw requests, file contents and credentials stay out of these events.

The Drizzle loader's older `esbuild` still has a moderate upstream advisory. The registry proposes a breaking Drizzle Kit change. Evaluate alternatives with migration generation and back-to-back schema comparisons before changing that toolchain. Keep the existing development server on a trusted interface.

No credential rotation, production database changes, destructive testing, legacy deletion, deploy or push were performed. Migration `0014_calendar_confirmation_admin_mfa.sql` adds a Calendar confirmation claim and a flag that records successful MFA on each admin session.

## Calendar and administrator MFA rollout

1. Apply the migration in the intended staging environment before releasing the Worker. Test with two administrators confirming the same requested meeting and with retry after an interrupted confirmation. During retries, keep the original organizer’s Google Calendar connection. If that connection was replaced, reconcile the outstanding event on the original calendar before clearing or repairing the claim.
2. Keep `ADMIN_MFA_REQUIRED` set to `"false"` in `wrangler.jsonc` while administrators enroll from **Settings → Security**. Have each administrator verify an authenticator login and retain unused recovery codes. Keep the CLI recovery procedure available to an authorized operator.
3. Set `ADMIN_MFA_REQUIRED` to `"true"` for the enforcement release. Password-only sessions lose admin access. Unenrolled administrators can only use the enrollment flow. An enrolled administrator with an older session must sign in with an authenticator or a recovery code. The security screen prevents disabling MFA during enforcement. Existing admin WebSocket sessions also recheck MFA eligibility.
4. For an approved production release, apply the migration before deploying the Worker. No new credentials are required.

```powershell
npm.cmd run cf:build
if ($LASTEXITCODE -ne 0) { throw "Build failed" }
npm.cmd run db:migrate:remote
if ($LASTEXITCODE -ne 0) { throw "Migration failed" }
npm.cmd run cf:deploy
```

See [Cloudflare setup](CLOUDFLARE_SECURITY_SETUP.md) for other controls that require account access.

## Advanced verification follow-up

- Added the current role to Connect notification reads, unread counts and mutations. Staff notices and their counts stay protected after an account becomes a client.
- Added a CI inventory check for authored API methods, pages, Worker entry points and server actions. This checks explicit classification. Behavioral coverage comes from the local regression suites.
- The Cal.com and quotation email-linking findings affect client onboarding, booking visibility and quotation access. Proposed changes and approval requirements are in the [risk register](SECURITY_RISK_REGISTER.md).
- Retained the existing authentication policy and Cloudflare settings while gathering local, synthetic and ordinary public-response evidence. [Production verification](PRODUCTION_VERIFICATION.md)

## Changed files

- `app/api/projects/[id]/files/route.ts` and `lib/rate-limit.ts` for upload limits and rate-limit attribution.
- `lib/messaging-durable-object.ts` for bounded socket view traffic.
- `lib/http-security.ts` and `next.config.ts` for structured security events, baseline CSP and admin cache controls.
- `package.json` and `package-lock.json` for compatible supply-chain fixes.
- `tests/cloudflare-security.mjs` for packaged-header, private-download and upload-limit verification.
- `.github/workflows/security.yml` and `.github/workflows/security-staging.yml` for CI.
- The five reports and operator guides in `docs/security/`.

