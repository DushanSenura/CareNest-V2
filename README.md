# CareNest — Senior Residence Management System

Version 2.0.0, by NovaCore Techs. An installable web application for running senior residences:
care, clinical records, medication, workforce, operations, finance, family communication and
reporting, for twenty roles.

> **Not ready for real care or real data.** The twenty development phases are built and tested by
> automated checks. No clinician, pharmacist, accountant, security reviewer or privacy specialist
> has reviewed it. See the [acceptance checklist](docs/acceptance.md).

## What it does

| Area                   | Included                                                                                |
| ---------------------- | --------------------------------------------------------------------------------------- |
| Platform               | Organizations, facilities, branches, subscriptions, health, audit                       |
| Residents              | Enquiries, admissions, consent, documents, rooms and beds                               |
| Care and clinical      | Care plans, daily care, clinical records, vitals, laboratory, rehabilitation, incidents |
| Daily resident report  | One report per resident per day, locked at midnight, amendments, PDF                    |
| Medication             | Prescriptions, verification, dispensing, administration, stock                          |
| Daily life             | Meals and kitchen, activities, visitors, transport                                      |
| Workforce              | Staff, training, attendance, leave, payroll, shifts, tasks, calendar                    |
| Operations and finance | Inventory, purchasing, maintenance, billing, payments, ledger                           |
| Families and messages  | Family portal, messages, announcements, notifications, push                             |
| Access control         | Per-role and per-person permission changes, recorded with reasons                       |
| Oversight              | Reports with exports and schedules, security events, access reviews                     |
| Optional               | Consultations, health device readings, AI draft review                                  |

### What is not included

No payment gateway, video service or AI provider is connected. No SMS, live (WebSocket) messaging
or migration from the original CareNest. Offline use is limited to unsent care ticks and short
notes, and only when an organization turns it on. Virus scanning of uploads needs the optional
ClamAV service. CareNest records money but never moves it, calculates no tax, compares allergy and
diet warnings by name only, and its alerts stay inside the application. The
[feature matrix](docs/feature-matrix.md) and [roadmap](docs/development-roadmap.md) give the
detail.

## Technology

Next.js 16 · React 19 · Tailwind CSS 4 · NestJS 12 · Prisma 7 · PostgreSQL 17 · Redis 8 · BullMQ ·
SeaweedFS (S3 API) · TypeScript · pnpm · Turborepo · Vitest · Playwright · Docker · Caddy

```text
apps/web          Next.js application and service worker
apps/api          NestJS REST API, Prisma schema, operator scripts
apps/worker       Background email and push delivery
packages/         ui, types, validation, permissions, api-client, constants, utilities, configs
tests/e2e         Browser tests
infrastructure/   Scripts and production deployment
docs/             Documentation
```

## Run locally

Requires Node.js 24 LTS (22.12 or later also works; Prisma does not support odd-numbered releases
such as 25), pnpm 10 and Docker with Compose.

```powershell
pnpm install
```

```powershell
pnpm setup:env
```

```powershell
pnpm infra:up
```

```powershell
pnpm db:deploy
```

```powershell
pnpm db:seed
```

```powershell
pnpm dev
```

| Service                  | Address                                                  |
| ------------------------ | -------------------------------------------------------- |
| Web                      | http://localhost:3000 (use `localhost`, not `127.0.0.1`) |
| API health               | http://localhost:4000/api/v1/health/ready                |
| API documentation        | http://localhost:4000/api/docs                           |
| Captured email (Mailpit) | http://localhost:8025                                    |
| PostgreSQL / Redis / S3  | 127.0.0.1:5440 / 6390 / 9100                             |

`pnpm infra:down` stops the services and keeps their data. The development server restarts when
code changes; a request made during a restart reports that the server is not available.

## Accounts

**Test accounts (development only).** `pnpm db:seed` creates or resets one fictional account for
each of the twenty roles, named `<role>@carenest.com`, and lists the sign-in details in
`docs/test-accounts.md` (not committed). Their password is `DEMO_PASSWORD` in `.env`. They sign in
through the normal form, and the seed refuses to run in production.

**Development login (local development only).** With `DEV_LOGIN_ENABLED=true`, `pnpm dev` shows
**Development login** under the Sign in button: choose a role and continue to enter that role's
test account without a password. Run `pnpm db:seed` first. It needs `NODE_ENV=development` and
localhost web addresses; a production server refuses to start with the setting.

