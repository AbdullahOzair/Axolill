# Backup and recovery

Inventory D1, private R2 objects, Worker configuration, migration history, and the credentials or encryption keys needed to restore service. Keep encrypted exports and recovery access separate from ordinary application Workers. Use D1 Time Travel for point-in-time recovery where the production backend supports it. Keep encrypted R2 exports or retained versions under a separately scoped, access-controlled recovery policy.

1. Record the incident start time, acceptable restore point, active Worker version, schema version, and the D1 bookmark. Check Time Travel retention against the account plan. Capture affected R2 object counts and checksums.
2. In a disposable environment, apply the checked-in schema for the target version. Restore a synthetic export and its corresponding objects. Check row counts, foreign keys, object checksums, authorization and an ordinary business workflow. Measure backup age and elapsed restore time.
3. Document an approved production restore plan, including expected data loss. Preserve an incident snapshot before an authorized restoration. Recover D1 and R2 consistently so records and attachments match.
4. Revalidate client isolation, revoked sessions, sign-in and MFA, financial records, and temporary integration connections before reopening traffic. Evaluate whether sessions or subscriptions restored from backup need revocation.
5. For an app-only failure, first evaluate Workers version rollback. Check schema compatibility first, particularly with migration 0014. Retain additive database changes if the prior Worker can read them safely.

RPO and RTO remain pending business approval. A synthetic local drill can prove the restore procedure mechanics only. Production backup configuration, retention, and recovery objectives require operator evidence. [Cloudflare D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

The local drill restored an isolated SQLite snapshot containing the migration schema and a synthetic owner record. Integrity and foreign-key checks passed. A separate local Wrangler R2 drill restored a synthetic object into an independent persistence directory and verified its checksum. D1 Time Travel and the production R2 retention policy require a separate recovery drill.
