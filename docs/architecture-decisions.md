# Architecture decisions

## Phases 1 and 2

1. **Same-origin API through a Next.js rewrite.** Keeps future session cookies first-party. The
   rewrite target is fixed at build time (`API_INTERNAL_URL`).
2. **ES modules everywhere.** NestJS 12 ships as ESM.
3. **Vitest only; no Jest.** The brief lists both. One runner avoids duplicate tooling, and Jest's
   ESM support is weaker.
4. **TypeScript 5.9, ESLint 9.** TypeScript 7 and ESLint 10 are newer than parts of the toolchain
   support.
5. **Prisma 7.10, not the 8.0 release candidate** published under npm's `latest` tag.
6. **SeaweedFS instead of MinIO** for local S3-compatible storage; the MinIO community images are
   no longer being updated. The application uses only the S3 API.
7. **Nonce-based Content Security Policy.** Pages therefore render per request. `style-src` allows
   inline styles for animation and positioning libraries.
8. **No wildcard permissions.** See [permissions](../permissions/README.md).

9. **Zod validates API requests**, replacing the class-validator and class-transformer pair in the
   brief, so web forms and the API share one definition (`packages/validation`). OpenAPI request
   bodies are generated from the same schemas.
10. **Server-checked cookie sessions.** A short JWT identifies the session; role, scope and
    revocation are read from the database on each request.
11. **Roles and permissions live in code** and are mirrored into the database at start-up.
12. **Email goes through a queue**; the worker sends it. Mailpit captures it locally.
13. **Browser tests use ports 3100 and 4100** and their own database, so they can run beside
    `pnpm dev`.

Records 6 (SeaweedFS instead of MinIO), 3 (no Jest) and 9 (Zod instead of class-validator) depart
from the written brief and can be reversed on request.

## Version 2

14. **One set of pages for twenty portals.** `app/[portal]` serves every role under its own prefix;
    navigation is filtered by permission. No page is duplicated per role.
15. **Several roles per account, one in use.** Permissions are never combined across roles. The
    choice is stored on the server session and re-checked on every request.
16. **All roles of an account stay in one organization**, platform administration is never combined
    with a tenant role, and payroll preparation and approval cannot be held together.
17. **An account is manageable only if every role it holds is**, so no administrator can reset or
    suspend someone whose authority reaches beyond their own.
18. **Facility and branch switching only narrows** what the role already covers.
19. **Menus list implemented pages only.** Planned menus live in the
    [feature matrix](feature-matrix.md), not in the interface.
20. **Layout preferences use Zustand with browser storage**; no personal or record data.
21. **Sign-in has no shortcut.** The demonstration endpoint was removed; seeded test accounts use
    the normal form and cannot be seeded in production.

22. **The page is the only scroll container.** The sidebar is pinned beside it, which keeps browser
    scroll restoration and mobile address-bar behaviour.
23. **Dashboard layout uses container queries**, so it follows the space left by the sidebar.
24. **Charts use Recharts**, with one shared axis for series that count the same thing, and a text
    or table alternative.

## Facility and branch

An **organization** is the customer and the isolation boundary. A **facility** is a residence with
an address, time zone and capacity. A **branch** is an operating subdivision of one facility (a wing
or unit) with its own staff assignments. A branch always belongs to the organization of its
facility; the database enforces this. Buildings, floors, rooms, beds and departments are not
modelled yet.

## Clinical and medication records

- Narrative clinical documents share one signed, versioned store with a definition per kind, which
  drives validation and forms. Measurements, stock and doses have their own tables.
- Critical medication writes combine a request key, locks and database constraints, so a lost reply
  or two users cannot duplicate a dose or a stock change.
- Emergency alerts are polled; real-time delivery waits for the communication phase.

## Meals, activities and transport

- Meal warnings are computed from current records every time they matter, and a review is valid only
  for the exact warnings the reviewer saw.
- Visiting hours come from the facility settings; an exception needs a written reason.
- Trip progress is recorded by people. No tracking provider is integrated.

## Money and stock

- The ledger is double entry. Records such as invoices keep their own state for the interface; the
  journal is the audit trail and the source of cash and revenue figures.
- Amounts are decimals with a currency and are never converted or summed across currencies.
- No payment provider ships with the project. An adapter implements `PaymentProvider` and is
  registered only after its documentation and merchant account are verified.

## Communication, reports and scheduled work

- Messages and counts are polled. WebSockets wait for a deployment that needs them.
- Email goes through the existing queue; the delivery record takes the job's ID and learns the
  outcome from queue events.
- Scheduled announcements and reports run from a one-minute timer in the API. Each item is claimed
  with a conditional update, so several instances do not repeat it.
- The XLSX and PDF writers are small and local, avoiding large dependencies for plain tables.

## Installable application, integrations and deployment

- The service worker is a short script of our own, served per build, so that its caching rules can
  be read and tested. Serwist is not used.
- External services sit behind small provider interfaces with empty registries. Nothing is
  simulated in the running application.
- Containers: one Dockerfile with a target per service. Caddy ends HTTPS and routes `/api` to the
  API so client addresses are correct. Migrations run as their own step before the API.
- Releases publish images on request; nothing deploys or migrates by itself.

## Dependencies not used

TanStack Table, FullCalendar, Socket.IO, Serwist, Motion beyond existing transitions and Class
Transformer were not needed.
