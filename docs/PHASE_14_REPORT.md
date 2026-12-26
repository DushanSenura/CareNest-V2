# Phase 14: Activities, visitors and transportation

26 December 2026. The items in the brief's Phase 14 list are implemented, with the readings noted
under Limitations.

## Added to the existing module

| Area              | What it does                                                                    |
| ----------------- | ------------------------------------------------------------------------------- |
| Activity staff    | Other staff can help alongside the leader; it shows in their calendar           |
| Visitor profiles  | The desk corrects a name or phone and records consent to keep contact details   |
| Visitor reports   | Visits, check-ins, visitors, outside-hours visits and restrictions for a period |
| Pick-up, drop-off | The times a resident was collected and set down are recorded during a trip      |
| Availability      | Which vehicles and drivers are free for a time, and why the others are not      |
| Vehicle faults    | A fault goes to the maintenance team and can take the vehicle out of service    |

## Technical changes

- **Database:** `20261226110000_engagement_completion`, additive only. Run `pnpm db:deploy`.
- **API:** `PUT /visitors/:id`, `GET /visits/report`, `GET /transport/availability`,
  `POST /transport/trips/:id/boarding` and `POST /transport/vehicles/:id/faults`. See the
  [API reference](api-reference.md).
- **Permissions:** no new permissions.

## Safeguards

- Saving a visitor without consent removes the phone number.
- The visitor report names no visitor or resident.
- A vehicle stays out of service until a transport coordinator returns it to use; finishing the
  maintenance work does not do it.

## Test results

| Check                           | Result                |
| ------------------------------- | --------------------- |
| Lint, type check, format, build | Passed                |
| Unit tests                      | 369 passed            |
| Integration tests               | 690 passed, 1 skipped |
| Schema against migrations       | No difference         |
| Browser tests                   | See below             |

The full browser run had 330 passed, 77 skipped and 3 failed. All three were one accessibility
fault, a button label on the new fleet screen. After the fix, the two affected test files were rerun
(38 passed, 26 skipped); the whole suite was not run again.

The new screens were not reviewed by eye.

## Limitations

- Consent covers keeping contact details. It is recorded by the desk, not signed by the visitor.
  Visitors already on file show as not recorded, and their details are kept until someone saves the
  profile without consent.
- A booking or walk-in can still take a phone number before consent is recorded.
- Activity categories are a fixed list.
- The visitor badge is the printable pass; there is no badge printer or photograph.
- Activity and transport notifications are not sent, and vehicle document files are not stored
  (their expiry dates are).
- Family self-booking belongs to Phase 17. Live vehicle tracking is not built.
