# Backup and recovery

## What must be kept

| Item                    | How                                               |
| ----------------------- | ------------------------------------------------- |
| Database                | `backup.js`                                       |
| Stored files            | `backup.js objects`                               |
| `.env` secrets          | A secret manager, or a sealed copy off the server |
| `BACKUP_ENCRYPTION_KEY` | **Separately from the backups**                   |

Without `AUDIT_HMAC_KEY` restored audit records cannot be verified; without `MFA_ENCRYPTION_KEY`
every user must enrol again. Redis holds queues and rate limits only.

## Development

```powershell
pnpm db:backup
```

```powershell
pnpm db:backup:verify
```

```powershell
pnpm db:backup:objects
```

Files are written to `infrastructure/backups` (not committed), encrypted when
`BACKUP_ENCRYPTION_KEY` is set.

## Production

The `backup` service in the deployment runs all three as often as the schedule under **Backups**
says (daily by default), looking every 15 minutes and retrying a failure at the next look. The
database backup is restored into a temporary database, which is then dropped. Results appear under
**Backups** and in the metrics, and platform administrators are notified when the last backup
failed or none has succeeded for two periods.

The same page sets how many days database backups are kept (0, the default, keeps all). Nothing is
removed until there are seven verified backups, and the newest seven verified ones are never
removed. Copied stored files are never removed.

Run one now:

```bash
docker compose --env-file infrastructure/deploy/.env -f infrastructure/deploy/compose.yml \
  run --rm backup node dist/scripts/backup.js
```

**CareNest does not copy backups off the server.** Set up a copy to another site and independent
monitoring: if the whole server is lost, so is the application's own alert. Encrypted files use
AES-256-GCM and are refused if changed or if the key is wrong.

## Restoring

Restoring replaces data. Practise on a separate installation, and get approval before doing it on
a real one. Work from a copy of the backup folder.

In the commands below, `compose` means
`docker compose --env-file infrastructure/deploy/.env -f infrastructure/deploy/compose.yml`.

1. Stop everything that writes: `compose stop proxy web api worker backup`.
2. Take a last backup of the damaged database if it can still be read.
3. Decrypt the chosen file into a temporary place:

   ```bash
   compose run --rm backup node dist/scripts/backup.js \
     decrypt carenest-YYYYMMDDHHMMSS.dump.enc /backups/restore.dump
   ```

4. Restore into a **new** database, leaving the old one in place:

   ```bash
   compose run --rm backup sh -c 'export PGPASSWORD="$(node -p "decodeURIComponent(new URL(process.env.DATABASE_URL).password)")";
     createdb -h postgres -U carenest carenest_restored &&
     pg_restore -h postgres -U carenest --no-owner --exit-on-error -d carenest_restored /backups/restore.dump'
   ```

5. Set `POSTGRES_DB=carenest_restored` in the environment file and run `compose up -d`.
6. Restore missing files:
   `compose run --rm backup node dist/scripts/backup.js objects-restore`. Existing files are never
   overwritten.
7. Delete `/backups/restore.dump`.
8. Sign in, run **Audit logs → Verify integrity**, and check recent records with the staff who
   made them. Work recorded after the backup is lost and must be re-entered from paper.

## Recovery objectives

With daily backups, up to a day of work can be lost. If that is too much, add PostgreSQL
write-ahead log archiving, which is not configured here. No recovery time has been measured with
production-sized data.
