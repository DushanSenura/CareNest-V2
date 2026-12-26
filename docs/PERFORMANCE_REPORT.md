# Performance report

26 December 2026. Run with `pnpm --filter @carenest/api test:performance`.

**Machine:** Intel Core i9-14900HX (32 threads), 16 GB, Windows 11; PostgreSQL and Redis in Docker;
API and load generator in one process. A developer laptop, not a production server.

**Data:** one facility, 1,000 residents, 360,000 care records (180 days). 100 requests per endpoint.

| Request                         | 1 at once p50 / p95 (ms) | 10 at once p50 / p95 (ms) |
| ------------------------------- | ------------------------ | ------------------------- |
| Resident list                   | 12 / 20                  | 63 / 125                  |
| Resident search                 | 12 / 15                  | 56 / 61                   |
| Resident profile                | 19 / 27                  | 91 / 118                  |
| Resident care records           | 17 / 23                  | 72 / 84                   |
| Care checklist (whole facility) | 46 / 71                  | 369 / 428                 |
| Daily reports list              | 30 / 47                  | 116 / 151                 |
| Dashboard trends                | 201 / 231                | 1427 / 1542               |
| Daily care report, 30 days      | 11 / 17                  | 49 / 70                   |
| Demographics report             | 14 / 22                  | 78 / 88                   |

Every request answered 200.

## Findings

- Dashboard trends is the slowest request: it runs several six-month counts at once and ten
  concurrent dashboards queue for database connections. Caching it for a few minutes is the
  obvious improvement; it has not been done. One rewrite of its care-record count was tried and
  was not faster.
- Not measured: browser rendering, several facilities, sustained load, a production server, or
  memory over time.
