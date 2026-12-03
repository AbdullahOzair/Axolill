<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Security requirements

When adding an entry point, document its access policy in [Protected routes](docs/security/PROTECTED_ROUTES.md) and run `node scripts/check-access-inventory.mjs`. Define authentication, roles, resource ownership, validation, abuse limits, sensitive data handling, session and MFA requirements, and security logging. Add an isolated regression that exercises authorized access and relevant denials. Treat frontend controls as presentation and enforce access on the server. Preserve client isolation and use synthetic records in testing.

Follow [the new-feature checklist](docs/security/NEW_FEATURE_SECURITY_CHECKLIST.md) and [the release checklist](docs/security/SECURITY_RELEASE_CHECKLIST.md). Require explicit approval for production mutations, database migrations on deployed environments, and mandatory production MFA activation.
