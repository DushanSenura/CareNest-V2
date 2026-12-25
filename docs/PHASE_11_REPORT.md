# Phase 11: Staff, HR and payroll

25 December 2026. **Built and tested.** Every item in the brief's Phase 11 list is implemented.
Statutory payroll figures are configurable and none are supplied; see "Needs outside approval".

## Objective

Close the gaps between the brief's Phase 11 and the existing workforce module without rebuilding it.

## Added

| Area           | What it does                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Probation      | End date on the employee record; confirm or extend with a reason; due within 30 days shown on the home page                           |
| History        | Hiring, transfers, job title and category changes, status changes and probation decisions                                             |
| Attendance     | Approval of finished entries; monthly summary of hours, late arrivals, early departures and absences against rostered shifts          |
| Qualifications | Competency records; verification; mandatory requirements by job title; list of who does not meet them; reminders before and at expiry |
| Leave          | Supporting document on a waiting request, readable by its owner and whoever may decide it                                             |
| Profile        | Staff photograph (PNG or JPEG), phone and home address; how employment ended                                                          |
| Registration   | Professional registration as its own kind of record                                                                                   |
| Leave types    | An organization adds kinds of leave and sets yearly days, optionally for some employment categories, paid or unpaid                   |
| Overtime       | Monthly summary shows time worked before or after rostered shifts                                                                     |

Reused: employee, attendance, leave, credential, staff document and roster records, the
notification service and the report scheduler.

## Technical changes

- **Database:** migrations `20261225090000_staff_records` and `20261225220000_workforce_completion`.
  Run `pnpm db:deploy`. The second changes the leave type columns from a fixed list to text and
  keeps existing values.
- **API:** probation, credential verification, training requirements and compliance, attendance
  approval and monthly summary, leave documents, staff photograph, leave types. See the
  [API reference](api-reference.md).
- **Permissions:** no new permissions. Leave types are changed with `staff.manage` by an account
  that is not limited to one facility.
- **Web:** tabs on Attendance and on Training and certifications; history, probation, photograph
  and contact details on the employee page; leave types on Leave requests; document upload on My
  work.

## Security

Nobody approves their own attendance, verifies their own record or decides their own probation.
Changing a record removes its verification. Only organization-wide roles change requirements.
Uploads accept PDF, PNG and JPEG up to 8 MB; no malware scanner is installed.

## Test results

| Check                           | Result                                             |
| ------------------------------- | -------------------------------------------------- |
| Lint, type check, format, build | Passed (1 lint warning)                            |
| Unit tests                      | 366 passed                                         |
| Integration tests               | 655 passed, 1 skipped                              |
| Schema against migrations       | No difference                                      |
| Browser tests                   | 329 passed, 2 failed, 77 skipped; the 2 then fixed |

The integration figure combines a full run (654 passed, 1 failed on a wrong expectation in a new
test) with a rerun of that file (43 of 43 passed). The two browser failures were the short-window
menu test: Settings is now a folding group. After updating it, the dashboard and new staff tests
passed (8 passed, 2 skipped); the whole browser suite was not run a third time. Nothing was
reviewed by hand in a browser.

## Limitations

- Lateness has no grace period: every whole minute is reported.
- Overtime in the summary is information for review; pay runs do not take it automatically, and
  they count all recorded hours, approved or not.
- Time on a day with no rostered shift is not counted as overtime.
- A kind of leave cannot be renamed or deleted; it can be taken out of use.
- History starts now; existing employees have no earlier entries.
- A transfer is dated the day it is recorded.
- A requirement is met by a record of the same type and name.
- Expiry reminders go to the member of staff only; HR sees counts on the home page.
- The outstanding list is worked out on each request and will slow down with thousands of staff.
- Uploaded files are not scanned for malware.

## Needs outside approval

Statutory contributions, tax and employment-law entitlements need the jurisdiction and a qualified
payroll review before real use.
