# Remaining requirements

What is still missing against the brief, checked on 25 December 2026. "Not started" means no model,
route or page was found for it. Items already built are not listed; see the
[feature matrix](feature-matrix.md).

## Can be built without further decisions

In proposed order: security controls first, then whole missing features, then extensions.

| #   | Requirement                                                      | Status              |
| --- | ---------------------------------------------------------------- | ------------------- |
| 1   | Support centre: tickets, categories, replies, help and FAQ       | Built               |
| 2   | Purchase quotations and supplier returns                         | Built               |
| 3   | Supplier categories, products, contracts, documents, performance | Not started         |
| 4   | Platform subscription invoices and payment records               | Not started         |
| 5   | Feature flags; storage limit enforcement                         | Not started         |
| 6   | Recruitment (not in the Phase 11 list)                           | Not started         |
| 7   | Resident photographs; document previews                          | Not started         |
| 8   | Notifications for activities and transport                       | Partly              |
| 9   | Attachments for supplier invoices, expenses and asset documents  | Not started         |
| 10  | Backup schedules in the application and failure alerts           | Run by the operator |
| 11  | Shared data table and tabs; facility selectors beyond 100        | Not started         |
| 12  | Performance under concurrent load; accessibility evaluation      | Not measured        |

## Need your decision

| Requirement                            | Question                                                                         |
| -------------------------------------- | -------------------------------------------------------------------------------- |
| Second reviewer for care plans         | Required for every organization, or a setting? Who may review?                   |
| Offline care recording                 | May resident data be stored on a device, for how long, and who accepts the risk? |
| Controlled-drug register and witnesses | Which jurisdiction's rules?                                                      |
| Invoice taxes                          | Which jurisdiction, and who validates the rates?                                 |
| Approved hours and pay                 | Should a pay run count only approved attendance? It counts all recorded hours.   |
| Task escalation timing                 | Overdue tasks are raised once, the day after the due date. Is that right?        |
| Late arrival grace period              | Is any lateness allowed before it counts? Every whole minute is reported.        |
| Document retention                     | How long is each category kept, and what happens then?                           |
| Payment gateway                        | Which provider and merchant account?                                             |
| AI provider                            | Which provider, and may any resident data be sent to it?                         |
| Licence                                | Under which terms is the code released?                                          |

## Blocked on something outside the repository

- Payment, AI, video, laboratory, wearable and calendar connections: providers and credentials.
- Medication interaction and cross-sensitivity checks: a validated clinical data source.
- Malware scanning: a scanning service to install and operate.
- Approved CareNest logo and Super Admin dashboard mock-up.

## Needed before real resident data or payments

Qualified clinical and medication safety review, privacy and regulatory assessment, independent
security review, payroll and accounting review, backup and recovery rehearsal with an off-site
copy, and testing on real devices and screen readers.
