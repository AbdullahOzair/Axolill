# Cloudflare security setup

Make these changes in the intended Axonill account and verify them on an isolated staging deployment before applying them to production. The audit made no dashboard or production changes.

1. Open **Workers & Pages → Axonill → Settings → Domains & Routes**. Verify the custom domain, and decide whether the alternate Workers hostname and preview URLs need public access. Review live Worker versions and bindings. The production and staging Workers should use separate D1 databases, R2 buckets, secrets and OAuth callback URLs.
2. Open **Caching → Cache Rules** for the zone. Create a bypass rule with the expression below and **Cache eligibility → Bypass cache**. Place it so higher-priority rules cannot re-enable caching for these endpoints. Confirm that shared caches never return one signed-in user's response to a different user. Public immutable CMS media retains its intended asset cache policy.
3. Open **SSL/TLS → Edge Certificates**. Verify HTTPS redirection and HTTPS-only production auth cookies. Test every relevant hostname before enabling HSTS or extending it to subdomains. Enable DNSSEC through **DNS → Settings** after confirming the registrar supports the required records.
4. Open **Security → Security rules**. Review managed WAF rules and distributed rate limits where available. Start with monitoring around public inquiry and sign-in requests. Keep OAuth callbacks, external integration callbacks, and WebSocket upgrades in the test plan. The app already applies Cloudflare Worker limits to inbound requests.
5. Open the R2 bucket's **Settings** and verify public development URLs and any public custom domains are disabled for the mixed-use bucket. The Worker should remain the authorized path to private objects. Review D1 and R2 permissions for the deployment identity.
6. Review **Workers & Pages → Axonill → Settings → Variables and Secrets**. Use secret bindings for auth, Google OAuth, Calendar encryption, webhook and VAPID private material. Review access to Worker logs and disable accidental request body or header collection. The VAPID public key and Google client ID are public identifiers.
7. Record D1 Time Travel retention and carry out a recovery drill against a disposable database. Keep any export encrypted and access-controlled. Review R2 backup and retention separately. Keep restore commands out of production automation until someone verifies the target.
8. In GitHub, configure the `staging-security` environment with reviewer approval and an `AXONILL_STAGING_URL` variable for an isolated HTTPS origin. Use synthetic data. Run **Staging passive security baseline** from Actions. The workflow excludes known production hosts.

```text
(
  http.request.uri.path eq "/admin" or starts_with(http.request.uri.path, "/admin/") or
  http.request.uri.path eq "/portal" or starts_with(http.request.uri.path, "/portal/") or
  http.request.uri.path eq "/workspace" or starts_with(http.request.uri.path, "/connect/") or
  starts_with(http.request.uri.path, "/quotation/") or
  (
    starts_with(http.request.uri.path, "/api/") and
    not starts_with(http.request.uri.path, "/api/media/cms/")
  )
)
```

Verify private routes through separate signed-in browser profiles. Check that `Cache-Control` contains `private, no-store` and that Cloudflare does not report a shared cache hit. Confirm the service worker remains revalidatable at `/connect-sw.js`.

[Cloudflare Cache Rules](https://developers.cloudflare.com/cache/how-to/cache-rules/settings/) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) · [OWASP ZAP baseline](https://www.zaproxy.org/docs/docker/baseline-scan/)
