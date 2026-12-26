# Remaining requirements

What is still missing against the brief, checked on 26 December 2026. "Not started" means no model,
route or page was found for it. Items already built are not listed; see the
[feature matrix](feature-matrix.md).

## Can be built without further decisions

| #   | Requirement                                                        | Status    |
| --- | ------------------------------------------------------------------ | --------- |
| 1   | Platform subscription invoices: online payment                     | Manual    |
| 2   | General feature flags; master-data screens; webhook configuration  | Not built |
| 3   | Recruitment (not in the phase list)                                | Not built |
| 4   | Attachments for supplier invoices                                  | Not built |
| 5   | Shared data table; facility selectors beyond 100                   | Not built |
| 6   | Dashboard caching; load testing on a production-like server        | Not done  |
| 7   | Accessibility evaluation with assistive technology and real people | Not done  |
| 8   | Branch in saved and scheduled reports                              | Not built |

## Need your decision

| Requirement                            | Question                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| Controlled-drug register and witnesses | Which jurisdiction's rules?                                                    |
| Invoice taxes                          | Which jurisdiction, and who validates the rates?                               |
| Approved hours and pay                 | Should a pay run count only approved attendance? It counts all recorded hours. |
| Task escalation timing                 | Overdue tasks are raised once, the day after the due date. Is that right?      |
| Late arrival grace period              | Is any lateness allowed before it counts? Every whole minute is reported.      |
| Document retention                     | How long is each category kept, and what happens then?                         |
| Payment gateway                        | Which provider and merchant account?                                           |
| AI provider                            | Which provider, and may any resident data be sent to it?                       |
| Licence                                | Under which terms is the code released?                                        |

## Blocked on something outside the repository

- Payment, AI, video, laboratory, wearable and calendar connections: providers and credentials.
- Medication interaction and cross-sensitivity checks: a validated clinical data source.
- Approved CareNest logo and Super Admin dashboard mock-up.

## Needed before real resident data or payments

Qualified clinical and medication safety review, privacy and regulatory assessment, independent
security review, payroll and accounting review, backup and recovery rehearsal with an off-site
copy, and testing on real devices and screen readers.
