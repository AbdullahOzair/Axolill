# Security release checklist

| Gate | Current disposition |
| --- | --- |
| Entry-point coverage | Authored routes are classified. CI checks the inventory. Behavioral tests cover selected boundaries |
| Authentication and authorization | Local positive and denial coverage. Email-linked resource guards and an account suspension decision remain open |
| MFA and OAuth | Local admin MFA toggle modes verified. Operator enrollment and production activation pending. Live Google grant pending |
| Business logic | Calendar confirmation claim and retry verified locally. Live Calendar and financial staging checks pending |
| Dependency integrity | Latest npm audit identified zero high and critical advisories. Moderate esbuild exception remains documented |
| Cloudflare infrastructure | Private application headers checked locally. Public homepage reported 503 / 1102. Worker resource limits, zone, cache, security bindings and private R2 require account verification |
| Dynamic and physical-device testing | Authorized staging baseline, authenticated staging review, and real-device PWA tests pending |
| Operational security | Recovery and incident procedures present. Operator recovery objectives, scheduled backup and alert drills pending |

Release approval remains pending while required production and staging gates are open. Record the approving operator, environment, evidence, and any explicit risk acceptance.
