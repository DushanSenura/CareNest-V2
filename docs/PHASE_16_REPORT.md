# Phase 16: Finance, billing and payments

26 December 2026. The brief's Phase 16 list is implemented, with the readings noted under
Limitations. No payment provider is connected, so no online payment can be taken.

## Decisions taken for this phase

| Question                | Decision                                                        |
| ----------------------- | --------------------------------------------------------------- |
| Tax                     | Named rates added on top of charges; none preset                |
| Approval before issue   | An organization setting, off until an administrator turns it on |
| Charging completed work | The finance officer picks the records and enters the price      |
| Subscription billing    | Monthly platform invoices and payments recorded by hand         |

## Added to the existing modules

| Area           | What it does                                                                    |
| -------------- | ------------------------------------------------------------------------------- |
| Accounts       | Billing contacts, agreements and a statement with a running balance             |
| Tax            | Rates on charges, invoice lines and room charges; kept apart in the ledger      |
| Completed work | Finished trips, therapy sessions and consultations can each be billed once      |
| Invoices       | Optional second-person approval, PDF, overdue reminders and history             |
| Credit notes   | Numbered when a credit is approved, with a PDF                                  |
| Expenses       | Attached files                                                                  |
| Reports        | By resident, facility and branch, and expense category, each exportable as CSV  |
| Subscriptions  | Platform invoices, payments, reversals, renewal and a configurable grace period |

Nursing and consultation were added to the kinds of charge. Recording payments, refunds,
reconciliation and the ledger were already in place.

## Technical changes

- **Database:** `20261226130000_finance_completion`, additive apart from replacing one check
  constraint and the function that protects issued invoices. Run `pnpm db:deploy`.
- **API:** tax rates, billing settings, accounts, statements, approval, reminders and PDFs under
  `/finance`; grace period, renewal, platform invoices and payments under `/subscriptions`. See the
  [API reference](api-reference.md).
- **Email:** a new `invoice-reminder` message. Restart the worker after updating.
- **Permissions:** no new permissions. Changing billing rules needs `facilities.manage` for the
  whole organization.

## Safeguards

- The person who wrote or last changed a draft cannot approve it, and a changed draft needs
  approving again. The database enforces the first part.
- The database allows one live invoice line for each source record, and keeps an issued invoice's
  tax as it was.
- Finance sees the date and reference of completed work, never why it happened.
- A reminder is sent only on request, at most once a day, and names no resident. The screen says
  "queued", which is not proof of delivery.
- An unpaid or lapsed subscription never blocks sign-in or access to records.

## Test results

| Check                           | Result                |
| ------------------------------- | --------------------- |
| Lint, type check, format, build | Passed                |
| Unit tests                      | 373 passed            |
| Integration tests               | 699 passed, 1 skipped |
| Schema against migrations       | No difference         |
| Browser tests                   | See below             |

The full browser run had 336 passed, 77 skipped and 1 failed. The failure was a timing race in an
existing visit-booking test on mobile, which could match another run's visitor. The test now checks
its own visitor's row, and its file passed on rerun (12 of 12). A small change showing tax to family
members was made during the run; the communication and finance integration tests passed after it.

The new screens were not reviewed by eye.

## Limitations

- **Payment gateway:** needs an approved provider and credentials. Online refunds wait for it too.
- **Tax:** a write-off keeps its tax in the accounts, and a debit adjustment adds none. There is no
  tax return report. Ask an accountant whether this suits your jurisdiction.
- Medication and meals reach a bill through plans or typed lines, not from their records.
- A billing period is a calendar month. There is no charging by the day, for residents or plans.
- Statements leave out void invoices. They print from the browser; there is no statement PDF.
- Reminders are not sent automatically.
- Platform invoices are not emailed or printed, and organizations cannot see them themselves.
- XLSX export is not built.
