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

## Corrections made

- Removed the passwordless demonstration sign-in endpoint, not only its interface.
- Added role scope levels, role combination rules and a stricter manageability rule.

## Departures from the brief awaiting approval

| Brief                       | Implemented                        |
| --------------------------- | ---------------------------------- |
| Class Validator/Transformer | Zod schemas shared with the web    |
| MinIO or S3-compatible      | SeaweedFS (S3 API)                 |
| Vitest and Jest             | Vitest only                        |
| Secondary text `#64748B`    | `#5B6B80`, for AA contrast         |
| Input and status colours    | Adjusted where needed for contrast |

## Design references

- The desktop and mobile sign-in mock-ups and `apps/web/src/assets/login_background.png` are used.
- **No Super Admin dashboard mock-up or screenshot has been received.** The dashboard follows the
  written specification, so its likeness to the intended reference cannot be confirmed.
- The welcome banner reuses the residence drawing made for the sign-in page; no facility artwork has
  been supplied.
- `apps/web/src/assets/Nest Care Healthcare Logo.png` reads “Nest Care” and is not used. The
  heart-and-home mark in the sign-in mock-up was redrawn as SVG
  (`components/auth/login-brand.tsx`). An approved CareNest logo file should replace it.
