# Database

## Current schema

```mermaid
erDiagram
  organizations ||--o{ facilities : has
  facilities ||--o{ branches : has
  users ||--|{ user_roles : "holds"
  user_roles ||--o{ user_sessions : "in use"
  roles ||--o{ user_roles : grants
  roles ||--o{ role_permissions : has
  permissions ||--o{ role_permissions : in
  organizations ||--o{ user_roles : scopes
  facilities ||--o{ user_roles : scopes
  branches ||--o{ user_roles : scopes
  users ||--o{ user_sessions : opens
  user_sessions ||--o{ refresh_tokens : rotates
  users ||--o{ account_tokens : receives
  users ||--o{ mfa_recovery_codes : holds
  subscription_plans ||--o{ organization_subscriptions : sold_as
  organizations ||--o{ organization_subscriptions : subscribes
  facilities ||--o{ departments : has
  facilities ||--o{ facility_services : offers
  facilities ||--o| facility_settings : configures
  facilities ||--o{ residents : houses
  residents ||--o{ resident_contacts : has
  residents ||--o{ resident_consents : records
  residents ||--o{ resident_assignments : cared_for_by
  residents ||--o{ resident_status_history : tracks
  residents ||--o{ resident_transfers : moves
  residents ||--o| discharge_records : ends_with
  admission_enquiries ||--o{ admission_applications : becomes
  admission_applications ||--o{ admission_assessments : assessed_by
  admission_applications ||--o{ admission_events : history
  admission_applications }o--o| residents : creates
  residents ||--o{ resident_documents : files
  facilities ||--o{ buildings : has
  buildings ||--o{ floors : has
  floors ||--o{ rooms : has
  room_types ||--o{ rooms : categorises
  rooms ||--o{ beds : contains
  rooms ||--o{ room_inspections : inspected
  beds ||--o{ bed_allocations : slept_in
  beds ||--o{ bed_reservations : held
  residents ||--o{ bed_allocations : stays
  residents ||--o{ bed_reservations : expects
  residents ||--o{ care_assessments : assessed
  residents ||--o{ care_plans : planned_for
  care_plans ||--o{ care_goals : aims
  care_goals ||--o{ care_goal_progress : tracked
  care_plans ||--o{ care_activities : schedules
  care_plans ||--o{ care_plan_reviews : reviewed
  care_activities ||--o{ care_records : performed
  residents ||--o{ care_records : receives
  residents ||--o{ care_observations : observed
  residents ||--o{ care_tasks : concerns
  handovers ||--o{ handover_items : notes
  handovers ||--o{ handover_acknowledgements : read_by
  care_templates ||--o{ care_template_activities : contains
  platform_settings {
    string key
    bool enabled
    string message
  }
  audit_logs {
    bigint sequence
    uuid actor_id
    string action
    string hash
  }
```

- `branches` references `facilities` by `(organization_id, id)`, and `user_roles` uses composite
  keys for facility and branch, so a record cannot mix tenants. Access control is separate: see the
  [security model](../security/README.md).
- Checks require lower-case emails and a valid role scope; each account has exactly one primary
  role, and a role cannot be held twice in one place.
- `audit_logs` has no foreign keys and rejects update, delete and truncate.
- A change of subscription adds a row and marks the previous one superseded; one row per
  organization may be current.

- Residents, enquiries, applications and departments use composite keys to their facility and
  branch. `resident_consents` and `resident_status_history` reject update and delete.
- One open care assignment per person and resident. A document belongs to a resident, an application
  or both. `reference_counters` numbers references per organization and year.

- Bed allocations use half-open date ranges (the end day is free); reservations include both
  dates. Both have `btree_gist` exclusion constraints per bed and per resident, so the database
  role needs permission to create that extension once.

- A resident has at most one active care plan and one in preparation (partial unique indexes).
  Care history tables reject update and delete.

- Signed clinical record versions and recorded therapy sessions reject change; clinical, incident,
  emergency, prescription and batch rows are never deleted. Incident facts, alert limits,
  prescribed content and batch identity are fixed by triggers.
- Unique indexes allow one active allergy per substance, one approved limit per target, one
  original administration per scheduled dose.
