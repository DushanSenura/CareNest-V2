# Daily Resident Report (V2.1)

**Status: built and tested locally. Not reviewed by clinical staff and not run with real data.**

One report per resident per local calendar day, filled in by caregivers, nurses and doctors,
saved as a draft all day, locked at midnight and amended afterwards only by authorized managers.

## 1. Where information is kept

The report reads existing records and stores only what nothing else records. Nothing is copied
back into a source module.

| Section         | Read from                                                    | Stored by the report                    |
| --------------- | ------------------------------------------------------------ | --------------------------------------- |
| Vital signs     | Vital signs                                                  | State, position, method, swelling       |
| Personal care   | Daily care records                                           | Nothing: saved as a daily care record   |
| Nutrition       | Meal orders (intake, fluid), daily care                      | Intake, appetite, swallowing            |
| Hydration       | Daily care and meal fluids, diet plan target                 | Drinks, amounts, signs                  |
| Elimination     | —                                                            | Events, Bristol type, urine features    |
| Medication      | Prescriptions, administrations, allergies (read only)        | Observations about effects              |
| Mobility        | Daily care, therapy sessions, fall incidents                 | Ability, aids, repositioning            |
| Skin and wounds | Care observations                                            | Location, findings, change, dressing    |
| Wellbeing       | Mood observations, activities                                | Reported and observed mood, orientation |
| Sleep           | Daily care                                                   | Sleep and naps                          |
| Symptoms        | Escalations, signed nursing, clinical and consultation notes | Symptoms, or that none were reported    |
| Safety          | Incidents                                                    | Room and equipment checks               |
| Handover        | Shift handover                                               | Notes for the next shift                |

Report observations are rows of one table, `daily_report_entries`, with the section's fields in
a JSON column. The fields are described once in `packages/validation` and validated strictly: an
unknown field or value is refused. The same description draws the forms, the screen and the PDF.

## 2. Lifecycle

```mermaid
stateDiagram-v2
  [*] --> DRAFT: caregiver or manager starts today's report
  DRAFT --> FINALIZED: system, after local midnight
  FINALIZED --> AMENDED: authorized amendment, with reason
  AMENDED --> AMENDED: further amendment
```

- The day, the timezone and the deadline (the next local midnight, held in UTC) are fixed when
  the report is created. Daylight saving days are 23 or 25 hours.
- Every change locks the report and compares the **database** clock with the deadline. A trigger
  refuses late entries even if application code were wrong. Locking never waits for a job.
- A delayed job per report and a job each minute finalize ended reports inside the API process
  (queue `daily-reports`). Both are safe to repeat. An ended draft is also finalized when opened.
- At finalization an expected check with nothing to show becomes **Missed**. Nothing else is
  filled in. A resident with no report is listed as missing; no report is made up.
- Revision 1 is a stored copy of everything shown. Later changes to source records do not alter
  it. Reports, entries, marks, revisions and amendments cannot be deleted or edited.
- No request finalizes, unlocks or deletes a report.
- An observation belongs to the local date on which it was made. A sleep that began the evening
  before is recorded once, on the day it ends.
- The night round runs past midnight. A check at 23:45 on 2 December belongs to 2 December and one
  at 00:15 to 3 December, both in the night round that began on the 2nd. After midnight nothing
  can be entered with a time before it: a missed entry for the ended day is added by amendment.
  The timeline, the summary's handover notes and the charts go by the calendar day of the
  observation; the round's own progress goes by the day the round began.

## 3. Filling in

- Entries are never edited. The author may replace an own entry; the earlier one stays visible.
- While a form is typed it is saved as a **private draft on the server** after a short pause,
  with its state shown. Nothing is kept in browser storage or by the service worker. A draft is
  not part of the report until recorded, and is discarded at finalization.
- A request repeated with the same key records once.
- **Checks** come from the approved care plan and from additional checks set on the resident's
  profile. A check counts as done when a record shows it; otherwise staff say why (declined, not
  applicable, needs review). It is overdue two hours after its time. Completion leaves out what
  does not apply.
- Fluid is totalled from report entries, care records, care round records and delivered meals. A
  percentage appears only when the resident has an individual target. Record each drink in one
  place: separate records cannot be recognised as the same drink.
- Review is a separate note on a report. Neither review nor finalization is a clinical sign-off.

### Care rounds

