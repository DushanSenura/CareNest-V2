# Acceptance checklist (brief §77)

Statuses: Verified (automated or performed checks), Partly, Not verified, Not met. Last reviewed
at the end of Phase 20.

| Criterion                                      | Status       | Evidence or gap                                                   |
| ---------------------------------------------- | ------------ | ----------------------------------------------------------------- |
| Version 1 functionality retained or migrated   | Partly       | No migration from the original installation exists                |
| All twenty roles have working portals          | Verified     | Browser tests sign in each role and open every page               |
| Permissions enforced by the backend            | Verified     | Role matrices per module; every route swept                       |
| Tenant isolation                               | Verified     | Cross-tenant tests per module                                     |
| Core modules persist real data                 | Verified     | Integration tests against PostgreSQL                              |
| No browser-local demonstration records         | Verified     | Only theme and layout preferences are stored                      |
| Navigation points to working, authorized pages | Verified     | Page sweep                                                        |
| Resident workflows                             | Verified     |                                                                   |
| Room and bed conflicts prevented               | Verified     | Database constraints                                              |
| Clinical documentation secure and versioned    | Verified     | Not clinically reviewed                                           |
| Medication safety controls                     | Partly       | Name-based allergy check only; not reviewed by a pharmacist       |
| Accurate inventory balances                    | Verified     | Database triggers                                                 |
| Auditable payroll and finance                  | Verified     | Not reviewed by an accountant                                     |
| Payment transactions verified                  | Partly       | Webhook handling tested with a stand-in; no gateway               |
| Family access respects consent                 | Verified     |                                                                   |
| Confidential files private                     | Verified     | No malware scanning                                               |
| Permission-aware reporting                     | Verified     |                                                                   |
| Persistent, protected audit events             | Verified     |                                                                   |
| Approved login design                          | Verified     |                                                                   |
| Demonstration interface removed                | Verified     |                                                                   |
| Approved dashboard design applied              | Not verified | No reference mock-up was received                                 |
| Desktop, tablet and mobile                     | Partly       | All pages at 320 px and desktop; four home pages at fifteen sizes |
| Installation on supported platforms            | Partly       | Chromium only; not on real iOS or Android devices                 |
| Safe, clear offline behaviour                  | Verified     | Online only                                                       |
| Light, dark and system themes                  | Verified     |                                                                   |
| Accessible, consistent animation               | Partly       | Reduced motion checked                                            |
| Automated tests pass                           | Verified     | Locally; CI has not run these changes                             |
| Critical security defects resolved             | Not verified | No independent security review or penetration test                |
| Deployment documentation                       | Verified     | Container stack run locally; not on a public server               |
| Backup restoration verified                    | Verified     | Database restore check; off-server copy is the operator's task    |
| Optional integrations report real availability | Verified     |                                                                   |
| No simulated integration presented as working  | Verified     |                                                                   |
| Clinical AI needs human review                 | Verified     | With a stand-in; no provider                                      |

## Performance

One developer machine, one request at a time, 5,000 residents and 100,000 care records:

| Request               | Median | Slowest of 15 |
| --------------------- | ------ | ------------- |
| Resident list         | 18 ms  | 39 ms         |
| Resident search       | 25 ms  | 30 ms         |
| Home summary          | 17 ms  | 30 ms         |
| Care report, 30 days  | 143 ms | 173 ms        |
| Census report         | 22 ms  | 60 ms         |
| Audit log             | 10 ms  | 18 ms         |
| Notification counts   | 9 ms   | 30 ms         |
| Care resident choices | 27 ms  | 34 ms         |

Repeat with `PERFORMANCE=1` and `test/performance`. This is **not a load test**: concurrent use,
slow networks, page load times and bundle sizes have not been measured. Reports total their rows
in memory, so very large periods will slow down.

## Before any real data

The brief requires, and this project has **not** had: independent security review, clinical
workflow and medication safety review, privacy and compliance assessment, accounting and payroll
rule review, and testing with real users and devices.
