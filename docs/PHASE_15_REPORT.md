# Phase 15: Inventory, procurement and maintenance

26 December 2026. The items in the brief's Phase 15 list are implemented, with the readings noted
under Limitations.

## Added to the existing modules

| Area               | What it does                                                                   |
| ------------------ | ------------------------------------------------------------------------------ |
| Suppliers          | Categories, products and prices, contracts, documents and transaction history  |
| Procurement report | Requests, orders, deliveries, returns, value by supplier and supplier invoices |
| Write-offs         | Damaged and expired stock are recorded as their own movements                  |
| Kitchen            | Stock is handed from stores to the kitchen's own stock                         |
| Assets             | Assignment to a person or department, documents and how an asset was disposed  |
| Work orders        | Can name a bed, a vehicle or a part of the building                            |

## Technical changes

- **Database:** `20261226120000_supply_completion`, additive only. Run `pnpm db:deploy`.
- **API:** supplier detail, products, contracts and documents under `/procurement`,
  `GET /procurement/report`, `POST /inventory/stock/kitchen-transfers` and asset documents under
  `/assets`. See the [API reference](api-reference.md).
- **Permissions:** no new permissions. Writing stock off needs `inventory.adjust`.

## Safeguards

- A handover takes the goods out of the inventory ledger and adds them to the kitchen ledger in one
  transaction, so they are never counted twice. The pharmacy ledger is unchanged.
- Uploads are accepted by their content (PDF, PNG or JPEG, up to 8 MB), downloads are authorized and
  recorded, and documents are archived, never deleted.
- A batch can be written off as expired only after its expiry date.

## Test results

| Check                           | Result                 |
| ------------------------------- | ---------------------- |
| Lint, type check, format, build | Passed                 |
| Unit tests                      | 369 passed             |
| Integration tests               | 693 passed, 1 skipped  |
| Schema against migrations       | No difference          |
| Browser tests                   | 335 passed, 77 skipped |

An earlier integration run found that the maintenance routines list returned an error; it was fixed
before the run above.

The new screens were not reviewed by eye.

## Limitations

- The amount added to the kitchen is typed in; units are not converted.
- "Clinical supplies" and "facility operations" are served by stock locations and issues. Parts used
  on a work order are recorded as its costs and are not deducted from stock.
- An asset is assigned by name, not linked to a staff record.
- Contracts can be added but not edited, and nothing is sent when one nears its end.
- Preventive schedules cover rooms and assets; vehicles keep their service due date.
- Uploaded files are not scanned for malware.
