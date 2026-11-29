# AI assistance and its limits

**No AI provider ships with CareNest, so no draft can currently be requested.** What exists is
the control around one: permissions, data reduction, a review step and an audit trail, tested with
a stand-in. No real model has been connected or evaluated.

## What it can draft once a provider is added

| Kind             | Material sent                                   | Needs approval flag |
| ---------------- | ----------------------------------------------- | ------------------- |
| Care summary     | One resident's care records for up to 31 days   | Yes                 |
| Incident summary | One incident's description, actions, resolution | Yes                 |
| Report summary   | Counts and totals of one report                 | No                  |

Anything about a person also needs `AI_CLINICAL_PROCESSING_APPROVED=true`. Set it only when the
provider contract, consent, privacy and security requirements for your jurisdiction are met.

## Controls

- Needs `ai.use` **and** the permission to read the source records, within the caller's scope.
- The resident's recorded first, last and preferred names are replaced before sending. **This is
  not anonymisation**: free text can name other people or identify the resident in other ways.
- Record text is sent between random markers with an instruction to treat it as data. This reduces
  but cannot remove the risk of prompt injection. The model is given no tools and no access.
- Output is labelled as AI generated, kept as a draft, and approved or rejected by a person who may
  edit the approved text. The original output and its sources cannot be changed.
- Approving changes no care, clinical, medication or family record.
- 20 drafts per person per day; 30-second timeout; failure never blocks other work.
- Provider and model are recorded on each draft and in the audit log.

## Not provided

Diagnosis, prescribing, dose or treatment changes, risk prediction, anomaly detection,
natural-language search, document extraction, shift handover or family update drafting, and demand
insights. Predictive health models are not present.

A reviewer must read the source records: a summary can omit or invent information.
