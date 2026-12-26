# Phase 17: Communication and family portal

26 December 2026. Messaging, notifications, the family portal and the support centre were already
built. This phase added configurable alerts and an end date for family access.

## Decision taken for this phase

| Question       | Decision                                                                      |
| -------------- | ----------------------------------------------------------------------------- |
| Clinical rules | Off until an administrator sets the timing and a qualified person approves it |

## Added

| Area          | What it does                                                                     |
| ------------- | -------------------------------------------------------------------------------- |
| Work alerts   | Thirteen kinds, each off until switched on, with its own timing and escalation   |
| Approval      | The seven clinical kinds need a second person with `clinical_thresholds.approve` |
| Handling      | Acknowledgement is audited; unacknowledged alerts escalate once                  |
| Notices       | A new `ALERT` notification category, naming only the kind of alert               |
| Family access | An optional last day; access stops the following day, on the facility's calendar |

Clinical kinds: overdue care task, missed daily care check, overdue medication, abnormal vital
signs, unacknowledged clinical escalation, incident awaiting review, unacknowledged internal
emergency. Operational kinds: upcoming appointment, certification expiry, low inventory,
medication expiry, maintenance deadline, overdue invoice.

Who sees an alert follows from the permission for the underlying work, within the reader's facility
and branch. Escalated clinical alerts also reach holders of clinical approval rights; escalated
operational alerts reach facility managers and administrators.

## Already in place

Direct, group, department and family conversations with files, search and read status;
announcements; in-app, email and push notices with preferences, history, delivery records and
retries; the family portal with consent, approval, revocation and several contacts; support
tickets, and the help page with common questions.

## Technical changes

- **Database:** `20261226140000_communication_completion`, additive: `alert_rules`, `alerts`, the
  `ALERT` category and `family_links.expires_on`. Run `pnpm db:deploy`.
- **API:** `/alerts`, `/alerts/{id}/acknowledgement`, `/alerts/rules`. See the
  [API reference](api-reference.md).
- **Scheduling:** rules are checked once a minute by the API.

## Limitations

- No timing is preset, and none of the clinical timings has had a clinical review.
- Alerts stay inside CareNest. They are not an emergency dispatch service and call nobody.
- Abnormal vital signs and missed daily checks are raised from records of the last seven days;
  missed checks are known once the day's report is finalized.
- Overdue medication covers today's and yesterday's unrecorded scheduled doses.
- One scan looks at up to 500 records of each kind for each organization.
- The new screens have not been reviewed by eye on real devices or with a screen reader.
- Online family payments are not built: no payment provider is connected.

## Verification

| Check                        | Result                                        |
| ---------------------------- | --------------------------------------------- |
| Lint                         | Passed, with one earlier web warning          |
| Type check, format and build | Passed                                        |
| Unit tests                   | 373 passed                                    |
| Integration tests            | 724 API and 1 worker passed, 1 skipped        |
| Browser tests                | 339 passed, 77 skipped, on desktop and mobile |
| Schema against migrations    | No difference                                 |

An earlier full integration run had one timeout (30 seconds) in the sweep of every route; it passed
on its own and in the final full run. The first full browser run found that the new rule form could
not save, and menu expectations that lacked the new page; both were fixed. It also saw one refused
request in the role-testing flow, which did not recur and was not traced.
