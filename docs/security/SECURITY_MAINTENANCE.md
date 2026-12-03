# Axonill security maintenance

- Require the Security and production build workflow for pull requests into `main`. Its dependency job fails on high and critical npm advisories. Review moderate advisories separately and assign an owner and a review date.
- Review npm and transitive overrides during dependency updates. Remove an override when the upstream dependency picks up the fix. Verify installs and Worker builds in the same Node.js release family used by deployment.
- Run the isolated Worker workflows after changing auth, D1 ownership, payments, files, notifications, or messaging. Use synthetic users and separate Worker bindings. Preserve tests for signed-out, owner, non-owner, and administrator behavior.
- Validate Google OAuth, Calendar consent, Meet creation, mobile push and background notifications on staging after integration changes. Review admin MFA enrollment and recovery before requiring it. Agree on client email verification and secure account recovery before enabling enforcement.
- Check Git history and new branches with redacted Gitleaks output. If a real credential is found, record its identifier and affected service privately, request rotation approval, and follow the provider's incident response steps. No confirmed credential was found in this audit.
- Periodically review Cloudflare access, log retention, secret usage, D1 recovery and R2 public-access settings. Run passive staging scans after significant changes to headers and third-party embeds.
- Verify Calendar confirmation recovery and the administrator MFA rollout on staging. Review the Drizzle Kit dependency advisory, project attachment policy, and script CSP before claiming ASVS Level 2 coverage.
- Record business-approved retention for project documents, private messages, financial records, security logs, analytics, and backups. Review consent and data-export procedures with each data owner. Use an approved retention schedule before introducing automated deletion.
- Produce a local CycloneDX package inventory with `npm.cmd sbom --sbom-format cyclonedx` when reviewing a dependency change. Keep private application inventories in approved release storage.
