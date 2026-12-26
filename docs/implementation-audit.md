# Implementation audit

Audit of the repository against the Version 2 brief, 28 November 2026.

## Baseline before Version 2 changes

Lint, type checks, unit tests, builds and 68 integration tests passed. A copy of the development
database was saved to `infrastructure/backups/` before migrating (not committed anywhere).

## Phase 1: foundation

| Requirement                                     | Finding                                     |
| ----------------------------------------------- | ------------------------------------------- |
| Monorepo, web, API, worker, shared packages     | Verified                                    |
| PostgreSQL, Prisma migrations, Redis            | Verified                                    |
| S3-compatible private storage                   | Verified, using SeaweedFS rather than MinIO |
| Environment validation, linting, tests          | Verified                                    |
| CI pipeline                                     | Written, **never run**                      |
| Source control                                  | **The folder is not a Git repository**      |
| Dockerfiles, reverse proxy, monitoring, backups | Not started (Phase 20)                      |

## Phase 2: authentication, access control, organizations

| Requirement                                             | Finding                                      |
| ------------------------------------------------------- | -------------------------------------------- |
| Sign-in, recovery, verification, lockout, MFA, sessions | Verified                                     |
| Cookie tokens, rotation, revocation, CSRF, rate limits  | Verified                                     |
| Eight roles                                             | **Extended to twenty** in this change        |
| Multiple roles, role and location switching             | **Added** in this change                     |
| Approval of privileged role changes                     | **Missing**; changes are audited as critical |
| Organizations, facilities, branches, isolation          | Verified                                     |
| Departments, facility services, branding, policies      | Not started (Phase 5)                        |
| Organization and facility archival                      | Status only; no archival workflow            |
| V1 password migration (scrypt)                          | Not started; no data import tool exists      |
| Email verification                                      | Requested, does not block sign-in (decision) |

## Phase 4: Super Admin portal

| Requirement (brief §70)                       | Finding                                            |
| --------------------------------------------- | -------------------------------------------------- |
| Dashboard, organization administration        | Verified                                           |
| Users and roles, facilities overview          | Verified (accounts from Phases 2–3)                |
| Subscription administration                   | Verified; no invoicing or payment collection       |
| Platform settings                             | Announcement and maintenance only                  |
| Integration registry, system health           | Verified; storage and email are the only live ones |
| Security and audit views                      | Verified                                           |
| Platform analytics                            | Dashboard growth and distribution only; no reports |
| Resident totals, storage usage, backup status | No data source exists; not shown                   |

## Super Admin interface rebuild: causes of the earlier layout problems

| Symptom                             | Cause and correction                                                                                                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Large sidebar scrollbar             | Every group started open with 44 px rows, taller than a 768 px screen. Groups now start closed except the current one, rows are 40 px, single-page groups are plain links. |
| Empty space in System health        | Grid cells stretched to the tallest neighbour. Cards now keep their height.                                                                                                |
| Role chart scrolling or very tall   | Twenty bars were listed in the card. Now a donut of the largest roles, with all twenty in a dialog.                                                                        |
| Overlong quick actions column       | Subscriptions and session counts shared the card. Each has its own card.                                                                                                   |
| Dashboard ignored the sidebar width | Breakpoints followed the window. They now follow the content area.                                                                                                         |
| Floating badge over the footer      | Next.js development indicator, now turned off.                                                                                                                             |

The page itself is the only scroll container: the sidebar and header stay in place, and the sidebar
list scrolls only when it is taller than the window. Screenshots from the fictional seed data are in
`docs/screenshots/phase-4/`.

## Phase 5: Admin and facility management

| Requirement (brief §70)                              | Finding                                                                             |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Admin dashboard, Facility and Branch Manager portals | Verified for the data that exists; no finance, incident, shift or inventory figures |
| Facility and branch management                       | Verified (Phase 2) with facility detail page added                                  |
| Departments, facility services                       | Verified                                                                            |
| Operational configuration                            | Admissions open/closed, visiting hours, emergency phone, notes                      |
| Capacity overview                                    | Verified; from the facility's entered capacity, not rooms                           |

## Phase 6: Residents and admissions

