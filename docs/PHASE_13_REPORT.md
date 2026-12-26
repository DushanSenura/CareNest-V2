# Phase 13: Meals, nutrition and kitchen

26 December 2026. **Built and tested.** The items in the brief's Phase 13 list are implemented, with
the readings noted under Limitations.

## Added to the existing module

| Area           | What it does                                                                                             |
| -------------- | -------------------------------------------------------------------------------------------------------- |
| Diet plans     | Intolerances, religious and cultural requirements, feeding assistance, energy, protein and other targets |
| Templates      | A nutritionist saves a plan as a starting point for another resident's draft                             |
| Meals          | Morning and afternoon snacks; monthly menu view                                                          |
| Kitchen        | Ready-by and serving time per meal; production list by dish and texture                                  |
| Serving        | A refused meal is recorded apart from a missed one                                                       |
| Monitoring     | Food, fluid and observations between meals; daily fluid totals; weight change over thirty days; notices  |
| Safety warning | A recorded intolerance raises a warning on a meal, which needs review like the others                    |

## Technical changes

- **Database:** `20261226100000_nutrition_completion`, additive only. Run `pnpm db:deploy`.
- **API:** `GET`, `POST` and `PUT /nutrition/templates`, `POST /nutrition/residents/:id/entries`
  and `PUT /meals/times`. See the [API reference](api-reference.md).
- **Permissions:** no new permissions.
- **Records:** intake entries are only ever added to; the database refuses edits and deletions.

## Clinical safeguards

- Targets are typed in by the nutritionist. Nothing is calculated or recommended.
- Notices state facts against the resident's own fluid target, and count missed and refused meals.
  They apply no clinical threshold.
- A day with nothing recorded is reported as such, not as nothing drunk.

## Test results

| Check                           | Result                 |
| ------------------------------- | ---------------------- |
| Lint, type check, format, build | Passed                 |
| Unit tests                      | 369 passed             |
| Integration tests               | 687 passed, 1 skipped  |
| Schema against migrations       | No difference          |
| Browser tests                   | 333 passed, 77 skipped |

The new screens were checked by the browser tests, including accessibility and narrow screens, but
not reviewed by eye.

## Limitations

- The clinical warning rules match recorded names only and still need review by a qualified person
  before real data.
- "Kitchen stock integration" is the kitchen's own stock ledger and the ingredients needed for a
  meal. Purchases are not received into it automatically (Phase 15), and preparing a meal does not
  deduct stock.
- "Additional meals" use the one "Other snack or extra meal" slot.
- A preparation schedule is one ready-by and serving time per meal, the same every day.
- A monthly menu is viewed by month and edited a day at a time.
- Nutrition-related alerts are the notices on a resident's nutrition record; nothing is sent.
- There is no separate kitchen staff page or ingredient batch tracking.
