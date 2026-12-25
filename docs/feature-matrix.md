Verified for the pages listed |||||||||

Statuses: Not started · In progress · Implemented · Testing · Verified · Blocked ·
Disabled (external dependency) · Deferred with approval.

“Verified” means interface, API, database, authorization and automated tests exist and passed
locally. It does not mean reviewed by a second person or ready for production.

## Platform and access (brief §27, §28, §57–§63)

| Feature                                                           | Status                                     | Phase  |
| ----------------------------------------------------------------- | ------------------------------------------ | ------ |
| Sign-in, recovery, verification, forced password change           | Verified                                   | 2      |
| MFA, lockout, sessions, device and sign-in history                | Verified                                   | 2      |
| Twenty roles with scope levels and permission enforcement         | Verified                                   | 2      |
| Multiple roles, role switching, facility and branch switching     | Verified                                   | 2–3    |
| Approval of privileged role changes                               | Verified where a second approver exists    | 2      |
| Organization and facility archival                                | Verified                                   | 2      |
| Accounts: create, edit, roles, suspend, unlock, reset             | Verified                                   | 2      |
| Organizations, facilities, branches                               | Verified                                   | 2      |
| Security audit records (recording only)                           | Verified                                   | 2      |
| Sign-in page, desktop and mobile                                  | Verified                                   | 3      |
| Sidebar, top bar, drawer, bottom bar, breadcrumbs                 | Verified                                   | 3      |
| Global search (pages, accounts, organizations, places)            | Verified                                   | 3      |
| Quick actions, role home with live counts                         | Verified                                   | 3      |
| Read-only roles and permissions page                              | Verified                                   | 3      |
| Light, dark, system theme; reduced motion                         | Verified                                   | 3      |
| Super Admin dashboard (redesigned)                                | Verified                                   | 4      |
| Collapsible navigation groups, compact sidebar and header         | Verified                                   | 4      |
| Organization detail, administrators and subscription history      | Verified                                   | 4      |
| System health, failed-job retry, integration status and tests     | Verified                                   | 4      |
| Maintenance mode and system announcement                          | Verified                                   | 4      |
| Subscription plans, organization subscriptions, limits            | Verified                                   | 4      |
| Audit log viewer, CSV export, integrity check                     | Verified                                   | 4      |
| Active sessions across the platform                               | Verified                                   | 4      |
| Family access, family portal and family requests                  | Verified: no online payment                | 17     |
| Messages, announcements, notifications                            | Verified: messages polled                  | 17     |
| Report centre, exports, saved and scheduled reports               | Verified                                   | 18     |
| Security events, access reviews, tenant sessions, audit terminal  | Verified                                   | 18     |
| Backup script, restore check and history                          | Verified; daily in the deployment          | 18, 20 |
| Departments, facility services, operating settings                | Verified                                   | 5      |
| Capacity overview and operations dashboard                        | Verified                                   | 5      |
| Organization profile for administrators                           | Verified                                   | 5      |
| Resident directory and profiles with field-level rules            | Verified                                   | 6      |
| Enquiries, applications, assessment, approval, admission          | Verified                                   | 6      |
| Resident registration form (see resident-registration.md)         | Built: gaps listed there                   | 2.1    |
| Family contacts, consent history, care assignments                | Verified                                   | 6      |
| Transfers, discharge, status history, timeline                    | Verified                                   | 6      |
| Private documents (upload, versions, archive, download)           | Verified: no malware scanning              | 6      |
| Buildings, floors, room categories, rooms, beds                   | Verified                                   | 7      |
| Bed allocation, room moves, temporary stays, reservations         | Verified                                   | 7      |
| Cleaning status, bed condition, room inspections                  | Verified                                   | 7      |
| Occupancy figures, 14-day calendar, CSV report                    | Verified                                   | 7      |
| Care assessments, care plans, versions, approval, reviews         | Verified                                   | 8      |
| Plan templates, goals and progress                                | Verified                                   | 8      |
| Daily care checklist, corrections, observations                   | Verified: online only                      | 8      |
| Care tasks and shift handover                                     | Verified                                   | 8      |
| Care reports and CSV export                                       | Verified                                   | 8      |
| Signed, versioned clinical records, diagnoses, plans and notes    | Verified                                   | 9      |
| Allergies, vital signs, approved alert limits, escalations        | Verified: no notifications                 | 9      |
| Laboratory requests, results and attachments                      | Verified: no laboratory connection         | 9      |
| Rehabilitation plans, therapy sessions, equipment                 | Verified                                   | 9      |
| Incidents with review and follow-up; internal emergency alerts    | Verified: not a dispatch system            | 9      |
| Medication catalogue, batches, expiry, stock ledger               | Verified                                   | 10     |
| Prescriptions, amendments, pharmacy verification and queries      | Verified: name-based allergy check         | 10     |
| Dispensing, returns, administration record                        | Verified: online only                      | 10     |
| Employee records, contracts, onboarding and offboarding           | Verified                                   | 11     |
| Training, certifications, staff documents, performance reviews    | Verified                                   | 11     |
| Attendance, clock-in and out, leave and balances                  | Verified                                   | 11     |
| Probation, employment history, staff leave documents              | Verified                                   | 11     |
| Attendance approval, monthly late, early and absence summary      | Verified: no grace period                  | 11     |
| Competency records, verification, mandatory training, reminders   | Verified                                   | 11     |
| Salaries, approved rules, pay runs, payslips                      | Verified: monthly periods, no bank payment | 11     |
| Team tasks, checklists, comments, files, history, board           | Verified                                   | 12     |
| Shift patterns, rosters, conflicts, availability, swaps, coverage | Verified                                   | 12     |
| Appointments, shared calendar, calendar export, in-app reminders  | Verified: no notifications                 | 12     |
| Shared tables, tabs, charts, date pickers                         | In progress: charts and tabs               | 4–7    |