| Requirement                                       | Finding                                                                    |
| ------------------------------------------------- | -------------------------------------------------------------------------- |
| Directory, profiles, family, consent, assignments | Verified                                                                   |
| Enquiries, applications, approval workflow        | Verified; drafts resume, history and printable summary                     |
| Transfers, discharges, lifecycle                  | Verified; transfers take effect at once, without approval                  |
| Documents                                         | Private storage, type and size checks, versions, archive, audited download |
| Malware scanning, previews, retention             | **Not done**; no scanner is installed                                      |
| Room and bed reservation                          | Phase 7                                                                    |
| Medical history, allergies, initial care plan     | Phases 8 and 9; the profile says they are not recorded                     |
| Profile photographs                               | Stored as documents only; not shown on profiles                            |
| Resident accounts and guest access                | Phase 17                                                                   |

Grants changed in these phases: Admin gained organization profile, enquiries and reading
assessments; Branch Manager gained enquiries; Care Manager gained reading admissions; Facility
Manager gained facility settings. See the [permission matrix](permission-matrix.md). The development
seed now assigns facility-level roles to the whole facility rather than one branch.

## Phase 7: Rooms and beds

| Requirement (brief §30, §70)                 | Finding                                                    |
| -------------------------------------------- | ---------------------------------------------------------- |
| Buildings, floors, categories, rooms, beds   | Verified; accessibility features recorded per room         |
| Allocation, room transfers, temporary stays  | Verified; one stay per bed and per resident at a time      |
| Reservations                                 | Verified; overlaps refused by lock and database constraint |
| Occupancy, availability calendar, reports    | Verified; month-end counts, 14-day calendar, CSV           |
| Cleaning and maintenance status, inspections | Status and history only; work orders are Phase 15          |
| Room rates                                   | Reference figures only; no billing                         |
| Reservation during an application            | After approval, when the resident record exists            |

A bed's status is derived from its stays, reservations and condition, and is never stored.

## Phase 8: Care plans and daily care

| Requirement (brief §31, §70)              | Finding                                                   |
| ----------------------------------------- | --------------------------------------------------------- |
| Assessments, plans, goals, activities     | Verified; plans are versioned and approved content fixed  |
| Review and approval workflow              | Verified; the author may approve their own plan           |
| Plan templates                            | Verified                                                  |
| Daily care records and checklists         | Verified; append-only with corrections; online only       |
| Missed care, follow-up                    | Overdue shown on screen and in reports; no alerts sent    |
| Care tasks                                | Verified; daily or weekly recurrence                      |
| Shift handover                            | Verified, with acknowledgements                           |
| Resident progress, care reports           | Verified                                                  |
| Assigned staff per activity               | Staff are assigned to residents and tasks, not activities |
| Incidents, allergies, clinical escalation | Built in Phase 9                                          |

A slot is due from one hour before its time and overdue two hours after. Without review rights,
care can be recorded for today and the two days before.

## Phase 9: Clinical and health

| Requirement (brief §32, §34, §45)                                    | Finding                                                                                 |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| History, diagnoses, treatment plans, notes, consultations, referrals | Verified as signed records; amendments add versions                                     |
| Allergies                                                            | Verified; "not recorded" and "none known" are distinct; warnings on care and medication |
| Vital signs, alert limits                                            | Verified; limits need clinical approval; none supplied by CareNest                      |
| Daily health reports, review, escalation, timeline                   | Verified                                                                                |
| Laboratory requests and attachments                                  | Verified; results typed in, no laboratory connection                                    |
| Rehabilitation                                                       | Verified; the booking therapist leads the session                                       |
| Incidents                                                            | Verified; supervisor review by someone other than the reporter                          |
| Emergency alerts                                                     | Verified inside CareNest only; refreshed every 20 seconds while open                    |
| Appointments, messages, telemedicine, health analytics               | Not built (Phases 12, 17, 19, 18)                                                       |
| Diagnosis generation                                                 | None; deliberately                                                                      |

## Phase 10: Medication and pharmacy

| Requirement (brief §33)                                 | Finding                                                  |
| ------------------------------------------------------- | -------------------------------------------------------- |
| Catalogue, batches, expiry, reorder levels              | Verified                                                 |
| Receipts, transfers, counts, disposal, movement history | Verified; database keeps balance equal to movements      |
| Prescriptions and authorized amendments                 | Verified; prescribed content fixed in the database       |
| Verification, requests, dispensing, returns             | Verified                                                 |
| Administration record                                   | Verified; one entry per scheduled dose; corrections kept |
| Duplicate prevention                                    | Request keys, row and advisory locks, unique index       |
| Allergy safety                                          | Name and ingredient match only                           |
| Suppliers and purchase requests                         | Supplier is free text; procurement is Phase 15           |
| Controlled drugs, witnessing, barcodes, interactions    | Not built                                                |

