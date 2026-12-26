# Clinical and medication safety review

26 December 2026. **This is an engineering review by the developers, not a clinical safety
assessment.** A qualified clinician and pharmacist must review the workflows before real use.

## Controls with automated tests

| Hazard                                         | Control                                                                     | Test file in `apps/api/test`                    |
| ---------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------- |
| A dose given twice                             | One record per scheduled dose, also under concurrent requests; request keys | `medication.int.test.ts`                        |
| Supply continues after a stop or query         | Pharmacy verification before dispensing; queries stop supply                | `medication.int.test.ts`                        |
| Known allergy or duplicate prescribed          | Refused; prescriptions change only by amendment                             | `medication.int.test.ts`                        |
| As-needed overuse                              | Limits on as-needed doses; everything stops when residency ends             | `medication.int.test.ts`                        |
| Stock goes negative                            | Ledger that cannot go below zero                                            | `medication.int.test.ts`                        |
| Clinical entry silently changed                | Signed records are amended, never altered; history kept                     | `clinical.int.test.ts`                          |
| "No allergies" confused with "not asked"       | Recorded as different states                                                | `clinical.int.test.ts`                          |
| Results or escalations ignored                 | Acknowledgement and review required                                         | `clinical.int.test.ts`                          |
| Care recorded twice, or for the wrong day      | One entry per slot; date limits; report locks at midnight                   | `care.int.test.ts`, `daily-reports.int.test.ts` |
| Offline entry sent twice or after access ended | Idempotency key; permission rechecked                                       | `care.int.test.ts`                              |
| Care plan approved by its own writer           | Optional second reviewer                                                    | `care.int.test.ts`                              |
| Isolation between organizations and roles      | Cross-organization and role refusals                                        | each module's tests                             |

## Hazards that remain

- Allergy and diet warnings compare names only. There is no drug interaction or cross-sensitivity
  data.
- No controlled-drug register or witness signature: the rules depend on the jurisdiction.
- Alert timing defaults are not clinical guidance; clinical alerts stay off until approved.
- Alerts and emergencies reach people only inside the application and by push or email. They are
  not a nurse-call or emergency system.
- Offline drafts are not visible to colleagues until sent: another person may repeat the care.
- Paper fallback procedures for outages are the operator's to write.

## Before clinical use

Sign-off by a clinician and a pharmacist, local medication policy checked against the workflow,
staff training, and a supervised trial with fictional data on the devices staff will use.