- A deferred constraint trigger checks at commit that each medication batch quantity equals the sum
  of its stock movements.
- `idempotency_records` stores the result of critical medication requests per user and key. It is
  not yet pruned.

- Attendance entries are corrected by new rows; one may be open per employee. Contracts, salaries,
  approved rule figures, shared reviews, task comments and history cannot be rewritten.
- Exclusion constraints cover shifts per person, appointments per resident, leave per employee and
  live pay runs per organization, currency and period.
- Pay lines are writable only while their run is a draft.

- One diet plan in force and one draft per resident; one live meal order per resident, day and
  meal. A plan's content is fixed once it leaves draft.
- A deferred constraint trigger keeps each kitchen stock quantity equal to its movements.
- Assessments, diet reviews, kitchen movements, waste, safety checks, vehicle logs and trip events
  are append-only; diet plans, restrictions, visits and trips are never deleted.
- Exclusion constraints stop a vehicle or driver being on two assigned or running trips at once.

- A deferred trigger keeps each inventory lot equal to its movements. One open count per
  location; a purchase request has at most one live order.
- Every journal entry has lines summing to zero. Allocations and refunds cannot exceed a payment,
  allocations cannot exceed an invoice, and each issued invoice's balance must match its records.
- One live recurring invoice per resident and month; a payment reference is recorded once per
  method; a supplier invoice number once per supplier.
- Movements, receipts, asset and work history, costs, ledger entries, allocations, supplier
  payments, reconciliations and webhook events are append-only.

- One active family link per person and resident, legal authority needs a note, a family update
  is never published by its author and is fixed once it leaves draft.
- Messages, family replies, report runs and security acknowledgements are append-only; access
  review decisions cannot be changed.

- Consultations need consent before they wait or start, never overlap for a clinician, and are
  fixed once closed. AI output is never rewritten. Device readings and events are append-only.
- A security acknowledgement refers to its audit record.

Entity relationship diagrams: [diagrams.md](diagrams.md).

## Conventions

- UUID primary keys; `timestamptz` columns stored in UTC.
- Tenant-owned tables carry `organization_id` (and facility or branch IDs) with compound indexes.
- `version` for optimistic concurrency; `archived_at` instead of deleting records.
- `Decimal` for money.

## Migrations

| Task                                        | Command                           |
| ------------------------------------------- | --------------------------------- |
| Create a migration (development)            | `pnpm db:migrate --name <change>` |
| Apply committed migrations (CI, production) | `pnpm db:deploy`                  |
| Check state                                 | `pnpm db:status`                  |

- Migrations are committed and never edited after release.
- Never run `prisma migrate reset` or `db push` against shared or production data.
- Rules Prisma cannot express (checks, partial indexes) are added to the migration SQL and tested.
- Back up before deploying; see [backup and recovery](../backup-and-recovery.md).

## Migrating data from the original CareNest

Not implemented. Nothing in this project reads or modifies the earlier installation, and the local
services here use separate volumes and ports.

| Source                                                                                                                                                      | Notes for the import tool                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `Facility`                                                                                                                                                  | Needs an organization created above it.                                                                  |
| `Resident`, `AdmissionProfile`                                                                                                                              | JSON profile sections and free-text branch names need mapping.                                           |
| `Staff`                                                                                                                                                     | Includes guest accounts. Passwords use scrypt; verify once and rehash with Argon2id, or force a reset.   |
| `CarePlan`, `Medication`                                                                                                                                    | Medication mixes prescription and stock; split them.                                                     |
| `DailyHealthReport`, `Observation`, `Incident`, `CareTask`, `StaffShift`, `Document`                                                                        | Preserve timestamps and authors.                                                                         |
| `OperationalRecord`                                                                                                                                         | Generic JSON records; inspect actual contents first.                                                     |
| Browser `localStorage` (`carenest_billing`, `carenest_announcements`, `carenest_schedule`, `carenest_branches`, `carenest_messages`, `carenest_audit_logs`) | Exists only in individual browsers. It must be exported from each one before those browsers are cleared. |

Old browser audit logs are not tamper-evident and should be kept as a labelled historical file, not
imported as trusted audit events.
