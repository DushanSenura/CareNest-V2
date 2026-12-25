# Development roadmap

| Phase | Scope                                         | Status                                                  |
| ----- | --------------------------------------------- | ------------------------------------------------------- |
| 1     | Project foundation                            | Verified; CI and source control open                    |
| 2     | Authentication, access control, organizations | Verified for twenty roles                               |
| 3     | Design system and application shell           | Verified; see open items                                |
| 4     | Super Admin portal                            | Verified for the pages built; see open items            |
| 5     | Admin, facility and branch management         | Verified; see open items                                |
| 6     | Residents and admissions                      | Verified; see open items                                |
| 7     | Rooms and beds                                | Verified; see open items                                |
| 8     | Care plans and daily care                     | Verified; see open items                                |
| 9     | Clinical and health                           | Verified; see open items                                |
| 10    | Medication and pharmacy                       | Verified; see open items                                |
| 11    | Staff, HR and payroll                         | Verified; see open items                                |
| 12    | Tasks, shifts and appointments                | Verified; see open items                                |
| 13    | Meals, nutrition and kitchen                  | Verified; see open items                                |
| 14    | Activities, visitors and transportation       | Verified; see open items                                |
| 15    | Inventory, procurement and maintenance        | Verified; see open items                                |
| 16    | Finance, billing and payments                 | Verified except a live payment gateway                  |
| 17    | Communication and family portal               | Verified except web push and live delivery              |
| 18    | Reporting, security and audit management      | Verified; see open items                                |
| 19    | PWA, AI and integrations                      | Verified; AI, video and payments disabled — no provider |
| 20    | Testing, optimisation and deployment          | Built and run locally; external reviews open            |
| 2.1   | Daily Resident Report                         | Built and run locally; clinical review open             |
| 2.1   | Resident registration                         | Built; gaps in resident-registration.md                 |
| 2.1   | Access control                                | Built; see the completion audit                         |

## Open items carried forward

| Item                                                                               | Needed by                     |
| ---------------------------------------------------------------------------------- | ----------------------------- |
| Commit the work and confirm the new CI passes on GitHub                            | now                           |
| Super Admin dashboard mock-up                                                      | whenever available            |
| Approved CareNest logo file                                                        | whenever available            |
| Review grants of every role against local policy                                   | before real data              |
| Shared data table, tabs and charts                                                 | Data table: when first needed |
| Facility selectors beyond 100 entries                                              | unscheduled                   |
| Malware scanning of uploaded files                                                 | before real data              |
| Second reviewer for care plan approval                                             | decision                      |
| Clinical review of safety rules by a qualified person                              | before real data              |
| Interaction and cross-sensitivity checking (needs a data source)                   | decision                      |
| Alerts for overdue doses, escalations, emergencies and abnormal vitals             | unscheduled                   |
| Controlled-drug register and witnessed administration                              | decision                      |
| Barcode checking of resident and medicine                                          | unscheduled                   |
| Statutory payroll rules validated by a qualified person                            | before real pay               |
| Recruitment                                                                        | unscheduled                   |
| Appointment and shift reminders by email, push or SMS                              | unscheduled                   |
| Live message delivery (WebSockets); messages are fetched every few seconds         | unscheduled                   |
| Online payment by families (needs a payment gateway)                               | decision                      |
| Report builder, further report filters and per-record reports                      | unscheduled                   |
| Off-site copy, retention and failure alerts for backups; WAL archiving             | before real data              |
| Receiving purchases into kitchen or medication stock                               | unscheduled                   |
| Kitchen staff page, ingredient batch tracking                                      | unscheduled                   |
| Food and fluid intake between meals in the nutrition record                        | decision                      |
| Clinical review of dietary warning and activity restriction rules                  | before real data              |
| Activity and transport notifications                                               | unscheduled                   |
| Vehicle document files and driver self-service                                     | unscheduled                   |
| Live vehicle location (needs a provider and consent)                               | decision                      |
| Payment gateway: choose a provider, verify the merchant account, add its adapter   | decision                      |
| Tax calculation on invoices, validated by a qualified person                       | before real billing           |
| Accounting review of the ledger and export to accounting software                  | before real billing           |
| Bank payments and bank statement import                                            | decision                      |
| Pro-rata charges; charges drawn from therapy, meals or transport records           | decision                      |
| Currency conversion; stock valued in more than one currency                        | decision                      |
| Camera scanning of barcodes and QR tags; unit conversions beyond one purchase unit | unscheduled                   |
| Attachments for supplier invoices, expenses and asset documents                    | unscheduled                   |
| Invoice delivery to payers and payment reminders                                   | unscheduled                   |
| External calendar synchronization                                                  | unscheduled                   |
| Attendance devices and offline clock-in                                            | unscheduled                   |
| Laboratory connection; a video provider and joining screen                         | decision                      |
| AI provider, and review of its output quality and contract                         | decision                      |
| Wearable vendor connectors; device silence notifications                           | unscheduled                   |
| Attachments on operational incidents without a resident                            | unscheduled                   |
| Offline care recording (needs a reviewed security and conflict design)             | decision                      |
| Document retention rules and previews                                              | unscheduled                   |
| Resident profile photographs                                                       | unscheduled                   |
| Facility branding and regional settings                                            | unscheduled                   |
| Platform subscription invoices and feature flags                                   | unscheduled                   |
| Support requests and help center                                                   | unscheduled                   |
| Storage limit enforced (facility, account and resident limits already are)         | unscheduled                   |
| Help entry in the account menu                                                     | unscheduled                   |

| Independent security review and penetration test | before real data |
| Testing on real iOS and Android devices, Safari, Firefox and screen readers | before real data |
| Load testing with production-sized data and slow networks | before real data |
| Licence | decision |
| Clinical review of the daily report’s lists, shift hours and alert rules | before real data |
| Wound photographs shown in the daily report | decision |
| Marking late entries in source modules | decision |

## Phase completion

Each phase ends with the protocol in §71 of the brief: tests, lint, type checks, both layouts,
documentation and known issues.

## Windsor Gardens recordkeeping

Delivered: the Interim Support Plan with versions, clinical confirmation and approval, shown in the
daily report; the four care rounds with facility hours; and trend charts of vital signs, fluids,
meals and bowel movements. Remaining, in the proposed order: the Dietary Needs Profile; the paper
chart layouts, behaviour charting and chart exports; the sixteen report categories; paper record
transcription. See
[the form mapping](windsor-gardens-forms.md) for the questions to answer first.
