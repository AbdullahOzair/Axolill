# Authentication architecture

Better Auth creates server-validated sessions in D1 through Drizzle. `lib/auth.ts` exposes the normal application session view. `lib/api.ts` checks session, role, and request origin for protected mutations. Protected pages also use their server layouts. The enrollment-only session reader is limited to routing and MFA setup. WebSocket setup uses a short-lived signed ticket and a live account and session check in the account Durable Object.

Password sessions expire after seven days with an update age of one day. Cookie caching is disabled. Secure cookie configuration follows the canonical HTTPS auth origin. OAuth and Calendar access use separate provider flows. Google sign-in rejects unverified Google identities and administrator social sign-in. Calendar consent validates a signed state tied to the administrator and their browser.

Admin MFA is implemented and tested locally in optional and mandatory modes. The existing `ADMIN_MFA_REQUIRED` setting remains off for rollout while admins enroll and confirm recovery. When enabled, server guards require a verified second factor for administrator access, including existing sockets. Client login uses the existing policy.

Universal email verification, a separate idle timeout, passkeys, recent-auth checks on business actions and a suspended-account model are product decisions. Each would change access or require a secure recovery workflow. The email-linking issues in the risk register need narrower attention even if universal email verification stays optional.
