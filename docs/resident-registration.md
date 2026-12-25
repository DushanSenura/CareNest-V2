# Resident registration

A thirteen-step form for registering a new resident. It is part of the admissions workflow: a
registration is an admission application that also holds intake information.

Open it from **Residents → Register resident** (`/<portal>/residents/register`). The page opens on
a blank form. The draft is created when the user first saves or moves on, once the facility and name
are entered. To resume one, open it under **Admissions** and choose **Registration form**.

## Who may do what

| Action                              | Permission                             | Roles                                                 |
| ----------------------------------- | -------------------------------------- | ----------------------------------------------------- |
| Start, fill in, upload, export      | `residents.register`                   | Admin, Care Manager, Facility Manager, Branch Manager |
| Submit for review, cancel a draft   | `admissions.create`                    | The same, plus Receptionist on plain applications     |
| Record the assessment               | `assessments.create`                   | Care Manager                                          |
| Approve, reject, complete admission | `admissions.approve`                   | Admin, Facility Manager, Branch Manager               |
| Financial step                      | `billing.read` or `admissions.approve` | Not the Care Manager                                  |

Everything is limited to the organization, facility and branch of the role in use.

## Workflow

| Stage in the brief           | Application status      |
| ---------------------------- | ----------------------- |
| Draft                        | `DRAFT`                 |
| Awaiting clinical assessment | `SUBMITTED`             |
| Awaiting approval            | `ASSESSED`              |
| Approved                     | `APPROVED`              |
| Admitted                     | `ADMITTED`              |
| Rejected, cancelled          | `REJECTED`, `WITHDRAWN` |

No new statuses were added. Missing documents are shown as pending items on the review step.

- **Draft:** saved five seconds after typing stops, on every step change and on _Save draft_.
  Nothing is stored in the browser. A change made elsewhere is reported, not overwritten.
- **Family logins:** a guardian or family member with an email address can be marked “Create a
  family login” in the family step. When the registration is completed (admission confirmed), an
  account is created for each, by someone who holds `family_access.manage`, and the temporary
  passwords are shown once on the review step. It uses the existing family access: the account is
  based on the resident's consent to information sharing, sees only that resident, and starts with
  Wellbeing and Visits. If consent was not recorded, the email is already in use, or the completer
  may not manage family access, that login is reported and not created; the admission still
  completes. Create it afterwards in the family step, or give legal authority from Family access.
- **Delete:** a draft that was never submitted, or a withdrawn application, can be deleted from its
  admission record by anyone who may register residents. A draft goes with its files. If the
  application had been submitted, its resident record stays archived with its documents and history,
  while the application, its assessments and its admission history are removed. An enquiry behind a
  deleted draft reopens; behind a deleted withdrawn application it is closed. Other submitted
  applications are kept.
- **Submission** needs: name, date of birth, admission type and expected date, a contact with a
  phone number or email, an explicit answer about medical conditions and allergies, and a review of
  any possible duplicate.
  Submission is also held back for an expected discharge before the admission date, a document
  expiry before its issue date, or a consent decision dated in the future. Dates written on the
  resident record are the facility's local dates.
- After submission, Admins, Facility Managers and Branch Managers can keep editing resident data:
  the resident record at any time, and the intake steps unless the application was rejected or
  withdrawn. Contacts are then edited on the resident record, as are consent, bed and care team
  after admission.
- **Submission** creates the resident (awaiting admission) with their contacts, care summary and
  documents, so they appear on the Residents page. Drafts appear only under Admissions. Rejecting or
  withdrawing archives that record.
- **Confirmation** asks for no date: the admission is dated the day it is confirmed, in the
  facility's time zone. The person and the role they used are stored and shown on the admission
  record, the registration review and the PDF.
- **Completion** records the consents, assigns the care team and allocates the chosen bed, in one
  transaction. It needs granted consent to care and a free place. The resident then appears on the
  assigned caregiver's Daily care page.

## Where information goes

| Information                                    | Held in                                    |
| ---------------------------------------------- | ------------------------------------------ |
| Identity, contact person, care, mobility, diet | Application columns, then the resident     |
| Guardians, family, emergency contacts          | Resident contacts                          |
| Consent decisions                              | Resident consent history                   |
| Care team, bed                                 | Assignments, bed allocation                |
| Files                                          | Private document storage                   |
| Everything else                                | `admission_applications.registration` JSON |

Medical history, medication, allergies and observations gathered here are **not clinically
verified**. No allergy record, prescription, vital sign or diagnosis is created from them. Reported
allergies are written, marked unverified, into the resident's care summary so that care staff see
them. A nurse or doctor must still record verified allergies on the resident record.

## Endpoints

Under `/api/v1/admissions`:

| Method and path                              | Purpose                           |
| -------------------------------------------- | --------------------------------- |
| `POST /registrations`                        | Start a draft                     |
| `GET /registrations/:id`                     | Read it                           |
| `PATCH /registrations/:id/steps/:step`       | Save one step                     |
| `GET /registrations/:id/options`             | Beds and staff that may be chosen |
| `GET /registrations/:id/duplicates`          | Possible existing records         |
| `POST /registrations/:id/duplicates/review`  | Record why they differ            |
| `GET /registrations/:id/pdf`                 | A4 summary                        |
| `GET /registrations/by-resident/:residentId` | Intake on the resident record     |

Lists, documents, submission, approval, rejection, withdrawal and admission use the existing
`/applications` endpoints.

The step definitions are in `packages/validation/src/registration.ts`. The form, schemas, review
page and PDF are generated from them.

## Not yet provided

- Malware scanning or quarantine of uploads. Needed before real documents are stored.
- Readmission onto a former resident's record. Possible matches are shown and must be reviewed.
- Clinical verification of intake information, and verification of documents or legal authority.
- Billing profiles, care plan drafts and temporary bed reservations are not created from the form.
  Use Billing, Care plans and Reservations.
- Resident photograph in the PDF, document preview, upload percentage, in-page signatures.
- Consent categories beyond those the consent module holds.
- Organization-configurable condition lists, document requirements and admission eligibility rules.
- Changing the facility or branch of a draft (cancel it and start again).

## Deactivating a resident

An Admin or Care Manager can choose **Deactivate and archive** on the Residents page or on the
resident's own page, with a reason. The record becomes archived and read-only, leaves the Residents list and appears
under **Deactivated residents** on the Admissions page. The bed is freed, and staff assignments,
care, medication, bookings and meals end as they do at discharge. Residents awaiting admission are
not deactivated; their application is withdrawn.

**Reactivate** returns the record to the Residents page. Someone who was living here becomes active
again, which needs a free place and room in the subscription. A residency that had already ended
keeps its earlier status. Nothing that was stopped is restored.

Other archived records, such as those from a rejected or withdrawn application, are left out of the
Residents list unless the **Archived** status filter is chosen.