- A care round record is never edited. For an activity done once in a round the latest record
  stands and the earlier one is shown as replaced; a repeating activity keeps them all.
- Records are taken for current residents, for today's rounds and for the night round still
  running, while the day of the observation is open. A repeat of the same request with the same
  `Idempotency-Key` records once; the key is optional.
- Where a carer records fluid or food with lunch or dinner, it stands for the kitchen's note of
  the same meal of that day, so the meal counts once.
- Nothing is expected of a day the resident was away.
- Totals in a revision finalized before care round fluid was counted are left as they were.

### Charts

- Meals eaten is the average of the day's meals, each counted once.
- Bowel movements counts "opened"; "not opened" is zero; "not observed", "unknown" and a missing
  record leave the day empty. Toileting notes in care rounds are not counted.
- A vital sign is marked only if that measure was outside its limits.

## 4. After midnight

- Super Admin (under a grant), Admin, Facility Manager and Branch Manager may amend, with a
  reason of at least ten characters and the current version. Each amendment adds a revision and
  records who, in what role, why and the difference.
- Amending gives no clinical power. A clinical section changes only to carry out a **correction
  request** from someone who records that section. Professional classifications and doses are
  corrected in their own records.
- A section can be taken again from its source records.
- Caregivers, nurses and doctors ask for corrections; a manager amends or declines with an answer.

## 5. Who may do what

Every use is also limited by organization, facility and branch. Daily reports need no resident
assignment, except the Morning Session; the rest of a caregiver’s work, including the care checklist, still does.

| Role             | Reads                         | Starts | Records                | Amends        | PDF |
| ---------------- | ----------------------------- | ------ | ---------------------- | ------------- | --- |
| Caregiver        | Current residents of the home | Yes    | Care sections          | Asks          | No  |
| Nurse            | Facility, all sections        | No     | Care and nursing       | Asks          | Yes |
| Doctor           | Facility, all sections        | No     | Medical                | Asks          | Yes |
| Care Manager     | Facility, all sections        | No     | Review and checks only | No            | Yes |
| Admin            | Organization, all sections    | Yes    | No                     | Yes           | Yes |
| Facility Manager | Facility, care sections       | Yes    | No                     | Yes           | Yes |
| Branch Manager   | Branch, care sections         | Yes    | No                     | Yes           | Yes |
| Super Admin      | Totals; one resident by grant | No     | No                     | Under a grant | No  |
| Guest and others | Nothing                       | No     | No                     | No            | No  |

Facility and Branch Managers see clinical sections only as checks done or not done. Records from
other modules also need that module's read permission.

**Exceptional access.** A Super Admin names one resident by reference and writes a reason. An
administrator of that organization approves or denies it. Approval lasts 24 hours and can be
ended early. Each request, decision and view is audited with a warning severity.

## 6. Screens and interface

- **Daily care** is where caregivers and other staff work. It opens on a resident directory and
  has these views: **Care rounds** (morning, afternoon, evening and night, with the morning's own
  fuller view), **Care timeline**, **Daily summary**, **Monitoring charts** and **Care
  instructions**. Care round records are kept in the daily report, its revisions and its PDF.
- **Daily reports** is in the Care menu for every role that reads reports, caregivers included. It
  lists the reports still being written (drafts), with search and filters for dates, facility and
  review. **Saved reports**, beside it, lists the reports saved when their day ended, including
  amended ones. Both show only residents in the reader's own place of work.
- **Report**: identity, countdown, last saved, alerts, shift selector, sections, records and
  forms, progress, contributors, history, corrections and amendments. Three columns on wide
  screens, one on phones.
- **Overview**: counts by day, facility and contributor, and the finalization jobs.
- **Corrections**, **Exceptional access**, and a **Daily reports** tab on the resident profile
  with a month calendar and additional checks.
- **PDF**: A4 with embedded Latin, Sinhala and Tamil fonts, a draft watermark, revision,
  amendment history, page numbers and a confidentiality line. It contains only what the caller
  may see, and each export is audited.

Reminders at 22:00 and 23:30 facility time tell the assigned caregivers and the report's starter
that checks are open. They name no resident.

## 7. The Morning Session

Part of the day's one report, in twelve sections. The period is 06:00 to 11:59 unless the
facility's operating settings give another. The afternoon, evening and night rounds are described
above under Care rounds.

