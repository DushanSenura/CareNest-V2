# Incident response (security and service)

For incidents affecting the system. Care incidents about residents are recorded inside CareNest
and follow your organization's care procedures.

**Fill in before going live:** incident lead, deputy, data protection contact, hosting contact,
and the legal deadline for notifying a data breach where you operate.

## First hour

1. Write down the time, what was seen and by whom. Keep this log outside the affected server.
2. If residents' care depends on the system, switch to paper procedures.
3. Contain, choosing the smallest step that stops harm:

| Situation                   | Action                                                        |
| --------------------------- | ------------------------------------------------------------- |
| One account misused         | Suspend it, end its sessions, review its audit entries        |
| Many sessions suspect       | Change `JWT_ACCESS_SECRET` and `CSRF_SECRET`, restart the API |
| Changes must stop           | Turn on maintenance mode (reading continues)                  |
| Server compromised          | Disconnect it from the network; do not delete anything        |
| Device key leaked           | Replace the key or disable the device                         |
| Family access wrongly given | Revoke the link; check `family.viewed` and download entries   |

## Preserve evidence

- Take a backup before changing data: `backup.js`.
- Export the audit log for the period and run **Verify integrity**.
- Keep container logs (`docker compose logs --timestamps`).
- **Never** change `AUDIT_HMAC_KEY` without keeping the old one: earlier records would no longer
  verify.

## Recover

- Rotate every secret that may have been exposed: database, Redis, storage, SMTP, VAPID, metrics.
  `MFA_ENCRYPTION_KEY` cannot be changed without every user enrolling again. A backup key change
  does not re-encrypt old backups.
- Restore only if data is damaged: [backup and recovery](backup-and-recovery.md).
- Watch security events closely afterwards.

## Afterwards

Notify people and authorities as the law requires. Record the cause, what was affected, what was
done and what will change.

## Monitoring to set up

Alert on: `carenest_dependency_up == 0`, `carenest_worker_up == 0`, growing failed queue jobs, many
`4xx` or any sustained `5xx`, `carenest_backup_age_seconds` over a day or missing, and a restore
check older than a week or missing. CareNest sends no alerts of its own.
