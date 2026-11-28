# Development roadmap

| Phase | Scope                                         | Status                                            |
| ----- | --------------------------------------------- | ------------------------------------------------- |
| 1     | Project foundation                            | Verified; CI and source control open              |
| 2     | Authentication, access control, organizations | Verified for twenty roles; approval workflow open |
| 3     | Design system and application shell           | Verified; see open items                          |
| 4     | Super Admin portal                            | Verified for the pages built; see open items      |
| 5     | Admin, facility and branch management         | Verified; see open items                          |
| 6     | Residents and admissions                      | Verified; see open items                          |
| 7     | Rooms and beds                                | Verified; see open items                          |
| 8     | Care plans and daily care                     | Verified; see open items                          |
| 9     | Clinical and health                           | Verified; see open items                          |
| 10    | Medication and pharmacy                       | Verified; see open items                          |
| 11    | Staff, HR and payroll                         | Not started — next                                |
| 12    | Tasks, shifts and appointments                | Not started                                       |
| 13    | Meals, nutrition and kitchen                  | Not started                                       |
| 14    | Activities, visitors and transportation       | Not started                                       |
| 15    | Inventory, procurement and maintenance        | Not started                                       |
| 16    | Finance, billing and payments                 | Not started                                       |
| 17    | Communication and family portal               | Not started                                       |
| 18    | Reporting, security and audit management      | Not started                                       |
| 19    | PWA, AI and integrations                      | Not started                                       |
| 20    | Testing, optimisation and deployment          | Not started                                       |

## Open items carried forward

| Item                                                                   | Needed by                     |
| ---------------------------------------------------------------------- | ----------------------------- |
| Put the project under Git and run CI                                   | now                           |
| Super Admin dashboard mock-up                                          | whenever available            |
| Approved CareNest logo file                                            | whenever available            |
| Review grants of the roles not yet given portals                       | Phases 11–17                  |
| Second-person approval of privileged role changes                      | unscheduled                   |
| Shared data table, tabs and charts                                     | Data table: when first needed |
| Facility selectors beyond 100 entries                                  | Phase 18                      |
| Malware scanning of uploaded files                                     | before real data              |
| Billing from room rates                                                | Phase 16                      |
| Second reviewer for care plan approval                                 | decision                      |
| Clinical review of safety rules by a qualified person                  | before real data              |
| Interaction and cross-sensitivity checking (needs a data source)       | decision                      |
| Alerts for overdue doses, escalations, emergencies and abnormal vitals | Phase 17                      |
| Controlled-drug register and witnessed administration                  | decision                      |
| Purchase requests and supplier records for pharmacy                    | Phase 15                      |
| Barcode checking of resident and medicine                              | unscheduled                   |
| Appointments for clinicians and therapists                             | Phase 12                      |
| Laboratory and telemedicine integration                                | Phase 19                      |
| Attachments on operational incidents without a resident                | Phase 18                      |
| Offline care recording                                                 | Phase 19                      |
| Overdue care alerts and notifications                                  | Phase 17                      |
| Maintenance work orders for beds and rooms                             | Phase 15                      |
| Document retention rules and previews                                  | Phase 18                      |
| Resident profile photographs                                           | unscheduled                   |
| Facility archival and branding, regional settings                      | Phase 18                      |
| Platform invoices, feature flags, backup management                    | Phase 16–20                   |
| Platform analytics and scheduled reports                               | Phase 18                      |
| Support requests and help center                                       | Phase 17                      |
| Resident and storage limits enforced                                   | Storage: Phase 18             |
| Notification and message controls in the top bar                       | Phase 17                      |
| “Install application” and help entries in the account menu             | Phase 19                      |

## Phase completion

Each phase ends with the protocol in §71 of the brief: tests, lint, type checks, both layouts,
documentation and known issues.
