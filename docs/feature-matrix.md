# Feature matrix

Statuses: Not started · In progress · Implemented · Testing · Verified · Blocked ·
Disabled (external dependency) · Deferred with approval.

“Verified” means interface, API, database, authorization and automated tests exist and passed
locally. It does not mean reviewed by a second person or ready for production.

## Platform and access (brief §27, §28, §57–§63)

| Feature                                                        | Status                             | Phase       |
| -------------------------------------------------------------- | ---------------------------------- | ----------- |
| Sign-in, recovery, verification, forced password change        | Verified                           | 2           |
| MFA, lockout, sessions, device and sign-in history             | Verified                           | 2           |
| Twenty roles with scope levels and permission enforcement      | Verified                           | 2           |
| Multiple roles, role switching, facility and branch switching  | Verified                           | 2–3         |
| Approval of privileged role changes                            | Not started                        | unscheduled |
| Accounts: create, edit, roles, suspend, unlock, reset          | Verified                           | 2           |
| Organizations, facilities, branches                            | Verified                           | 2           |
| Security audit records (recording only)                        | Verified                           | 2           |
| Sign-in page, desktop and mobile                               | Verified                           | 3           |
| Sidebar, top bar, drawer, bottom bar, breadcrumbs              | Verified                           | 3           |
| Global search (pages, accounts, organizations, places)         | Verified                           | 3           |
| Quick actions, role home with live counts                      | Verified                           | 3           |
| Read-only roles and permissions page                           | Verified                           | 3           |
| Light, dark, system theme; reduced motion                      | Verified                           | 3           |
| Super Admin dashboard (redesigned)                             | Verified                           | 4           |
| Collapsible navigation groups, compact sidebar and header      | Verified                           | 4           |
| Organization detail, administrators and subscription history   | Verified                           | 4           |
| System health, failed-job retry, integration status and tests  | Verified                           | 4           |
| Maintenance mode and system announcement                       | Verified                           | 4           |
| Subscription plans, organization subscriptions, limits         | Verified                           | 4           |
| Audit log viewer, CSV export, integrity check                  | Verified                           | 4           |
| Active sessions across the platform                            | Verified                           | 4           |
| Departments, facility services, operating settings             | Verified                           | 5           |
| Capacity overview and operations dashboard                     | Verified                           | 5           |
| Organization profile for administrators                        | Verified                           | 5           |
| Resident directory and profiles with field-level rules         | Verified                           | 6           |
| Enquiries, applications, assessment, approval, admission       | Verified                           | 6           |
| Family contacts, consent history, care assignments             | Verified                           | 6           |
| Transfers, discharge, status history, timeline                 | Verified                           | 6           |
| Private documents (upload, versions, archive, download)        | Verified: no malware scanning      | 6           |
| Buildings, floors, room categories, rooms, beds                | Verified                           | 7           |
| Bed allocation, room moves, temporary stays, reservations      | Verified                           | 7           |
| Cleaning status, bed condition, room inspections               | Verified                           | 7           |
| Occupancy figures, 14-day calendar, CSV report                 | Verified                           | 7           |
| Care assessments, care plans, versions, approval, reviews      | Verified                           | 8           |
| Plan templates, goals and progress                             | Verified                           | 8           |
| Daily care checklist, corrections, observations                | Verified: online only              | 8           |
| Care tasks and shift handover                                  | Verified                           | 8           |
| Care reports and CSV export                                    | Verified                           | 8           |
| Signed, versioned clinical records, diagnoses, plans and notes | Verified                           | 9           |
| Allergies, vital signs, approved alert limits, escalations     | Verified: no notifications         | 9           |
| Laboratory requests, results and attachments                   | Verified: no laboratory connection | 9           |
| Rehabilitation plans, therapy sessions, equipment              | Verified                           | 9           |
| Incidents with review and follow-up; internal emergency alerts | Verified: not a dispatch system    | 9           |
| Medication catalogue, batches, expiry, stock ledger            | Verified                           | 10          |
| Prescriptions, amendments, pharmacy verification and queries   | Verified: name-based allergy check | 10          |
| Dispensing, returns, administration record                     | Verified: online only              | 10          |
| Shared tables, tabs, charts, date pickers                      | In progress: charts and tabs       | 4–7         |

