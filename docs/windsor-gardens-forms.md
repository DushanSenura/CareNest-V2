# Windsor Gardens paper forms

How the paper forms in use map to CareNest, what is built, and what the care team must confirm.

## Source documents

| Document                              | Pages | Holds                                                               |
| ------------------------------------- | ----- | ------------------------------------------------------------------- |
| `INTERIM SUPPORT PLA1.pdf`            | 3     | Interim Support Plan (2 pages and a blank page)                     |
| `Medicine cover book page 3.pdf`      | 1     | Dietary Needs                                                       |
| `New Microsoft Word Document (1).pdf` | 5     | Support plan (1 page), BSL, Bowel, Behaviour and Vital signs charts |

The two support plan layouts hold the same fields. The title of the first reads "TERIM SUPPORT
PLAN". The documents are not stored in this repository.

## Status

| Area                                       | Status                                             |
| ------------------------------------------ | -------------------------------------------------- |
| Interim Support Plan                       | **Built**                                          |
| Plan instructions in the daily report      | Not shown; Daily care is a basic report            |
| Support plan on the Register resident page | Not built                                          |
| Dietary Needs Profile                      | Not built; the existing diet plan holds part of it |
| BSL chart                                  | Not built; glucose is held in vital signs          |
| Bowel chart                                | Not built; bowel events are held in daily reports  |
| Behaviour chart                            | Not built; observations are held in daily reports  |
| Vital signs chart, pulse rhythm            | Not built; other measures are held in vital signs  |
| Monthly charts and PDF export              | Not built                                          |
| Sixteen report categories                  | Not built; thirteen are in use                     |
| Configurable period hours                  | Not built                                          |
| Paper record upload and transcription      | Not built; documents can be attached to a resident |

## Interim Support Plan

**Care plans → Interim support plans**, also linked from the resident's Care plans tab.

| Paper field                            | In CareNest                                                                                    |
| -------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Name, D.O.B                            | Resident record                                                                                |
| Room No                                | Current bed allocation                                                                         |
| Doctor, Primary diagnosis              | Support plan (free text)                                                                       |
| Allergies                              | Allergy record, shown on the plan                                                              |
| Showering / dressing                   | Section with assistance level and service                                                      |
| Oral care                              | Natural teeth, Dentures; assistance level; service                                             |
| Skin care / eye care                   | Emollients / creams, Wound management, Eye care                                                |
| Medications                            | Webster pack, Other packaging, Oxygen / nebulizers, Self medicates                             |
| Communication / sensory                | Glasses, Hearing aid, three communication choices                                              |
| Toileting / continence                 | Pads, Kylie, Other; assistance level                                                           |
| Transfers, Ambulation                  | Assistance level and service                                                                   |
| Mobility aids                          | Frame, Stick, Wheelchair, Other                                                                |
| Diet                                   | Normal, Diabetic, Vitamised, Other                                                             |
| Fluids                                 | Fluid restriction, Free fluids, Preferences                                                    |
| Assistance at meal times               | Prompt, Dining room / position, Cut food / feed, Supervise, Meal to room                       |
| Other needs                            | Prosthesis / brace / splint, Hairdresser, Physiotherapy, Podiatrist, Religious services, Other |
| Behaviour: Wandering                   | Its own section                                                                                |
| Behaviour: Physical, Emotional, Verbal | One section                                                                                    |
| Behaviour: Aggression, Other           | One section                                                                                    |
| Service to be provided                 | Free text on every section                                                                     |

Assistance levels are Not assessed (the starting value), Independent, Some assistance, Full
assistance and Not applicable. The paper's oral care boxes "Requires assistance" and
"Independent" are recorded as the assistance level.

### Versions and authority

- One draft at a time per resident. Approval makes it the plan from a date of today or later and
  closes the previous version. Approved versions are never edited.
- A care manager writes non-clinical sections and approves.
- A nurse or doctor writes **Skin care / eye care, Medications, Diet and Fluids**. If these differ
  from the approved plan, one of them must confirm them before approval.
- A finalized daily report keeps the instructions that applied on its day.
- Viewing needs `care_plans.read`. Residents are limited as for other care records; a caregiver
  sees assigned residents on the plan page.

## Assumptions to confirm

| Paper wording                                     | Assumption made, or question                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| "Vitamiaed" (diet)                                | Entered as **Vitamised**                                                                     |
| "Kylie"                                           | Kept as written. Believed to be a bed protection pad                                         |
| "Webster pack"                                    | Kept as written; a second choice covers other packaging                                      |
| "Nobody mouth" (food texture)                     | Meaning unknown. Must be explained before the diet profile                                   |
| "Soft (Texture A)", "Mince (B)", "Puree (C)"      | Older terms. Keep as source text; no automatic conversion                                    |
| "Unmodified Regular foods", "Cut Up"              | Confirm whether these are textures or serving instructions                                   |
| "Nectar (madly thick level 150)"                  | Likely "mildly thick". Confirm; keep as source text                                          |
| "Honey (level 400)", "Pudding (level 900)"        | Older fluid terms. Mapping needs a qualified clinician                                       |
| "High Salt", "Law Fibre"                          | Printed without boxes. Confirm whether they are real choices and whether "Law" means "Low"   |
| "Stew", "High Fibre" under Assistive Devices      | Appear misplaced. Confirm                                                                    |
| "Spouter Lid", "No slip mat"                      | Likely "spouted lid", "non-slip mat"                                                         |
| "Favourite snakes"                                | Likely "snacks"                                                                              |
| BO, BNO                                           | Commonly "bowels open" and "bowels not open". **Must be confirmed.** A blank cell is not BNO |
| BSL                                               | Blood sugar level. The chart states no unit: mmol/L or mg/dL?                                |
| "Dose of insulin" / "Inciuline"                   | To come from the medication record only                                                      |
| Vital signs "Pulse Rhythm"                        | No pulse rate column. Confirm both are wanted, and the choices                               |
| Weight, temperature                               | No units printed                                                                             |
| Staff Initial, Sign                               | To be the signed-in person; confirm that a signature is not also needed                      |
| Bowel chart "2024" printed under Daily monitoring | Treated as part of the paper, not a field                                                    |
| Frequency of monitoring (BSL, behaviour)          | Confirm who sets it                                                                          |
| Period hours                                      | The care team must review the proposed Morning to Night hours                                |
