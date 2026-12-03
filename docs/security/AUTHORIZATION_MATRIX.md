# Axonill authorization matrix

The [entry-point inventory](PROTECTED_ROUTES.md) enumerates authored methods and identifies where each access policy applies. This matrix records the relevant ownership boundary and available evidence. An inventory entry is a source classification, not an executed test.

| Resource | Owner or permission | Local evidence | Remaining |
| --- | --- | --- | --- |
| Private projects and progress | Project client reads. Administrator writes | Two clients exercise list and detail isolation. Existing Connect fixture exercises administrator progress updates | Per-operation response-field review and production cache isolation |
| Milestones | Project client can review an awaiting milestone. Administrator manages it | Other client denied. Owner approval and Connect notifications exercised | Full concurrent review and live staging |
| Files and attachments | Project owner or administrator downloads. Lead files require administrator. Message files require conversation membership | Private attachment headers, non-owner denial, size/type rules and read access in existing fixtures | Private R2 deployment settings, malware policy, and physical-device download flows |
| Invoices, receipts and quotations | Project owner reads bills. Issued quotes scoped to recipient. Recipient code required for decisions. Administrator writes financial records | Two-client invoice tests. Existing quote, receipt and PDF workflows exercise owner and non-owner cases | Email-based quota linking risk in the risk register. Live financial and export review |
| Meetings | Owner can list and acknowledge. Administrator confirms. Webhook uses HMAC | Two-client isolation, Calendar claim fixture, wrong signature rejection | Verified mailbox policy for automatic Cal.com linkage and live Google confirmation |
| Conversation and WebSocket | Account-specific socket. Conversation membership and sender permissions | Signed upgrade, revoked sessions, two client threads, file, edit, delete, presence and reconnect fixtures | Physical devices, suspension design, and production binding checks |
| Notifications and push devices | Current user and current device session where required. Staff notices require present admin role | Connect fixture exercises owner/isolation, deep links, preferences and logout. Targeted staff-only policy source check applies to feed, badge, and mutations | Provider delivery and physical devices |
| Intake and exports | Client owns intake. Administrator reads leads, analytics and exports | Existing inquiry and Connect fixtures exercise two client accounts, filtered exports and admin actions | Production consent settings and retention |
| CMS, administrator settings and OAuth | Public reads published content. Admin uses private functions. OAuth callback uses validated state | CMS draft checks, basic admin access and local OAuth redirect/state checks | Live Calendar grant, policy review for especially sensitive admin actions |
| Unsupported modules | No independent restricted-staff role, suspension workflow, support tickets or reports identified | Source inventory | Define permissions and add tests before adding a module |

Unless an operation has its own proof requirement, clients sign in with their existing session. Google identity requires the verified identity returned by Google. The app has no universal password-account email-verification requirement. Admin MFA enforcement follows the existing rollout switch.