## Role portals (brief §7–§26)

Every role signs in to its own prefix with Home and My account. Pages beyond those appear only as
their modules are built; the planned menu of each role is in the brief.

| Role                                     | Working pages beyond Home and My account                                                                     | Portal completed in                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| Super Admin                              | Organizations, facilities, accounts, roles, sessions, subscriptions, health, settings, integrations, audit   | Phase 4 (open items below)                   |
| Admin                                    | Residents, admissions, enquiries, organization, facilities, departments, services, capacity, accounts, audit | Open: later modules                          |
| HR Manager                               | Accounts, roles                                                                                              | Phase 11                                     |
| Facility Manager, Branch Manager         | Residents, facilities, departments, services, capacity; branch manager also admissions                       | Open: later modules                          |
| Maintenance Officer                      | Facilities, departments, services, capacity                                                                  | Phase 15                                     |
| Care Manager, Caregiver                  | Residents, daily care, plans, tasks, handover, incidents, alerts; manager also records, rehabilitation       | Open: schedules, messages                    |
| Nurse, Doctor, Physiotherapist           | Clinical, medication (nurse, doctor), rehabilitation and safety pages                                        | Open: appointments, messages, telemedicine   |
| Pharmacist                               | Residents, prescriptions, dispensing, catalogue, stock, reports                                              | Open: suppliers, purchase requests, messages |
| Nutritionist, Kitchen Manager            | Residents (nutritionist)                                                                                     | Phase 13                                     |
| Activities, Receptionist, Transportation | Resident directory; receptionist also enquiries and applications                                             | Phase 14                                     |
| Inventory Officer                        | —                                                                                                            | Phase 15                                     |
| Finance Officer                          | —                                                                                                            | Phase 16                                     |
| Guest / Family                           | — (cannot yet be created by an administrator)                                                                | Phase 17                                     |

## Business modules (brief §29–§56, §64–§65)

| Module                                           | Status                               | Phase |
| ------------------------------------------------ | ------------------------------------ | ----- |
| Subscriptions, system health, feature flags      | See platform table; no feature flags | 4     |
| Departments, services, operational configuration | Verified                             | 5     |
| Residents and admissions; documents              | Verified                             | 6     |
| Rooms and beds                                   | Verified                             | 7     |
| Care plans and daily care                        | Verified                             | 8     |
| Clinical records, health, rehabilitation         | Verified                             | 9     |
| Incidents and internal emergency alerts          | Verified                             | 9     |
| Medication and pharmacy                          | Verified                             | 10    |
| Staff, attendance, leave, payroll                | Not started                          | 11    |
| Tasks, shifts, appointments, calendar            | Not started                          | 12    |
| Meals, nutrition, kitchen                        | Not started                          | 13    |
| Activities, visitors, transportation             | Not started                          | 14    |
| Inventory, procurement, assets, maintenance      | Not started                          | 15    |
| Billing, payments, expenses                      | Not started                          | 16    |
| Messaging, announcements, notifications, family  | Not started                          | 17    |
| Reports, audit viewer, backups                   | Audit viewer done; rest not started  | 18    |
| PWA installation, offline, push                  | Not started                          | 19    |
| AI assistance, wearables, telemedicine           | Not started                          | 19    |
| Payment gateway                                  | Not started                          | 16    |
| Settings (preferences, accessibility, org)       | Not started                          | 18    |
| Deployment, monitoring, backup restore           | Not started                          | 20    |

Account security settings, the announcement and maintenance mode are the only parts of the settings
module that exist.

## Super Admin navigation

The menu lists working pages only. These entries of the approved menu are **not built** and are
therefore not shown: organization settings; access policies and user activity pages; facility types,
departments, facility services and capacity overview; system configuration, master data, backup
management and feature flags; platform invoices; general, branding, regional, notification and
security settings; webhooks and integration settings; separate security event, login, data access and
access review pages (the audit log filters cover events and sign-ins); analytics and reports;
support requests and help center.
