# Phase 12: Tasks, shifts, appointments and calendar

25 December 2026. **Built and tested.** Every item in the brief's Phase 12 list is implemented.

## Added to the existing module

| Area          | What it does                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------- |
| Tasks         | Departments, checklists, comments, attachments, dependencies, verification, escalation, history   |
| Calendar      | Day, week, month and agenda views; facility and branch filters; activities, maintenance, leave    |
| Shifts        | Evening shift; monthly roster; workload summary                                                   |
| Notifications | Rostered, changed or cancelled shifts; swap requests and decisions; upcoming appointments         |
| Fixes         | Branch staff can check availability for a booking; roster browser test no longer depends on order |

## Technical changes

- **Database:** `20261225150000_tasks_scheduling` and `20261225220000_workforce_completion`. Run
  `pnpm db:deploy`.
- **Scheduler:** also sends appointment reminders, once each, at the lead time chosen on the
  appointment. A rescheduled appointment is reminded again.
- **Permissions:** no new permissions.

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

- "Role-based calendar filters" is read as: each person sees only what their role allows, with
  filters for kind, own items, facility and branch. There is no filter by a colleague's role.
- Overdue tasks are raised once, the day after the due date.
- Notifications reach email or push only where the person has turned them on and the service is
  configured.
- Work orders belong to a facility, so choosing a branch does not narrow them.
