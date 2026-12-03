# Security monitoring

Security events use structured timestamps, severity, action names and internal actor IDs where relevant. Review authentication rejects, MFA changes, authorization denials, rate limits, Calendar errors, and push transport outcomes in Worker logs. WebSocket decisions and application logs provide separate evidence. Production retention, alert routing and access policies require dashboard review.

- Alert on sustained denied access and repeated authorization anomalies. Use volume and context to distinguish problems from occasional expired sessions.
- Correlate admin and financial events with the approved audit trail. Use internal references or the provider correlation ID when available. Keep email addresses, sensitive payloads, auth headers, recovery codes, and secrets out of diagnostic exports.
- Review alert access and retention with the operator. Record the first end-to-end alert delivery test and who received it. Follow the [incident response guide](INCIDENT_RESPONSE.md) for escalation.