**Testing roles as Super Admin (development and test only).** With `ROLE_TESTING_ENABLED=true`,
open **Role and location** at the foot of the sidebar, choose **Add roles and locations**, add one
role or all nineteen at a branch, then switch to any of them to use its dashboard. Switch back the
same way. Each addition and switch is audited. Production refuses the setting.

**First administrator of a real installation:**

```powershell
pnpm admin:create --email you@example.com --first Ada --last Lovelace
```

It prints a temporary password that must be changed at first sign-in. The Super Admin then creates
organizations and administrators; administrators create staff and family access.

## Roles

Super Admin · Admin · Care Manager · Caregiver · Nurse · Doctor · HR Manager · Guest/Family ·
Facility Manager · Branch Manager · Finance Officer · Pharmacist · Physiotherapist · Nutritionist ·
Kitchen Manager · Activities Coordinator · Inventory Officer · Maintenance Officer · Receptionist ·
Transportation Coordinator. See the [user guides](docs/user-guides.md) and
[permission matrix](docs/permission-matrix.md).

## Configuration

[.env.example](.env.example) documents every variable. `pnpm setup:env` creates `.env` with random
secrets; run again it only adds variables that are missing. The database password is applied when
the volume is first created, so changing it later requires changing it in PostgreSQL too.

## Database

Migrations are committed under `apps/api/prisma/migrations`. Create one with
`pnpm db:migrate --name <change>`, apply with `pnpm db:deploy`, check with `pnpm db:status`. Never
run `prisma migrate reset` or `db push` on data you need. See [database](docs/database/README.md).

## Checks

| Command                 | Covers                                                      |
| ----------------------- | ----------------------------------------------------------- |
| `pnpm check`            | Format, lint, types, unit tests, build                      |
| `pnpm test:integration` | API security, database, storage and worker (needs services) |
| `pnpm test:e2e`         | Browser, accessibility, layout and PWA tests                |
| `pnpm docs:reference`   | Regenerates the API reference and database diagrams         |

Run `pnpm build` before `pnpm test:e2e`. The browser tests build the web application themselves but
serve the API and worker from their last build.

Integration tests use a `carenest_test` database; browser tests recreate `carenest_e2e` on every
run. For browser tests, install Chromium with `pnpm exec playwright install chromium`, or use
installed Edge with `$env:PLAYWRIGHT_CHANNEL='msedge'`.

## Backups

```powershell
pnpm db:backup
```

```powershell
pnpm db:backup:verify
```

```powershell
pnpm db:backup:objects
```

Backups are encrypted when `BACKUP_ENCRYPTION_KEY` is set (required in production). See
[backup and recovery](docs/backup-and-recovery.md).

## Deployment

Container images and a single-server Compose installation with HTTPS are in
`infrastructure/deploy`. Follow [deployment](docs/deployment.md), including release and rollback.

## Documentation

| Subject      | Documents                                                                                                                                                                                                                                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status       | [Completion tracker](docs/FINAL_COMPLETION_TRACKER.md), [acceptance](docs/acceptance.md), [features](docs/feature-matrix.md), [roadmap](docs/development-roadmap.md), [audit](docs/implementation-audit.md), [tests](docs/TEST_REPORT.md), [performance](docs/PERFORMANCE_REPORT.md), [changelog](CHANGELOG.md) |
| Design       | [Architecture](docs/architecture/README.md), [decisions](docs/architecture-decisions.md), [interface](docs/ui-design-system.md)                                                                                                                                                                                 |
| Reference    | [API](docs/api-reference.md), [database](docs/database/README.md), [diagrams](docs/database/diagrams.md), [permissions](docs/permissions/README.md)                                                                                                                                                             |
| Using it     | [User guides](docs/user-guides.md), [workflows](docs/workflows.md), [daily reports](docs/daily-resident-reports.md), [installing the app](docs/pwa.md)                                                                                                                                                          |
| Operating it | [Deployment](docs/deployment.md), [backups](docs/backup-and-recovery.md), [incidents](docs/incident-response.md), [integrations](docs/integrations.md), [administrator guide](docs/ADMIN_GUIDE.md), [release checklist](docs/RELEASE_CHECKLIST.md)                                                              |
| Trust        | [Security](docs/security/README.md), [privacy](docs/privacy.md), [AI limitations](docs/ai.md), [clinical safety](docs/CLINICAL_SAFETY_REVIEW.md)                                                                                                                                                                |

## Screenshots

Screenshots with fictional data are in `docs/screenshots`.

## Licence and contact

No licence has been chosen, so no permission to use or distribute is granted by this repository.
Developed by NovaCore Techs.
