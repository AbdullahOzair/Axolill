# Security test results

## Dependency and repository scans

- Initial npm audit identified seven distinct advisories in 17 affected package records. The final audit identified one distinct moderate esbuild advisory in four affected dependency records. The production-only npm audit reports the same advisory. The lockfile marks the Drizzle Kit chain as optional in the production dependency graph. The audit shows no remaining high or critical advisory.
- Gitleaks 8.30.0 scanned 33 commits with redaction and reported no leaks. A targeted history check found only a known example placeholder.
- Semgrep 1.188.0 scanned 291 files using 77 applicable OWASP rules and reported zero findings. It reported a partial parse in `lib/db/schema.ts`, which leaves those statements outside the scan coverage.
- Actionlint validated both GitHub Actions workflows. The workflows require a branch push or GitHub dispatch before their hosted runs are observable.

## Local checks

- A clean `npm ci` completed with Node.js 22.18.0 and npm 10.9.2. The lockfile validation accepted the transitive OpenNext `diff` peer.
- ESLint exited with zero errors and 27 warnings. TypeScript exited with no errors.
- All 25 automated tests passed, covering input handling, redirects, Google Calendar token encryption, quotation logic, Web Push, and service worker behavior.
- The Next.js and OpenNext builds completed. The generated public asset tree contained no source-map files. Wrangler preview emitted the existing duplicate `options` key warning from bundled dependency code.
- Five packaged Worker workflows passed on isolated D1, R2, and Durable Object state. The security workflow exercised signed-out and cross-client access, admin permissions, MFA enrollment and revocation, CSRF, private downloads, one-file upload validation and HTTP 429, Google OAuth redirect and state rejection, and Cal.com signature handling. The inquiry, quotation, messaging, and Connect workflows covered the existing business paths, including local WebSocket authorization, tenancy, and scheduled notification deduplication. The quotation, messaging, and Connect suites passed after preparing their synthetic administrator fixture.

## Release validation

Run the passive ZAP baseline only on an operator-authorized staging origin with synthetic data. Verify Google OAuth, live Calendar consent and meeting creation, Cloudflare zone and cache rules, native mobile push with registered devices, and Cloudflare recovery settings during an approved staging or release check.

This test record does not establish OWASP certification. See [the audit](SECURITY_AUDIT.md) and [Cloudflare setup](CLOUDFLARE_SECURITY_SETUP.md).

## Calendar and administrator MFA follow-up

- All 27 automated tests passed. The added tests check exclusive Calendar claims, stable retry context, and MFA enforcement for existing WebSocket sessions.
- A simulated Google transport reproduced a lost response and a retry returning HTTP 409. The retry used the original event ID and recovered it with a GET. Live Calendar confirmation remains a staging check.
- The Next.js and OpenNext builds completed. TypeScript and ESLint exited successfully. ESLint reported 27 existing warnings.
- The packaged Worker applied migration 0014 to synthetic D1 data. Both MFA rollout modes passed their integration checks. Mandatory mode verified enrollment, old-session and API denial, recovery-code sign-in, and disable protection. Optional mode passed the existing security and CLI recovery workflow.

## Advanced security verification

| Check | Result and scope |
| --- | --- |
| `node scripts/check-access-inventory.mjs` | Classified 97 authored HTTP route methods and 40 page, metadata, static and Worker entries. Actionlint passed the workflow definitions |
| Local access checks | Signed-out requests rejected across 77 inventory-derived protected API methods plus the mixed media route. Two-client tests passed for projects, milestones, invoices, files and meetings. A synthetic admin demotion hid retained staff notifications and their unread badge counts. Authenticated coverage is still incomplete across all operations |
| `node --import tsx --test` on the test files | 27 passed, including expiry and revoked WebSocket session checks |
| Isolated Workerd workflows | Mandatory and optional MFA, inquiries, quotations, messaging and Connect passed. The first combined business run reused a fixture password rotated by the recovery test. Rerunning with freshly provisioned synthetic credentials passed quotation, messaging and Connect |
| ESLint and TypeScript | Zero errors. ESLint reported 27 existing warnings. See the classification below |
| `npm.cmd run cf:build` | Final Next.js and OpenNext build passed. The public asset tree had zero source maps. A literal search of the packaged server files found no `@esbuild-kit/` references |
| Semgrep 1.188.0 | 77 applicable rules ran on 294 files. Zero findings and zero parser errors after converting the schema's inline type reference to a type-only import |
| Drizzle migration metadata | `drizzle-kit check` passed. The parser change is type-only |
| Gitleaks 8.30.0 | Scanned 33 commits across reachable history with redaction. No leaks reported |
| `npm audit --json` and `npm audit --omit=dev --json` | Zero critical and high advisory records. The same one moderate esbuild advisory affected four dependency-chain records in both reports |
| `npm sbom --sbom-format cyclonedx` | Generated CycloneDX 1.5 inventory with 797 component entries at `.wrangler/security-advanced/axonill.cdx.json` |
| Recovery drills | Synthetic SQLite backup reopened with integrity and foreign-key checks passing. A local Wrangler R2 object restored to separate state matched the source SHA-256 hash |
| Public availability | Two homepage HTTPS requests returned 503, with code 1102 sampled. The public service worker returned 200 |

### ESLint warning review

| Count | Classification and conclusion |
| --- | --- |
| 16 | State updates in effects. Reliability and rendering performance review. The warnings alone establish no authentication bypass |
| 5 | Unused declarations. Maintainability |
| 3 | Full browser navigation to same-origin destinations. Two are fixed logout paths. The notification destination is an internal path built with a validated event ID |
| 1 | Component creation during render. Rendering reliability and performance |
| 1 | Impure render. Rendering consistency |
| 1 | Ref access during render. Rendering reliability |

Staging authentication, the passive ZAP run, live Calendar, physical devices, production restore, and Cloudflare control-plane checks require separate access or authorization. See the [production verification guide](PRODUCTION_VERIFICATION.md).
