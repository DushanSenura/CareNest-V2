# Architecture

## Overview

```mermaid
flowchart LR
  B[Browser] -->|same origin| W[Next.js web]
  W -->|/api rewrite| A[NestJS API]
  A --> P[(PostgreSQL)]
  A --> R[(Redis)]
  A --> S[(Private S3 storage)]
  K[Worker] --> R
```

A modular monolith. Each business domain becomes a folder under `apps/api/src/modules` and
`apps/web/src/features` in the phase that implements it; empty placeholder folders are not created.

| Layer                          | Location                                     |
| ------------------------------ | -------------------------------------------- |
| Presentation                   | `apps/web`, API controllers                  |
| Application and business logic | API module services                          |
| Data access                    | Prisma, through module services              |
| Infrastructure                 | `apps/api/src/infrastructure`, `apps/worker` |
| Shared contracts               | `packages/*`                                 |

The web app never connects to the database, Redis or storage.

## API conventions

- Base path `/api/v1`. OpenAPI UI at `/api/docs` when `API_DOCS_ENABLED=true`.
- Success: `{ success: true, data, meta: { requestId, timestamp } }`.
- Failure: `{ success: false, error: { code, message, details? }, meta }`.
- `x-request-id` correlates a request with its logs.
- All responses send `Cache-Control: no-store`.

## Decisions

See [architecture decisions](../architecture-decisions.md).