## Role portals (brief §7–§26)

Every role signs in to its own prefix with Home and My account. Every role also has
announcements and notifications, and all but Super Admin have messages. Pages beyond those appear
only as their modules are built; the planned menu of each role is in the brief.

| Role                                     | Working pages beyond Home and My account                                                                                                                                     | Portal completed in           |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Super Admin                              | Organizations, facilities, accounts, roles, sessions, subscriptions, health, settings, integrations, audit, security events, access reviews, backups, reports, announcements | Phase 4 (open items below)    |
| Admin                                    | Residents, admissions, enquiries, organization, facilities, departments, services, capacity, accounts, audit                                                                 | Open: later modules           |
| HR Manager                               | Employees, attendance, leave, training, payroll preparation, reports, shifts, accounts                                                                                       | Open: recruitment             |
| Facility Manager, Branch Manager         | Residents, facilities, departments, services, capacity, stock, maintenance or billing as permitted                                                                           | Open: later modules           |
| Maintenance Officer                      | Maintenance requests, work orders, asset register, routines, contractors, reports, purchase requests                                                                         | Verified for the pages listed |
| Care Manager, Caregiver                  | Residents, daily care, plans, tasks, handover, incidents, alerts; manager also records, rehabilitation                                                                       | Open: schedules               |
| Nurse, Doctor, Physiotherapist           | Clinical, medication (nurse, doctor), rehabilitation and safety pages                                                                                                        | Open: telemedicine            |
| Pharmacist                               | Residents, prescriptions, dispensing, catalogue, stock, reports, purchase requests                                                                                           | Verified for the pages listed |
| Nutritionist, Kitchen Manager            | Diet requirements, meal orders, menus, recipes, meal reports; kitchen also stock, food safety and purchase requests                                                          | Open: staff                   |
| Activities, Receptionist, Transportation | Activities and reports; visits, visitors, calls, deliveries, transport requests; trips, fleet, reports                                                                       | Verified for the pages listed |
| Inventory Officer                        | Stock, catalogue, locations, counts, purchase requests and orders, suppliers, reports                                                                                        | Verified for the pages listed |
| Finance Officer                          | Billing, plans, invoices, payments, refunds, payables, expenses, ledger, reconciliation, reports, payroll approval                                                           | Verified for the pages listed |
| Guest / Family                           | My residents (updates, schedule, visits, billing, documents, sharing), requests, messages, announcements, notifications                                                      | Open: online payment          |

## Business modules (brief §29–§56, §64–§65)

| Module                                            | Status                                                 | Phase       |
| ------------------------------------------------- | ------------------------------------------------------ | ----------- |
| Subscriptions, system health, feature flags       | See platform table; no feature flags                   | 4           |
| Departments, services, operational configuration  | Verified                                               | 5           |
| Residents and admissions; documents               | Verified                                               | 6           |
| Rooms and beds                                    | Verified                                               | 7           |
| Care plans and daily care                         | Verified                                               | 8           |
| Clinical records, health, rehabilitation          | Verified                                               | 9           |
| Incidents and internal emergency alerts           | Verified                                               | 9           |
| Medication and pharmacy                           | Verified                                               | 10          |
| Staff, attendance, leave, payroll                 | Verified                                               | 11          |
| Tasks, shifts, appointments, calendar             | Verified                                               | 12          |
| Meals, nutrition, kitchen                         | Verified; supplier requests Phase 15                   | 13          |
| Activities, visitors, transportation              | Verified; no notifications or tracking                 | 14          |
| Inventory, procurement, assets, maintenance       | Verified                                               | 15          |
| Billing, payments, expenses                       | Verified                                               | 16          |
| Messaging, announcements, notifications, family   | Verified; no push or WebSockets                        | 17          |
| Reports, audit viewer, security, backups          | Verified; backups not scheduled                        | 18          |
| PWA installation, offline page, push              | Verified in Chromium; push untested with real services | 19          |
| AI review, health devices, consultations          | AI disabled; devices by API; no video                  | 19          |
| Payment gateway                                   | Adapter boundary only; no provider connected           | 16          |
| Settings (preferences, accessibility, org)        | Not started                                            | unscheduled |
| Deployment, metrics, encrypted backup and restore | Run locally; not on a public server                    | 20          |
| Daily Resident Report (V2.1)                      | Verified locally; see its limits                       | 2.1         |
| Care rounds, timeline, summary and charts (V2.1)  | Verified locally; not clinically reviewed              | 2.1         |

Account security settings, the announcement and maintenance mode are the only parts of the settings
module that exist.

## Super Admin navigation

The menu lists working pages only. These entries of the approved menu are **not built** and are
therefore not shown: access policies and user activity pages; facility types; system
configuration, master data and feature flags; platform invoices; general, branding, regional,
notification and security settings; webhooks and integration settings; separate login and data
access pages (the audit log filters cover them).

## Windsor Gardens paper forms

| Feature                                | State                                             |
| -------------------------------------- | ------------------------------------------------- |
| Interim Support Plan                   | Delivered                                         |
| Dietary Needs Profile                  | Planned                                           |
| Bowel, behaviour, BSL and vital charts | Partly: trend charts, no behaviour or paper forms |
| Paper record transcription             | Planned                                           |