Doses are due from one hour before their time and overdue one hour after. Entries can be made for
today and yesterday.

## Phase 11: Staff, HR and payroll

| Requirement (brief §36, §37)                                 | Finding                                                         |
| ------------------------------------------------------------ | --------------------------------------------------------------- |
| Directory, profiles, identifiers, contracts, departments     | Verified; employee records attach to existing accounts          |
| Onboarding, offboarding                                      | Verified; completion suspends the account                       |
| Qualifications, certifications, training, expiry             | Verified                                                        |
| Reviews, staff documents                                     | Verified; files are not malware-scanned                         |
| Attendance, leave, balances, approvals                       | Verified; entitlements are entered, none assumed                |
| Salary structures, overtime, allowances, bonuses, deductions | Verified in decimal arithmetic                                  |
| Tax and statutory rules                                      | Configurable and separately approved; no rates supplied         |
| Preparation, approval, payment authorization                 | Verified: three different people, also enforced in the database |
| Payslips, history, reports                                   | Verified; payment is recorded, not executed                     |
| Weekly or fortnightly pay, recruitment                       | Not built                                                       |

## Phase 12: Tasks, shifts and appointments

| Requirement (brief §38)                                                                   | Finding                                          |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Individual, team and resident tasks; checklists, comments, files, history; list and board | Verified                                         |
| Shift patterns, recurrence, conflicts, availability, swaps, coverage                      | Verified; overlaps also refused by the database  |
| Appointments, rescheduling, cancellation, completion, transport need                      | Verified; transport trips added in Phase 14      |
| Day, week, month and agenda views, filters, export                                        | Verified; built in-house instead of FullCalendar |
| Reminders                                                                                 | In-app only                                      |
| Calendar synchronization                                                                  | One-time `.ics` download only                    |

## Phase 13: Meals, nutrition and kitchen

| Requirement (brief §35)                                  | Finding                                                             |
| -------------------------------------------------------- | ------------------------------------------------------------------- |
| Assessments, goals, weight, diet plans and reviews       | Verified; assessments append-only, a plan in force cannot be edited |
| Restrictions, food allergies, textures, special diets    | Verified; the kitchen sees only what serving needs                  |
| Daily and weekly menus, recipes, ingredients, portions   | Verified; approval by someone other than the editor                 |
| Meal orders, preparation, delivery, missed meals, intake | Verified; refusals recorded apart; see [report](PHASE_13_REPORT.md) |
| Dietary conflict warnings with staff review              | Verified; name matching only, nothing substituted                   |
| Kitchen stock, waste, food safety and cleaning checks    | Verified; checks are as recorded by staff                           |
| Food and fluid intake                                    | With meals and between them                                         |
| Supplier requests, kitchen staff page                    | Not built (Phase 15)                                                |

## Phase 14: Activities, visitors and transportation

| Requirement (brief §39–§41)                                                  | Finding                                               |
| ---------------------------------------------------------------------------- | ----------------------------------------------------- |
| Activities, capacity, resources, staff, attendance, feedback, analytics      | Verified; resources are a description                 |
| Preferences, consent notes, clinical restrictions                            | Verified; restrictions block enrolment                |
| Visitor profiles, requests, approval, check-in and out, passes, restrictions | Verified; no identity documents collected             |
| Visiting hours, history, reception dashboard, calls, deliveries              | Verified                                              |
| Family self-booking, notifications                                           | Not built (Phase 17)                                  |
| Requests, scheduling, assignment, trip states, history                       | Verified; double booking also refused by the database |
| Vehicles, drivers, fuel, expenses, service and document dates                | Verified; document files are not stored               |
| Live tracking                                                                | Not built and not simulated                           |

The rest of the Phase 14 list (activity helpers, visitor consent and reports, pick-up and drop-off,
availability and vehicle faults) was added on 26 December 2026: [report](PHASE_14_REPORT.md).

## Phase 15: Inventory, procurement and maintenance

