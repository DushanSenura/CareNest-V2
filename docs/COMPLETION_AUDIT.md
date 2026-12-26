# Completion audit

Audit of the workspace on 24 December 2026, branch `feature/care-platform-v2.1`, including
uncommitted work. It checks the "complete the system" brief against the source code and against
test runs made on that day.

## Headline findings

1. **The brief's baseline is out of date.** It describes Phases 1–10 as built and Phases 11–20 as
   remaining. All twenty phases have database models, API routes, pages and tests in this
   repository. The remaining work is a set of specific gaps, listed in
   [remaining requirements](REMAINING_REQUIREMENTS.md). Nothing needs rebuilding.
2. **The README does not report Phase 3.** It already described all twenty phases.
3. **The test suites did not pass as found**, although format, lint, types, unit tests and build
   did. See below.
4. **A separation-of-duties gap** existed in the uncommitted access-control work. Fixed.
5. **Not production ready.** No clinical, pharmacy, accounting, security or privacy review has
   been done.

## Test results

| Check                   | As found                | After the audit fixes and additions |
| ----------------------- | ----------------------- | ----------------------------------- |
| `pnpm check`            | Passed (1 lint warning) | Passed                              |
| `pnpm test:integration` | 179 passed, 446 failed  | 642 passed, 1 skipped               |
| `pnpm test:e2e`         | 301 passed, 17 failed   | 323 passed, 0 failed, 77 skipped    |

The "after" column is from 25 December 2026. Runs in between showed three further problems, all in
tests and all fixed: a new test facility sorted ahead of the one the dashboard preview opens, a
facility list that changed while another test was choosing from it, and an audit search that
relied on its entry being among the last five.

Environment: Windows 11, Node 26.12.1 (the project recommends 24), pnpm 10.15.1, Docker Desktop,
browser tests in Microsoft Edge. CI on GitHub was not checked.

### Causes and fixes

| Failure                                 | Cause                                                                                        | Fix                                                            |
| --------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 446 integration tests                   | Test sign-ins share one address, so the 300-per-minute route limit carried across test files | Each test app clears the test database's rate-limit counters   |
| 16 browser tests (menu of eight roles)  | Expected menus predated "Saved reports", "Access control" and the Caregiver change           | Expectations updated                                           |
| 1 browser test (mobile registration)    | `Saved …` also matched the "Saved reports" link                                              | Locator matches the saved time                                 |
| Found by review: forbidden payroll pair | Changing or resetting a **role** did not recheck members who had changes of their own        | Members are rechecked in the same transaction; two tests added |

No product limit or assertion was relaxed. The pay gap was narrow: it needed a platform
administrator to hand administrators one half of the pair first, and payroll itself still refused
to let a preparer approve their own run.

## Added after the audit

- **Second-person approval** of privileged role grants, with a Role approvals page.
- **Payroll check on role assignment**, so a role cannot complete a forbidden pair.
- **Archive and restore** for organizations and facilities.

- **Phase 11 staff records**, described in the [phase report](PHASE_11_REPORT.md).

Two migrations, `20261224120000_role_approvals` and `20261225090000_staff_records`. Run
`pnpm db:deploy` to apply them.

Later on 25 December: the support centre, purchase quotations and supplier returns, and the rest of
Phases 11 and 12 ([11](PHASE_11_REPORT.md), [12](PHASE_12_REPORT.md)). Run `pnpm db:deploy` for
the new migrations.

## Uncommitted work found

Access control (per-role and per-person permission overrides, migration
`20261202220000_access_overrides`), care round and chart changes, and registration changes. It was
audited with the rest and kept.

`docker-compose.yml` was also changed during the audit: the project name went from
`carenest-srms` to `carenest_v2`. The new name starts with empty volumes. Earlier development data
remains in the `carenest-srms_*` volumes.

## Status of each phase

"Verified" means covered by the automated suites above. It does not mean a person tried every
screen, or that a qualified reviewer accepted it.

| Phase                                  | Status                                 | Main gaps                                                           |
| -------------------------------------- | -------------------------------------- | ------------------------------------------------------------------- |
| 1 Foundation                           | Completed, CI unverified               | CI result on GitHub                                                 |
| 2 Authentication and organizations     | Completed and verified                 | Email verification policy                                           |
| 3 Design system and shell              | Partially implemented                  | Shared data table and tabs, approved logo and dashboard mock-up     |
| 4 Super Admin                          | Partially implemented                  | Platform invoices, feature flags                                    |
| 5 Facility and branch                  | Completed and verified                 | Branding and regional settings                                      |
| 6 Residents and admissions             | Partially implemented                  | Photographs, previews, retention, malware scanning                  |
| 7 Rooms and beds                       | Completed and verified                 |                                                                     |
| 8 Care plans and daily care            | Partially implemented                  | Second reviewer: an author can approve their own care plan          |
| 9 Clinical                             | Partially implemented                  | Automatic alerts, incident attachments without a resident           |
| 10 Medication                          | Partially implemented                  | Barcode check, controlled-drug register, witness, interaction data  |
| 11 Staff, HR, payroll                  | Completed and verified                 | Statutory figures need qualified review                             |
| 12 Tasks, shifts, appointments         | Completed and verified                 |                                                                     |
| 13 Meals and nutrition                 | Completed and verified                 | Clinical rules need qualified review; [report](PHASE_13_REPORT.md)  |
| 14 Activities, visitors, transport     | Completed and verified                 | Notifications, vehicle documents; [report](PHASE_14_REPORT.md)      |
| 15 Inventory, procurement, maintenance | Completed and verified                 | Work-order parts not taken from stock; [report](PHASE_15_REPORT.md) |
| 16 Finance                             | Partially implemented, gateway blocked | Taxes, invoice delivery and reminders, subscription invoices        |
| 17 Communication and family            | Completed and verified                 |                                                                     |
| 18 Reporting, security, audit          | Partially implemented                  | Retention, backup schedules, storage limit                          |
| 19 PWA, AI, integrations               | PWA verified in Chromium; rest blocked | Offline recording needs a decision; no AI or external providers     |
| 20 Testing and release                 | Partially implemented                  | Load test, device and screen-reader testing, external reviews       |