**What appears** follows, in this order: general daily activities; the Interim Support Plan in
effect (dentures, sensory aids, continence equipment, transfers, creams); a facility or resident
schedule (days, time, required, optional or never shown); care plan activities timed in the
morning; prescriptions, therapy sessions and health checks of the day. Hair washing, shaving, nail
care, exercise, repositioning and pressure relief appear only when scheduled. Missing plans are
stated as warnings. Care that was recorded is shown even if nothing asked for it.

**Where it is kept.** Morning activities are report entries of the section `MORNING`, each with
the scheduled time, the assistance the plan asked for and the plan's number. The rest is read from
its own record and entered once:

| Shown in the morning   | Record                                                      |
| ---------------------- | ----------------------------------------------------------- |
| Breakfast and snacks   | Nutrition entries, meal orders                              |
| Fluids                 | Hydration entries, care records, meals                      |
| Bowel observation      | Elimination entries (BO, BNO, not observed, unknown)        |
| Care plan activities   | Daily care records                                          |
| Medicines, treatments  | Medication record, read only; grouped by instruction text   |
| Health checks          | Vital signs or a wellbeing entry within an hour of the time |
| Therapy, dietary needs | Therapy sessions, approved diet plan                        |

A missing bowel observation is never read as BNO. The monthly chart leaves that day blank.

**States** are pending, overdue (while the day is open), completed, declined, missed (at
finalization), not scheduled, not applicable and needs review. Completion counts required items
only, leaving out not applicable and not scheduled ones. Care is completed only with the help
given. The state of the morning is stored with each finalized revision; an amendment changes only
the items it bears on.

**Saving.** Typing is kept as a private server draft. **Save Draft** records every complete
activity in the report and keeps incomplete ones in the draft. One's own entry of a
non-repeating activity is changed, never added twice.

**Roles.** A caregiver records the morning of assigned residents only. Care Managers, nurses and
doctors set a resident's schedule; only a nurse or doctor sets health checks; a facility
administrator sets facility-wide defaults (through the API: the schedule screen is on Daily care).
Doctors reach it from the Morning section of a report. Health values need permission to read vital
signs. Caregivers see the morning medication list read
only.

## 8. Endpoints

`/daily-reports` (list, start), `/statistics`, `/jobs`, `/jobs/recovery`,
`/correction-requests`, `/:id`, `/:id/revisions/:number`, `/:id/entries`,
`/:id/drafts/:category`, `/:id/marks`, `/:id/review`, `/:id/amendments`,
`/:id/correction-requests`, `/:id/export`; `/residents/:id/daily-reports`,
`/daily-reports-missing`, `/daily-schedule`; `/daily-schedule/:id/end`;
`/report-access-grants`. The morning: `/daily-reports/morning/residents`, `…/:residentId`,
`…/:residentId/bowel/:month`, `…/:residentId/schedules` (and `/:id/end`);
`/daily-reports/:id/morning-draft`. Care rounds and the day's views:
`/daily-reports/rounds/residents/:residentId` (and `…/records`), `/daily-reports/timeline/…`,
`/daily-reports/summary/…`, `/daily-reports/charts/…`, `/daily-reports/instructions/…`. See the
[API reference](api-reference.md).

## 9. Migrations

Additive only: `20261129600000_daily_resident_reports` (tables, triggers,
`care_records.assistance`), `20261129610000_daily_report_mark_deadline` (trigger correction) and
`20261129620000_daily_entry_drafts`; later `20261201200000_daily_basic_report` and
`20261202090000_morning_session`.

## 10. Limits

- A recording tool, not an emergency or clinical decision system. Escalate and report incidents
  at once through their own modules.
- Assessment lists, shift hours, the overdue period and alert rules need review by qualified
  clinical staff.
- The report groups entries by fixed shift hours: morning 06:00, afternoon 12:00, evening 17:00,
  night 21:00. Care round hours can be set for each facility.
- The resident directory, the daily summary and the report measure completion differently: the
  report counts its checks, the summary the required items of the four rounds.
- A care round record on a day with no report is kept and shown in the day's views, but no report
  is made up for it.
- Wound photographs are kept under the resident's documents and are not shown in the report.
- Other modules still accept late entries for a short time without marking them “late”; they
  enter a finalized report only through an amendment.
- The directory is a responsive list, without a separate table or card switch. Role home pages
  have no report figures; they are on the Overview page.
- No offline recording.
- The worker process takes no part: finalization needs the API to be running, and catches up
  when it starts.
