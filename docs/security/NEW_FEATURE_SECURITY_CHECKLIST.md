# New feature security checklist

- Identify public, authenticated, client-only, administrator-only, and integration entry points. Add each authored endpoint to the [route inventory](PROTECTED_ROUTES.md).
- Specify session eligibility, email or MFA requirements, roles, permissions, and resource ownership. Check ownership in the data query or mutation. Treat client-provided IDs as references.
- Define request schemas, body and file limits, pagination, abuse limits, and safe return destinations. Preserve private cache headers and avoid collecting unnecessary data.
- Decide what happens on retries, competing writes and partial failure. Use atomic guards where state is shared. Document migration, recovery and rollback impact.
- Record meaningful security events with internal identifiers and avoid sensitive payloads. Add local positive and negative tests for relevant roles, anonymous access and cross-client boundaries.
- Run `node scripts/check-access-inventory.mjs`, lint, TypeScript, tests, and the build appropriate to the change. Verify provider integrations and browser behavior in approved staging.
