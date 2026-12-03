# Incident response

1. Record the alert time, Worker version, affected routes, approximate scope, and internal correlation references. Assign a responder and protect access to evidence. Collect sanitized logs and preserve database or object snapshots when authorized.
2. For a suspected account compromise, verify the account with an authorized operator. Revoke affected sessions and registered devices with approved tooling. For a credential exposure, identify the consuming services and coordinate an approved rotation. Keep credential values out of incident notes.
3. For suspected cross-client leakage, restrict the affected flow with the narrowest reviewed change. Check cache and storage rules before returning traffic. Preserve evidence and use synthetic identities to verify the fix.
4. For harmful uploads, restrict access to the object and preserve it in an authorized analysis environment. For provider compromise or outage, switch off the affected integration through the applicable approval process and check for missed or duplicate business operations.
5. Recover through the validated [backup and recovery process](BACKUP_AND_RECOVERY.md). Verify affected permissions, records, and integration replay behavior. Document timeline, impact, evidence, corrective actions, and follow-up owners.

Notify the business owner using the approved incident channels. Confirm legal or contractual notification obligations with the responsible team. Store only the information needed to investigate and recover.
