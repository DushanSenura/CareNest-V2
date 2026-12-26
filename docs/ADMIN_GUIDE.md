# Administrator guide

Day-to-day settings. Screen-by-screen help for every role is in [user-guides.md](user-guides.md);
installation is in [deployment.md](deployment.md).

## Organization administrator

| Task                                          | Where                                                                              |
| --------------------------------------------- | ---------------------------------------------------------------------------------- |
| Name, logo, usual time zone, storage used     | Organization profile → Settings                                                    |
| Allow offline care drafts                     | Organization profile → Settings. Read [the policy](security/offline-data.md) first |
| Require a second person to approve care plans | Organization profile → Settings                                                    |
| Facilities, types and branches                | Facilities                                                                         |
| Accounts and roles                            | Users; privileged roles need a second person's approval                            |
| Work alerts                                   | Alerts; clinical kinds also need approval by someone qualified                     |

## Platform administrator

| Task                                                           | Where                                                                                   |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Sign-in policy: second factor, password length, session limits | Platform settings                                                                       |
| Backup schedule and retention                                  | Backups. Restoring is done on the server: [backup and recovery](backup-and-recovery.md) |
| Plans and limits                                               | Subscriptions. Limits stop additions, never access to records                           |
| Security events, access reviews, sessions                      | Security events, Access reviews, Sessions                                               |
| Audit log and its integrity check                              | Audit logs                                                                              |

## Server settings

Virus scanning (`CLAMAV_HOST`), email, push keys and providers are environment variables. See
[deployment.md](deployment.md) and `.env.example`. Without `CLAMAV_HOST`, uploads are not scanned.
