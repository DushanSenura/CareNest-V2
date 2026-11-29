# Production deployment

> **Do not hold real care data** until independent security, clinical workflow and compliance
> reviews are complete. See the [acceptance checklist](acceptance.md).

A single-server container installation. It has been run locally; it has **not** been run on a
public server.

```mermaid
flowchart LR
  I[Internet] -->|443| C[Caddy proxy]
  C -->|/api| A[API]
  C --> W[Web]
  A --> P[(PostgreSQL)]
  A --> R[(Redis)]
  A --> S[(File storage)]
  K[Worker] --> R
  K --> M[Mail and push services]
  B[Backup] --> P
  B --> S
```

Only the proxy publishes ports. The database and storage networks have no outside route.

## Requirements

- A Linux server with Docker and Compose, encrypted disks, and a firewall allowing 80 and 443.
- A host name pointing at the server.
- A mail server that accepts your messages.
- Somewhere off the server for backups.

## Environments

Keep development, staging and production on separate servers or at least separate Compose
projects (`COMPOSE_PROJECT`), each with its own environment file, secrets and volumes. Never copy
production data into another environment, and never seed test accounts into production (the seed
refuses).

## First installation

```bash
pnpm setup:env:production      # writes infrastructure/deploy/.env with new secrets
```

Without Node on the server, copy `production.env.example` to `.env` and fill every `change-me`
value with `openssl rand -hex 32`, and the VAPID pair with `npx web-push generate-vapid-keys`.

Edit `SITE_ADDRESS`, `APP_URL`, `SMTP_*` and `BACKUP_PATH`. Prefer supplying secrets from a secret
manager. Then:

```bash
alias compose='docker compose --env-file infrastructure/deploy/.env -f infrastructure/deploy/compose.yml'
compose build
compose up -d
compose ps
compose exec api node dist/scripts/create-super-admin.js \
  --email you@example.com --first Ada --last Lovelace
```

The last command prints a temporary password. Sign in, change it and turn on two-step sign-in.

A backup folder given as a host path must be writable by user 1000.

## Checks

| Check               | How                                                                                            |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| Liveness, readiness | `https://HOST/api/v1/health/live` and `/health/ready`                                          |
| Containers          | `compose ps` shows each as healthy                                                             |
| Worker, queues      | **System health**                                                                              |
| Email               | **Integrations → test**                                                                        |
| Backups             | **Backups**                                                                                    |
| Metrics             | From inside the network: `api:4000/api/v1/metrics` with `Authorization: Bearer $METRICS_TOKEN` |

The proxy does not publish the metrics path. Join a monitoring container to the `front` network.
Logs are JSON on standard output, rotated by Docker; they contain no bodies, headers or query
strings.

## Releasing a new version

1. Read the new migrations. **Any statement that drops or rewrites data needs written approval**
   and a tested restore. CI checks that migrations match the schema, not that they are safe.
2. Back up and verify:
   `compose run --rm backup sh -c 'node dist/scripts/backup.js && node dist/scripts/backup.js verify'`.
3. Set `VERSION` to the new tag; `compose build` (or pull published images).
4. `compose up -d`. The `migrate` service applies committed migrations before the API starts; if
   it fails, the new API does not start.
5. Run the checks above.

Images are published by the **Release images** workflow, started by a person. Protect its
`production` environment with required reviewers. Nothing deploys automatically.

## Rolling back

- **No migration in the release:** set the previous `VERSION` and `compose up -d`.
- **With migrations:** migrations only go forward. The previous application usually runs against a
  schema with additions; test this in staging first. If data was changed, restore the backup into
  a new database ([recovery](backup-and-recovery.md)); work since the backup is lost.
- Never run `prisma migrate reset` or `db push`.

## Network and secrets

- Caddy obtains certificates and replaces any `X-Forwarded-For`, so `TRUST_PROXY_HOPS=1`. If you
  put another proxy or a load balancer in front, configure Caddy's trusted proxies, otherwise all
  clients share one rate-limit address.
- SeaweedFS internal ports are unauthenticated: keep the storage network private. For larger
  installations use a managed database and object storage.
- Rotating secrets: see [incident response](incident-response.md). The environment file holds
  every secret; restrict it to the deploying user (`chmod 600`).

## Not provided

High availability, horizontal scaling configuration, WAL archiving, a monitoring system, log
aggregation, alerting, a web application firewall and automatic security updates.