| Requirement (brief §42, §43)                                                 | Finding                                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Catalogue, categories, SKU, barcode values, units                            | Verified; one purchase unit per item, no camera scanning                 |
| Locations, receipts, issues, transfers, counts, adjustments, reorder levels  | Verified; ledger enforced by the database                                |
| Batches, expiry, valuation, movement history                                 | Verified; weighted average cost, single currency assumed                 |
| Suppliers, requests, approvals, orders, goods received, returns, performance | Verified; approver is never the author, each delivery note received once |
| Supplier invoices and payment status                                         | Verified in finance                                                      |
| Asset register, QR tags, warranty, transfer, retirement, history             | Verified                                                                 |
| Requests, work orders, priority, technicians, contractors, checklists, costs | Verified                                                                 |
| Routines, inspections, verification, room availability                       | Verified; due work is opened by a person, reminders are on the dashboard |

The rest of the Phase 15 list (supplier records, procurement report, write-offs, kitchen handover,
asset assignment and documents, bed and vehicle work) was added on 26 December 2026:
[report](PHASE_15_REPORT.md).

## Phase 16: Finance, billing and payments

Updated 26 December 2026: tax, approval, reminders, PDFs, billing accounts, source charges and
platform billing have since been built. See [the Phase 16 report](PHASE_16_REPORT.md). The table
below is the earlier finding.

| Requirement (brief §44, §49)                                                | Finding                                                    |
| --------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Billing profiles, charges, plans, room rates, discounts                     | Verified; whole months only, other charges entered by hand |
| Invoices, recurring drafts, partial payments, allocation, overdue, receipts | Verified                                                   |
| Refunds, credits, debits, write-offs                                        | Verified; a second person approves                         |
| Expenses, supplier payments, receivable, payable                            | Verified                                                   |
| Ledger, reconciliation, cash flow, financial reports, CSV, print            | Verified; XLSX and PDF not built                           |
| Payroll approvals                                                           | Verified in Phase 11; payment now posts to the ledger      |
| Manual card payments                                                        | Verified; card numbers are refused                         |
| Hosted checkout, signed webhooks, idempotency, amount verification          | Tested with a stand-in; **no real provider connected**     |
| Online refunds, tax                                                         | Not built                                                  |

## Phase 17: Communication and family portal

| Requirement (brief §14, §46–§48)                                                    | Finding                                                                  |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Family access on consent or legal authority, per kind of information, revocable     | Verified; checked on every request                                       |
| Updates, shared documents, photographs with consent                                 | Verified; a second person publishes, health news needs a nurse or doctor |
| Visit booking, enquiries, feedback, service requests, complaints                    | Verified                                                                 |
| Appointments, activities, invoices and receipts for families                        | Verified                                                                 |
| Online family payments                                                              | **Not built**: no payment gateway is connected                           |
| Direct, group, department and family messages, files, search, unread, read receipts | Verified                                                                 |
| Real-time messaging                                                                 | Fetched every 5 seconds while open; **no WebSockets**                    |
| Announcements: audiences, scheduling, expiry, acknowledgement                       | Verified                                                                 |
| In-app notifications, preferences, history, email with delivery status and retry    | Verified                                                                 |
| Web push                                                                            | Built                                                                    |
| Configurable alerts and family access end date                                      | Added; see [Phase 17 report](PHASE_17_REPORT.md)                         |

## Phase 18: Reporting, security and audit management

| Requirement (brief §49, §50)                                                          | Finding                                                                               |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Central report centre across platform, resident, care, workforce, operations, finance | Verified; fixed reports of counts and totals                                          |
| Date and facility filters, chart, preview, print                                      | Verified; no report builder                                                           |
| CSV, XLSX and PDF export                                                              | Verified; PDF fonts cover Latin text only                                             |
| Saved and scheduled reports                                                           | Verified; run with the owner's current permissions                                    |
| Audit filters, event review, read-only command view                                   | Verified                                                                              |
| Access reviews and session administration                                             | Verified                                                                              |
| Backup administration                                                                 | Script and read-only history verified; **no scheduling, off-site copy or encryption** |
| Alerts to administrators on security events                                           | Not built                                                                             |

## Phase 19: PWA, AI and integrations

| Requirement (brief §52–§55, §62, §64)                         | Finding                                                          |
| ------------------------------------------------------------- | ---------------------------------------------------------------- |
| Manifest, icons, install prompt and instructions, detection   | Verified in Chromium                                             |
| Versioned caches, offline page, update prompt, safe caching   | Verified; online only, no synchronisation                        |
| Web push with preferences, delivery status and retry          | Implemented; **not tested against a real push service**          |
| Role-specific phone navigation                                | Verified                                                         |
| AI drafts with human review                                   | Tested with a stand-in; **disabled: no provider**                |
| Telemedicine scheduling, consent, notes, family invitation    | Verified; **no video**; follow-up is a date only                 |
| Health devices: consent, keys, ingestion, duplicates, quality | Verified; no vendor connector; silence is flagged, not announced |
| Integration management                                        | Status and tests only; no credential or enable screens           |

