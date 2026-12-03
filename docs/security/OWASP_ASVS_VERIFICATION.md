# OWASP ASVS verification

Baseline **OWASP ASVS 5.0.0 Level 2**, including Level 1 requirements. The [requirement register](OWASP_ASVS_REQUIREMENTS.csv) records all 253 Level 1 and Level 2 identifiers from the official English index, requirement topics, candidate Axonill evidence, and next checks. Rows marked for independent verification still need an applicability and evidence review. A topic label refers to the source section and is not a complete statement of the requirement.

The register uses the English 5.0.0 source blob `184cf3b04a8fe1809dbed8b6e73be7a6fbaf8689`. Current dispositions are 227 requiring independent review, 21 partially verified, two requiring manual verification, one unimplemented, and two vulnerable.

The strongest local evidence covers server-side roles and tenancy, protected files, authenticated WebSockets, session revocation and MFA rollout. Two email-based ownership paths remain open. Production TLS, cache and storage policies need account access. Staging OAuth, Google Calendar and physical-device results remain outstanding. No row is marked fully verified on the strength of scanners.

Prioritize operation-level authorization, mandatory policy rollout for administrators, independent review of financial approvals and state transitions, sensitive file access, and restoration evidence before assessing higher assurance. The inventory and fixture results provide traceable evidence. [Route inventory](PROTECTED_ROUTES.md) · [Authorization matrix](AUTHORIZATION_MATRIX.md) · [Local tests](SECURITY_TEST_RESULTS.md) · [Official OWASP ASVS project](https://owasp.org/www-project-application-security-verification-standard/)
