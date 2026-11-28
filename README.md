# CareNest — Senior Residence Management System

Version 2.0.0, by NovaCore Techs. A web application for senior residence operations and care.

**Status: Phase 3 of 20.** Sign-in, twenty roles, accounts, organizations, facilities, branches
and the application shell work. There are no resident, clinical, medication, finance or other
operational modules yet. Do not enter real data. See the [feature matrix](docs/feature-matrix.md)
and [roadmap](docs/development-roadmap.md).

## Stack

Next.js 16 · React 19 · Tailwind CSS 4 · NestJS 12 · Prisma 7 · PostgreSQL 17 · Redis 8 · BullMQ ·
SeaweedFS (S3 API) · TypeScript · pnpm · Turborepo · Vitest · Playwright

## Structure

```text
apps/web        Next.js application
apps/api        NestJS REST API and Prisma schema
apps/worker     Background jobs (email, heartbeat)
packages/       ui, types, validation, permissions, api-client, constants, utilities, configs
tests/e2e       Browser tests
infrastructure/ Scripts
docs/           Architecture, database, security, permissions
```

## Requirements

- Node.js 24 LTS (22.12 or later also works). Prisma does not support odd-numbered releases such as 25.
- pnpm 10
- Docker with Compose

## Run locally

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

`pnpm infra:down` stops the services and keeps their data.

## Accounts

**Test accounts (development only).** `pnpm db:seed` creates or resets one fictional account for
each of the twenty roles, named `<role>@carenest.com`, and lists the sign-in details in
`docs/test-accounts.md` (not committed). Their password is `DEMO_PASSWORD` in `.env`. They sign in through the normal form, and the seed refuses to run in
production.

**First administrator of a real installation:**

```powershell
pnpm admin:create --email you@example.com --first Ada --last Lovelace
```

It prints a temporary password that must be changed at first sign-in. The Super Admin then creates
organizations and administrators; administrators create staff.

## Roles

Super Admin · Admin · Care Manager · Caregiver · Nurse · Doctor · HR Manager · Guest/Family ·
Facility Manager · Branch Manager · Finance Officer · Pharmacist · Physiotherapist · Nutritionist ·
Kitchen Manager · Activities Coordinator · Inventory Officer · Maintenance Officer · Receptionist ·
Transportation Coordinator. See the [permission model](docs/permissions/README.md).

## Environment variables

[.env.example](.env.example) documents every variable. `pnpm setup:env` creates `.env` with random
secrets; run again it only adds variables that are missing. The database password is applied when
the volume is first created, so changing it later requires changing it in PostgreSQL too.

## Checks

| Command                 | Covers                                                      |
| ----------------------- | ----------------------------------------------------------- |
| `pnpm check`            | Format, lint, types, unit tests, build                      |
| `pnpm test:integration` | API security, database, storage and worker (needs services) |
| `pnpm test:e2e`         | Browser tests (needs services and `pnpm build`)             |

Integration tests use a `carenest_test` database; browser tests recreate `carenest_e2e` on every run. For browser tests, install
Chromium with `pnpm exec playwright install chromium`, or use installed Edge by setting
`$env:PLAYWRIGHT_CHANNEL='msedge'`.

## Documentation

- [Implementation audit](docs/implementation-audit.md)
- [Feature matrix](docs/feature-matrix.md) and [roadmap](docs/development-roadmap.md)
- [Architecture](docs/architecture/README.md) and [decisions](docs/architecture-decisions.md)
- [Permission matrix](docs/permission-matrix.md)
- [Database and migrations](docs/database/README.md)
- [Security model](docs/security/README.md)
- [Permissions](docs/permissions/README.md)

## Not available yet

Staff, HR and the later modules (from Phase 11), notifications and messaging (Phase 17), PWA
installation and offline behaviour (Phase 19), deployment configuration and user guides (Phase 20).

Clinical, medication and emergency features have automated tests only. They have not been reviewed
by a clinician, pharmacist or safety assessor and must not be relied on for real care yet.
Emergency alerts stay inside CareNest and contact no outside service.

Dashboard screenshots are in `docs/screenshots/phase-4/`. To regenerate them:

```powershell
$env:CAPTURE_SCREENSHOTS='1'; pnpm test:e2e tests/e2e/screenshots.spec.ts --project=desktop
```

## License and author

Proprietary; no open-source license has been chosen. Developed by NovaCore Techs.