## Phase 20: Testing, optimisation and deployment

| Requirement (brief §69, §72–§77)                              | Finding                                              |
| ------------------------------------------------------------- | ---------------------------------------------------- |
| Unit, integration and browser tests for twenty roles          | Verified locally                                     |
| Every route: session, origin, no server errors                | Verified                                             |
| Every page: accessibility checks and 320 px layout            | Verified                                             |
| Production containers, HTTPS proxy, migrations, health checks | See the deployment document                          |
| Encrypted backups, file copies, restore check                 | Verified on development data                         |
| Monitoring                                                    | Metrics endpoint; no monitoring system or alerts     |
| CI with sharded browser tests, images, migration check        | Written; **not yet run on GitHub**                   |
| Controlled release                                            | Manual image publishing; installation by an operator |
| Documentation (§76)                                           | Written; no licence chosen                           |
| Independent security, clinical and compliance review          | **Not done**                                         |

## Version 2.1: Daily Resident Report

| Requirement                                              | Finding                                                    |
| -------------------------------------------------------- | ---------------------------------------------------------- |
| One report per resident per local day, drafts all day    | Verified                                                   |
| Locked at facility midnight, in the API and the database | Verified, including daylight saving                        |
| Finalization, recovery, repeats                          | Verified by direct calls; the timed worker is off in tests |
| Originals preserved; authorized, reasoned amendments     | Verified                                                   |
| Role and scope limits; exceptional access                | Verified                                                   |
| Autosave without browser storage                         | Verified: private server drafts                            |
| PDF with Latin, Sinhala and Tamil text                   | Rendered and inspected                                     |
| Nine screen sizes, accessibility                         | Verified in Edge                                           |
| Evening reminders                                        | Verified in tests; push not tried with a real service      |
| Care rounds: morning, afternoon, evening and night       | Verified locally                                           |
| Daily care views: timeline, summary, charts, plans       | Verified locally                                           |
| Clinical review                                          | **Not done**                                               |

A stabilization pass corrected defects in these; see the
[stabilization report](stabilization-v2.1-report.md).

Departures: report observations use one table with strictly validated JSON fields, not one table
per section; the finalization queue is processed by the API, which owns the database; CSS
transitions are used instead of an animation library. Details and limits are in
[daily resident reports](daily-resident-reports.md).

## Role testing for the platform administrator

Added on request: on development and test installations the Super Admin can add roles at chosen
places to their own account and use their dashboards. This deliberately relaxes two earlier rules
(platform roles never combine with tenant roles; no automatic access to medical records) where
the setting is on. It is explicit, audited, refused in production and ignored elsewhere.

## Corrections made

- Removed the passwordless demonstration sign-in endpoint, not only its interface.
- Added role scope levels, role combination rules and a stricter manageability rule.

## Departures from the brief awaiting approval

| Brief                       | Implemented                        |
| --------------------------- | ---------------------------------- |
| Class Validator/Transformer | Zod schemas shared with the web    |
| MinIO or S3-compatible      | SeaweedFS (S3 API)                 |
| Vitest and Jest             | Vitest only                        |
| FullCalendar                | Own calendar views                 |
| Secondary text `#64748B`    | `#5B6B80`, for AA contrast         |
| Input and status colours    | Adjusted where needed for contrast |

## Design references

- The desktop and mobile sign-in mock-ups and `apps/web/src/assets/login_background.png` are used.
- **No Super Admin dashboard mock-up or screenshot has been received.** The dashboard follows the
  written specification, so its likeness to the intended reference cannot be confirmed.
- The welcome banner reuses the residence drawing made for the sign-in page; no facility artwork has
  been supplied.
- The emblem of `apps/web/src/assets/Nest Care Healthcare Logo.png` is the application’s mark
  and icon, as requested. Its lettering reads “Nest Care”, which is not the product name, so the
  name is written in text instead. `infrastructure/scripts/brand-icons.mjs` regenerates the
  images. A logo file lettered “CareNest” would allow the full artwork to be used.
