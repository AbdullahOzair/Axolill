# Production verification

Application tests run on isolated Worker, D1, R2 and Durable Object state with synthetic identities. See [test results](SECURITY_TEST_RESULTS.md) for exact results. Production dashboard settings are still unverified. Request authorized read-only access to verify the items below.

On December 3, 2026, two ordinary HTTPS requests to the public homepage returned HTTP 503. The sampled error body reported Cloudflare code 1102. The public service worker URL returned HTTP 200. The production availability gate is open until the Worker invocation error is investigated and the homepage passes a smoke check. Open **Workers & Pages → axonill → Metrics → Errors → Invocation statuses**. Compare exceeded CPU and exceeded memory outcomes with the failed requests. Use Observability to record the active deployment and relevant invocation details. [Cloudflare error 1102](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1102/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

| Control | Verification |
| --- | --- |
| TLS and hostname policy | Verify HTTPS redirection, minimum TLS, applicable SSL mode and planned HSTS policy in the zone. Confirm OAuth callback URLs and alternative Worker hostname policy |
| CDN cache and R2 | Compare two separate synthetic accounts in staging. Check private responses and source maps. Inspect the actual zone rules and R2 public access configuration |
| Worker environment | Confirm intended version and bindings, secret names and runtime health without pulling secret values. Verify the configured Cron and live provider acceptance |
| WAF and bot controls | Use monitor or preview mode with live-compatible tests first. Auth challenges, booking webhooks, Calendar callbacks and socket upgrades may be affected |
| Authorized staging baseline | Configure a synthetic-data staging origin in the existing workflow. Run the passive baseline there. Review any alerts and separately verify authenticated client/admin pages |
| Physical PWA | Check Android Chrome, installed Android, Safari, installed iOS, and desktop. Check sign-out and account switch, revocation, offline data, stale deep links, and a registered device receiving push |
| Operational gates | Obtain recovery drill evidence, review monitoring access, and sign off production settings and the deploy/rollback sequence |

Use the [Cloudflare setup guide](CLOUDFLARE_SECURITY_SETUP.md) for dashboard steps. Complete the [release checklist](SECURITY_RELEASE_CHECKLIST.md) before production approval. [OWASP ZAP passive baseline](https://www.zaproxy.org/docs/docker/baseline-scan/)
