# Clinical and financial workflows

How records move, and who may move them. The permission matrix and service rules are
authoritative. **None of this has been reviewed by a clinician, pharmacist, accountant or safety
assessor.**

## Admission

Enquiry → application (draft) → submitted → assessed → approved or rejected → admitted. Admission
creates the resident and, where chosen, allocates a bed; two people cannot be allocated one bed.

## Care plan

Draft → submitted → approved and active → reviewed → superseded by a new version or ended. Daily
care records are corrected by a new record that replaces the earlier one.

## Clinical records

Written and signed by an authorized clinician. A correction is a new version. Allergies keep their
history. A vital sign outside an approved range is flagged and may be escalated; the escalation is
answered by a named person.

## Medication

```mermaid
flowchart LR
  P[Prescriber writes] --> V[Pharmacist verifies or queries]
  V --> D[Dispense from batches]
  D --> A[Administer or record why not]
  A --> C[Correction is a new record]
```

Prescribed content cannot be edited. A scheduled dose is recorded once. Stock cannot go negative,
and each movement is kept. The allergy check compares names only.

## Incidents

Reported → under review → resolved, with follow-up actions. Internal emergency alerts reach only
people signed in to CareNest.

## Billing

```mermaid
flowchart LR
  B[Billing profile and plan] --> DR[Draft invoice]
  DR --> I[Issued: numbered and fixed]
  I --> PAY[Payments allocated]
  I --> ADJ[Credit, debit or write-off, second person]
  PAY --> R[Refund, second person]
```

Each money event writes a balanced ledger entry. Reconciliation matches payments to statements.
CareNest records money and never moves it; it calculates no tax.

## Purchasing

Request → approved by someone else → order → approved → goods received (each delivery note once)
→ supplier invoice → approval → payment recorded.

## Payroll

Prepared → approved → payment authorized, by three different people. Rules and rates are entered
and approved by your organization.

## Family information

Consent or legal authority → link with chosen kinds → update written by one person and published
by another (health news by a nurse or doctor) → withdrawable. Revoking the link or consent removes
access at the next request.

## Consultation

Scheduled → consent recorded → waiting → in progress (clinician) → completed with notes. A closed
consultation cannot be changed.
