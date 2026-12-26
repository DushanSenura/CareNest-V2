# Phase 18: Reporting, security administration and platform configuration

26 December 2026.

## Added

| Area                  | What it does                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reports               | Nine more: demographics, rooms and beds, care plans, daily care completion, observations, pharmacy stock, meals, procurement, financial performance; branch filter |
| Dashboards            | Six months of admissions, incidents, care records, flagged vital signs, leave, money received and work orders, each shown only to its readers                      |
| Sign-in policy        | Second factor for privileged roles, password length, idle and session limits, audit retention period                                                               |
| Suspicious sign-in    | A notice for a new browser or address; administrators are told of lockouts                                                                                         |
| Virus scanning        | Optional ClamAV service; while configured, an upload that cannot be scanned is refused                                                                             |
| Organization settings | Display name, logo, usual time zone, offline drafts, care-plan second reviewer                                                                                     |
| Facility type         | Recorded on each facility                                                                                                                                          |
| Storage               | Usage shown; an upload beyond the plan's allowance is refused                                                                                                      |
| Backups               | Schedule, retention, failure and overdue alerts                                                                                                                    |

## Database

`20261226150000_platform_configuration`, additive: `facilities.kind`, `organization_settings`.

## Permissions

No new permissions. Sign-in and backup policy need `platform_settings.manage`; organization
settings need `facilities.manage` across the whole organization.

## Not built

- A general feature-flag system: only the AI, offline drafts and virus scanning switches exist.
- Master-data management screens and webhook configuration in the application; webhook secrets and
  providers are set in the environment.
- Audit records past the retention period are counted and never deleted.
- Saved and scheduled reports do not remember a branch.

## Verification

See [TEST_REPORT.md](TEST_REPORT.md). The scanner was also checked against a real ClamAV 1.4
daemon: the EICAR test string was reported and a clean sample passed.
