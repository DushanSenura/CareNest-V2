# Changelog

Notable changes. Each phase has a report in `docs/`.

## Unreleased

### After Phase 20

- Feature flags: platform states, plan exclusions, organization and facility choices, history. A
  switched-off module loses its permissions, so the API and the screens both refuse it. Care,
  medication, incidents and alerts cannot be switched off. A facility's choice applies to its staff
  and to anyone who has switched their context to it.
- Files on supplier invoices.
- Fixed: replacing or removing a staff or resident photograph could request the old picture while
  it was being deleted (404 or 500). A missing stored file now answers 404.
- Fixed: offline care entries are retried until sent, not only when the connection next changes.

### Phases 18–20

- Nine more reports, a branch filter and dashboard trends.
- Sign-in policy, new-browser and lockout notices, optional virus scanning.
- Organization settings, facility types, storage limits, backup schedule and alerts.
- Optional offline care drafts.
- Resident photographs, document previews, optional second reviewer for care plans, trip and
  activity notices.
- Performance measurement, safety review and release documents.

### Phases 11–17

Accounts, roles and platform administration; daily care; meals; activities, visitors and
transport; inventory, procurement and maintenance; finance and billing; communication, alerts and
the family portal.
