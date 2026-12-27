# User guides by role

Generated from the application menus. To change it, edit
`apps/web/src/features/navigation/user-guide-text.ts` and run
`UPDATE_GUIDES=1 pnpm --filter @carenest/web test`.

## Everyone

Sign in with your email address and password. Replace a temporary password when asked, and
turn on two-step sign-in under **My account**. If you hold several roles, switch between them
from the account menu. CareNest needs a connection: when you are offline nothing is saved, and
if a save is interrupted the message says it was **not confirmed** — check before repeating it.
Never share an account. In an emergency use your facility’s own emergency procedure; CareNest
alerts stay inside the application.

## Super Admin

Runs the platform: organizations, administrator accounts, subscriptions, health and security. You have no access to resident or clinical records. On development and test installations you can add roles to your account under Role and location, at the foot of the sidebar, to try them.

Opens at `/super-admin`. On a phone the bottom bar holds Home, Organizations, Accounts, Report centre; everything else is under **More**.

- **Daily reports** — record, read and, where your role allows, amend each resident’s report of the day
- **Saved reports** — find finalized reports and your own saved drafts
- **Organizations** — create and manage organizations
- **Features** — which optional modules are switched on, and where that was decided
- **Accounts** — create accounts, assign roles, suspend and reset
- **Role approvals** — approve or reject privileged roles another administrator asked for
- **Access control** — widen or narrow what a role, or one person, may do; changes are recorded
- **Roles & permissions** — what each role may do
- **Active sessions** — see and end signed-in sessions
- **Facilities & branches** — facilities and branches
- **Departments** — departments
- **Facility services** — services a facility offers, and settings
- **Capacity overview** — capacity overview
- **System health** — services, queues and failed jobs
- **Platform settings** — announcement and maintenance mode
- **Plans & subscriptions** — plans and organization subscriptions
- **Integrations** — what is connected and what is not
- **Audit logs** — search, inspect and export the audit trail
- **Security events** — review refusals, failures and sensitive actions
- **Access reviews** — confirm or remove who holds which role
- **Backups** — the history of backups and restore checks
- **Announcements** — read, acknowledge and publish announcements
- **Notifications** — what is waiting, and email and push choices
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Admin

Runs an organization or facility: staff accounts, residents and admissions, operations and family access. Clinical records are read-only or closed to you.

Opens at `/admin`. On a phone the bottom bar holds Home, Residents, Accounts, Report centre; everything else is under **More**.

- **Residents** — find a resident and open the parts of the record your role allows
- **Register resident** — register a new resident step by step, saving as you go
- **Admissions** — follow applications from draft to admission
- **Enquiries** — record and follow up admission enquiries
- **Daily reports** — record, read and, where your role allows, amend each resident’s report of the day
- **Saved reports** — find finalized reports and your own saved drafts
- **Care plans** — read, write, approve and review care plans
- **Tasks** — create, assign, link, check and escalate tasks, as a list or board
- **Care reports** — care delivery figures and export
- **Clinical records** — signed, versioned clinical records
- **Medication schedule** — doses due, and recording what was given or why not
- **Prescriptions** — write, verify, query and stop prescriptions
- **Administration records** — the record of medication given
- **Dispensing** — dispensing requests, supply and returns
- **Medication catalogue** — the medication catalogue
- **Medication stock** — batches, expiry and quantities
- **Stock movements** — the medication stock ledger
- **Medication reports** — medication figures and export
- **Incidents** — report incidents and follow their review
- **Emergency alerts** — raise and respond to internal emergency alerts
- **Meal orders** — order, produce and deliver meals
- **Menus** — plan and approve menus
- **Kitchen stock** — ingredient stock and waste
- **Activities** — plan activities, enrol residents and record attendance
- **Activity reports** — participation figures
- **Visits** — book, approve and check visitors in and out
- **Visitors** — visitor records and restrictions
- **Trips** — request, approve, assign and record trips
- **Fleet** — vehicles, drivers and logs
- **Transport reports** — trip figures
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **Appointments** — resident and staff appointments, and who is free
- **My work** — your shifts, attendance, leave and payslips
- **Employees** — employee records
- **Attendance** — clock-ins, corrections, approval and monthly summaries
- **Payroll** — prepare, approve and pay payroll runs
- **Workforce reports** — workforce figures
- **Rooms & beds** — rooms, beds, allocation and cleaning status
- **Reservations** — bed reservations
- **Occupancy** — occupancy figures and calendar
- **Buildings & categories** — buildings, floors and room categories
- **Stock** — quantities, receipts, issues and transfers
- **Item catalogue** — the item catalogue
- **Stock locations** — stock locations
- **Stock counts** — stock counts and adjustments
- **Purchase requests** — ask for purchases and decide them
- **Purchase orders** — orders and goods received
- **Suppliers** — suppliers and their performance
- **Inventory reports** — stock value and movement
- **Maintenance requests** — report a fault and follow it
- **Work orders** — carry out and verify maintenance work
- **Asset register** — the asset register
- **Maintenance planning** — routines and contractors
- **Maintenance reports** — maintenance figures
- **Resident billing** — resident billing profiles
- **Billing plans** — charges and plans
- **Invoices** — draft, issue and adjust invoices
- **Payments** — record payments and print receipts
- **Refunds** — request and approve refunds
- **Accounts payable** — supplier invoices and payments
- **Expenses** — expenses and their approval
- **Ledger** — journal entries and reconciliation
- **Financial reports** — revenue, receivables and cash flow
- **Payment settings** — payment gateway status
- **Organization profile** — your organization’s profile
- **Features** — which optional modules are switched on, and where that was decided
- **Accounts** — create accounts, assign roles, suspend and reset
- **Role approvals** — approve or reject privileged roles another administrator asked for
- **Access control** — widen or narrow what a role, or one person, may do; changes are recorded
- **Roles & permissions** — what each role may do
- **Active sessions** — see and end signed-in sessions
- **Facilities & branches** — facilities and branches
- **Departments** — departments
- **Facility services** — services a facility offers, and settings
- **Capacity overview** — capacity overview
- **Audit logs** — search, inspect and export the audit trail
- **Security events** — review refusals, failures and sensitive actions
- **Access reviews** — confirm or remove who holds which role
- **Consultations** — schedule, consent to, hold and write up consultations
- **AI drafts** — ask for AI drafts where a provider is approved, and review them
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Family access** — give, change and revoke family access
- **Family updates** — write and publish updates, and share documents
- **Family requests** — answer families
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Care Manager

Leads care: assessments and care plans, daily care review, staff assignments, incidents and what families are told.

Opens at `/care-manager`. On a phone the bottom bar holds Home, Residents, Care plans, Tasks; everything else is under **More**.

- **Residents** — find a resident and open the parts of the record your role allows
- **Register resident** — register a new resident step by step, saving as you go
- **Admissions** — follow applications from draft to admission
- **Enquiries** — record and follow up admission enquiries
- **Daily care** — fill in each resident’s basic daily report and save it
- **Daily reports** — record, read and, where your role allows, amend each resident’s report of the day
- **Saved reports** — find finalized reports and your own saved drafts
- **Care plans** — read, write, approve and review care plans
- **Plan templates** — keep reusable plan templates
- **Tasks** — create, assign, link, check and escalate tasks, as a list or board
- **Shift handover** — write and acknowledge shift handovers
- **Care reports** — care delivery figures and export
- **Clinical records** — signed, versioned clinical records
- **Rehabilitation plans** — rehabilitation plans and goals
- **Therapy sessions** — schedule and record sessions
- **Assistive equipment** — assistive equipment and who has it
- **Incidents** — report incidents and follow their review
- **Emergency alerts** — raise and respond to internal emergency alerts
- **Diet requirements** — nutrition assessments, diet plans and requirements
- **Meal orders** — order, produce and deliver meals
- **Menus** — plan and approve menus
- **Meal reports** — meal and waste figures
- **Activities** — plan activities, enrol residents and record attendance
- **Activity reports** — participation figures
- **Visits** — book, approve and check visitors in and out
- **Visitors** — visitor records and restrictions
- **Trips** — request, approve, assign and record trips
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **Appointments** — resident and staff appointments, and who is free
- **My work** — your shifts, attendance, leave and payslips
- **Maintenance requests** — report a fault and follow it
- **Consultations** — schedule, consent to, hold and write up consultations
- **Health devices** — register health devices and read what they report
- **AI drafts** — ask for AI drafts where a provider is approved, and review them
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Family access** — give, change and revoke family access
- **Family updates** — write and publish updates, and share documents
- **Family requests** — answer families
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Caregiver

Gives daily care to the residents assigned to you. Record what you did as you do it, and read the handover at the start of each shift.

Opens at `/caregiver`. On a phone the bottom bar holds Home, Daily care, Residents, Tasks; everything else is under **More**.

- **Residents** — find a resident and open the parts of the record your role allows
- **Daily care** — fill in each resident’s basic daily report and save it
- **Daily reports** — record, read and, where your role allows, amend each resident’s report of the day
- **Saved reports** — find finalized reports and your own saved drafts
- **Care plans** — read, write, approve and review care plans
- **Tasks** — create, assign, link, check and escalate tasks, as a list or board
- **Shift handover** — write and acknowledge shift handovers
- **Incidents** — report incidents and follow their review
- **Emergency alerts** — raise and respond to internal emergency alerts
- **Diet requirements** — nutrition assessments, diet plans and requirements
- **Meal orders** — order, produce and deliver meals
- **Menus** — plan and approve menus
- **Activities** — plan activities, enrol residents and record attendance
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **Appointments** — resident and staff appointments, and who is free
- **My work** — your shifts, attendance, leave and payslips
- **Maintenance requests** — report a fault and follow it
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Family updates** — write and publish updates, and share documents
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Nurse

Nursing care, observations, medication administration and escalations. Always check identity, allergy warnings and the prescription before giving medicine.

Opens at `/nurse`. On a phone the bottom bar holds Home, Residents, Medication schedule, Vital signs; everything else is under **More**.

- **Residents** — find a resident and open the parts of the record your role allows
- **Daily care** — fill in each resident’s basic daily report and save it
- **Daily reports** — record, read and, where your role allows, amend each resident’s report of the day
- **Saved reports** — find finalized reports and your own saved drafts
- **Care plans** — read, write, approve and review care plans
- **Tasks** — create, assign, link, check and escalate tasks, as a list or board
- **Shift handover** — write and acknowledge shift handovers
- **Care reports** — care delivery figures and export
- **Clinical records** — signed, versioned clinical records
- **Vital signs** — record vital signs and read trends
- **Alert limits** — view and approve the limits that flag a measurement
- **Escalations** — raise and answer clinical concerns
- **Laboratory** — requests, results and attachments
- **Clinical reports** — clinical figures
- **Medication schedule** — doses due, and recording what was given or why not
- **Prescriptions** — write, verify, query and stop prescriptions
- **Administration records** — the record of medication given
- **Dispensing** — dispensing requests, supply and returns
- **Medication catalogue** — the medication catalogue
- **Medication stock** — batches, expiry and quantities
- **Stock movements** — the medication stock ledger
- **Medication reports** — medication figures and export
- **Rehabilitation plans** — rehabilitation plans and goals
- **Therapy sessions** — schedule and record sessions
- **Assistive equipment** — assistive equipment and who has it
- **Incidents** — report incidents and follow their review
- **Emergency alerts** — raise and respond to internal emergency alerts
- **Diet requirements** — nutrition assessments, diet plans and requirements
- **Meal orders** — order, produce and deliver meals
- **Menus** — plan and approve menus
- **Meal reports** — meal and waste figures
- **Activities** — plan activities, enrol residents and record attendance
- **Activity reports** — participation figures
- **Trips** — request, approve, assign and record trips
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **Appointments** — resident and staff appointments, and who is free
- **My work** — your shifts, attendance, leave and payslips
- **Maintenance requests** — report a fault and follow it
- **Consultations** — schedule, consent to, hold and write up consultations
- **Health devices** — register health devices and read what they report
- **AI drafts** — ask for AI drafts where a provider is approved, and review them
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Family updates** — write and publish updates, and share documents
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Doctor

Medical history, diagnoses, treatment plans, prescriptions and consultations. Signed records are corrected by a new version, never edited.

Opens at `/doctor`. On a phone the bottom bar holds Home, Residents, Clinical records, Appointments; everything else is under **More**.

- **Residents** — find a resident and open the parts of the record your role allows
- **Daily reports** — record, read and, where your role allows, amend each resident’s report of the day
- **Saved reports** — find finalized reports and your own saved drafts
- **Care plans** — read, write, approve and review care plans
- **Care reports** — care delivery figures and export
- **Clinical records** — signed, versioned clinical records
- **Vital signs** — record vital signs and read trends
- **Alert limits** — view and approve the limits that flag a measurement
- **Escalations** — raise and answer clinical concerns
- **Laboratory** — requests, results and attachments
- **Clinical reports** — clinical figures
- **Medication schedule** — doses due, and recording what was given or why not
- **Prescriptions** — write, verify, query and stop prescriptions
- **Administration records** — the record of medication given
- **Dispensing** — dispensing requests, supply and returns
- **Medication reports** — medication figures and export
- **Rehabilitation plans** — rehabilitation plans and goals
- **Therapy sessions** — schedule and record sessions
- **Assistive equipment** — assistive equipment and who has it
- **Incidents** — report incidents and follow their review
- **Emergency alerts** — raise and respond to internal emergency alerts
- **Diet requirements** — nutrition assessments, diet plans and requirements
- **Meal reports** — meal and waste figures
- **Activities** — plan activities, enrol residents and record attendance
- **Activity reports** — participation figures
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **Appointments** — resident and staff appointments, and who is free
- **My work** — your shifts, attendance, leave and payslips
- **Consultations** — schedule, consent to, hold and write up consultations
- **Health devices** — register health devices and read what they report
- **AI drafts** — ask for AI drafts where a provider is approved, and review them
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Family updates** — write and publish updates, and share documents
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## HR Manager

Employees, contracts, training, attendance, leave and payroll preparation. Someone else approves and pays what you prepare.

Opens at `/hr-manager`. On a phone the bottom bar holds Home, Employees, Attendance, Leave requests; everything else is under **More**.

- **Emergency alerts** — raise and respond to internal emergency alerts
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **Appointments** — resident and staff appointments, and who is free
- **My work** — your shifts, attendance, leave and payslips
- **Employees** — employee records
- **Attendance** — clock-ins, corrections, approval and monthly summaries
- **Leave requests** — decide leave requests
- **Training & certifications** — training and competency records, verification, requirements and expiry
- **Payroll** — prepare, approve and pay payroll runs
- **Workforce reports** — workforce figures
- **Accounts** — create accounts, assign roles, suspend and reset
- **Roles & permissions** — what each role may do
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Guest / Family Member

A family member sees what the facility shares about linked residents, asks to visit, sends requests and writes to the care team. Access depends on the resident’s consent or legal authority.

Opens at `/guest`. On a phone the bottom bar holds Home, My residents, Messages, Feedback and requests; everything else is under **More**.

- **My residents** — what is shared with you about each linked resident
- **Feedback and requests** — send enquiries, feedback and requests, and read replies
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Notifications** — what is waiting, and email and push choices
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Facility Manager

Facility operations: rooms, staff coverage, maintenance, stock, visits and transport.

Opens at `/facility-manager`. On a phone the bottom bar holds Home, Residents, Rooms & beds, Work orders; everything else is under **More**.

- **Residents** — find a resident and open the parts of the record your role allows
- **Register resident** — register a new resident step by step, saving as you go
- **Admissions** — follow applications from draft to admission
- **Enquiries** — record and follow up admission enquiries
- **Daily reports** — record, read and, where your role allows, amend each resident’s report of the day
- **Saved reports** — find finalized reports and your own saved drafts
- **Tasks** — create, assign, link, check and escalate tasks, as a list or board
- **Incidents** — report incidents and follow their review
- **Emergency alerts** — raise and respond to internal emergency alerts
- **Kitchen stock** — ingredient stock and waste
- **Visits** — book, approve and check visitors in and out
- **Visitors** — visitor records and restrictions
- **Trips** — request, approve, assign and record trips
- **Fleet** — vehicles, drivers and logs
- **Transport reports** — trip figures
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **Appointments** — resident and staff appointments, and who is free
- **My work** — your shifts, attendance, leave and payslips
- **Employees** — employee records
- **Workforce reports** — workforce figures
- **Rooms & beds** — rooms, beds, allocation and cleaning status
- **Reservations** — bed reservations
- **Occupancy** — occupancy figures and calendar
- **Buildings & categories** — buildings, floors and room categories
- **Stock** — quantities, receipts, issues and transfers
- **Item catalogue** — the item catalogue
- **Stock locations** — stock locations
- **Stock counts** — stock counts and adjustments
- **Purchase requests** — ask for purchases and decide them
- **Inventory reports** — stock value and movement
- **Maintenance requests** — report a fault and follow it
- **Work orders** — carry out and verify maintenance work
- **Asset register** — the asset register
- **Maintenance planning** — routines and contractors
- **Maintenance reports** — maintenance figures
- **Features** — which optional modules are switched on, and where that was decided
- **Facilities & branches** — facilities and branches
- **Departments** — departments
- **Facility services** — services a facility offers, and settings
- **Capacity overview** — capacity overview
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Branch Manager

The same oversight for one branch.

Opens at `/branch-manager`. On a phone the bottom bar holds Home, Residents, Visits, Report centre; everything else is under **More**.

- **Residents** — find a resident and open the parts of the record your role allows
- **Register resident** — register a new resident step by step, saving as you go
- **Admissions** — follow applications from draft to admission
- **Enquiries** — record and follow up admission enquiries
- **Daily reports** — record, read and, where your role allows, amend each resident’s report of the day
- **Saved reports** — find finalized reports and your own saved drafts
- **Tasks** — create, assign, link, check and escalate tasks, as a list or board
- **Incidents** — report incidents and follow their review
- **Emergency alerts** — raise and respond to internal emergency alerts
- **Kitchen stock** — ingredient stock and waste
- **Visits** — book, approve and check visitors in and out
- **Visitors** — visitor records and restrictions
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **Appointments** — resident and staff appointments, and who is free
- **My work** — your shifts, attendance, leave and payslips
- **Employees** — employee records
- **Attendance** — clock-ins, corrections, approval and monthly summaries
- **Workforce reports** — workforce figures
- **Rooms & beds** — rooms, beds, allocation and cleaning status
- **Reservations** — bed reservations
- **Occupancy** — occupancy figures and calendar
- **Buildings & categories** — buildings, floors and room categories
- **Stock** — quantities, receipts, issues and transfers
- **Item catalogue** — the item catalogue
- **Stock locations** — stock locations
- **Stock counts** — stock counts and adjustments
- **Inventory reports** — stock value and movement
- **Maintenance requests** — report a fault and follow it
- **Resident billing** — resident billing profiles
- **Billing plans** — charges and plans
- **Invoices** — draft, issue and adjust invoices
- **Payments** — record payments and print receipts
- **Refunds** — request and approve refunds
- **Financial reports** — revenue, receivables and cash flow
- **Facilities & branches** — facilities and branches
- **Departments** — departments
- **Facility services** — services a facility offers, and settings
- **Capacity overview** — capacity overview
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Finance Officer

Billing, receipts, payables, expenses, the ledger and payroll approval. CareNest records money and never moves it.

Opens at `/finance-officer`. On a phone the bottom bar holds Home, Resident billing, Invoices, Payments; everything else is under **More**.

- **Emergency alerts** — raise and respond to internal emergency alerts
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **My work** — your shifts, attendance, leave and payslips
- **Payroll** — prepare, approve and pay payroll runs
- **Purchase orders** — orders and goods received
- **Suppliers** — suppliers and their performance
- **Resident billing** — resident billing profiles
- **Billing plans** — charges and plans
- **Invoices** — draft, issue and adjust invoices
- **Payments** — record payments and print receipts
- **Refunds** — request and approve refunds
- **Accounts payable** — supplier invoices and payments
- **Expenses** — expenses and their approval
- **Ledger** — journal entries and reconciliation
- **Financial reports** — revenue, receivables and cash flow
- **Payment settings** — payment gateway status
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Pharmacist

Reviews prescriptions, dispenses and keeps medication stock. Query anything unclear before dispensing.

Opens at `/pharmacist`. On a phone the bottom bar holds Home, Prescriptions, Dispensing, Medication stock; everything else is under **More**.

- **Residents** — find a resident and open the parts of the record your role allows
- **Medication schedule** — doses due, and recording what was given or why not
- **Prescriptions** — write, verify, query and stop prescriptions
- **Administration records** — the record of medication given
- **Dispensing** — dispensing requests, supply and returns
- **Medication catalogue** — the medication catalogue
- **Medication stock** — batches, expiry and quantities
- **Stock movements** — the medication stock ledger
- **Medication reports** — medication figures and export
- **Emergency alerts** — raise and respond to internal emergency alerts
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **My work** — your shifts, attendance, leave and payslips
- **Purchase requests** — ask for purchases and decide them
- **Maintenance requests** — report a fault and follow it
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Physiotherapist

Rehabilitation plans, therapy sessions, progress and equipment.

Opens at `/physiotherapist`. On a phone the bottom bar holds Home, Residents, Therapy sessions, Calendar; everything else is under **More**.

- **Residents** — find a resident and open the parts of the record your role allows
- **Care plans** — read, write, approve and review care plans
- **Tasks** — create, assign, link, check and escalate tasks, as a list or board
- **Care reports** — care delivery figures and export
- **Clinical records** — signed, versioned clinical records
- **Rehabilitation plans** — rehabilitation plans and goals
- **Therapy sessions** — schedule and record sessions
- **Assistive equipment** — assistive equipment and who has it
- **Incidents** — report incidents and follow their review
- **Emergency alerts** — raise and respond to internal emergency alerts
- **Activities** — plan activities, enrol residents and record attendance
- **Activity reports** — participation figures
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **Appointments** — resident and staff appointments, and who is free
- **My work** — your shifts, attendance, leave and payslips
- **Maintenance requests** — report a fault and follow it
- **Consultations** — schedule, consent to, hold and write up consultations
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Nutritionist

Nutrition assessments and diet plans, and review of menus against them.

Opens at `/nutritionist`. On a phone the bottom bar holds Home, Residents, Diet requirements, Menus; everything else is under **More**.

- **Residents** — find a resident and open the parts of the record your role allows
- **Emergency alerts** — raise and respond to internal emergency alerts
- **Diet requirements** — nutrition assessments, diet plans and requirements
- **Meal orders** — order, produce and deliver meals
- **Menus** — plan and approve menus
- **Recipes** — recipes and ingredients
- **Meal reports** — meal and waste figures
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **Appointments** — resident and staff appointments, and who is free
- **My work** — your shifts, attendance, leave and payslips
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Notifications** — what is waiting, and email and push choices
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Kitchen Manager

Menus, recipes, meal production, kitchen stock and food safety checks. Check dietary warnings before plating.

Opens at `/kitchen-manager`. On a phone the bottom bar holds Home, Meal orders, Menus, Kitchen stock; everything else is under **More**.

- **Emergency alerts** — raise and respond to internal emergency alerts
- **Diet requirements** — nutrition assessments, diet plans and requirements
- **Meal orders** — order, produce and deliver meals
- **Menus** — plan and approve menus
- **Recipes** — recipes and ingredients
- **Kitchen stock** — ingredient stock and waste
- **Food safety** — scheduled kitchen safety checks
- **Meal reports** — meal and waste figures
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **My work** — your shifts, attendance, leave and payslips
- **Stock** — quantities, receipts, issues and transfers
- **Item catalogue** — the item catalogue
- **Stock locations** — stock locations
- **Stock counts** — stock counts and adjustments
- **Purchase requests** — ask for purchases and decide them
- **Inventory reports** — stock value and movement
- **Maintenance requests** — report a fault and follow it
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Notifications** — what is waiting, and email and push choices
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Activities Coordinator

Activities, enrolment, attendance and updates for families.

Opens at `/activities-coordinator`. On a phone the bottom bar holds Home, Residents, Activities, Calendar; everything else is under **More**.

- **Residents** — find a resident and open the parts of the record your role allows
- **Emergency alerts** — raise and respond to internal emergency alerts
- **Activities** — plan activities, enrol residents and record attendance
- **Activity reports** — participation figures
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **Appointments** — resident and staff appointments, and who is free
- **My work** — your shifts, attendance, leave and payslips
- **Maintenance requests** — report a fault and follow it
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Notifications** — what is waiting, and email and push choices
- **Family updates** — write and publish updates, and share documents
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Inventory Officer

Stock, counts, purchasing and suppliers.

Opens at `/inventory-officer`. On a phone the bottom bar holds Home, Stock, Purchase requests, Purchase orders; everything else is under **More**.

- **Emergency alerts** — raise and respond to internal emergency alerts
- **Kitchen stock** — ingredient stock and waste
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **My work** — your shifts, attendance, leave and payslips
- **Stock** — quantities, receipts, issues and transfers
- **Item catalogue** — the item catalogue
- **Stock locations** — stock locations
- **Stock counts** — stock counts and adjustments
- **Purchase requests** — ask for purchases and decide them
- **Purchase orders** — orders and goods received
- **Suppliers** — suppliers and their performance
- **Inventory reports** — stock value and movement
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Maintenance Officer

Fault reports, work orders, assets and planned routines.

Opens at `/maintenance-officer`. On a phone the bottom bar holds Home, Work orders, Maintenance requests, Asset register; everything else is under **More**.

- **Emergency alerts** — raise and respond to internal emergency alerts
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **My work** — your shifts, attendance, leave and payslips
- **Rooms & beds** — rooms, beds, allocation and cleaning status
- **Reservations** — bed reservations
- **Occupancy** — occupancy figures and calendar
- **Buildings & categories** — buildings, floors and room categories
- **Purchase requests** — ask for purchases and decide them
- **Maintenance requests** — report a fault and follow it
- **Work orders** — carry out and verify maintenance work
- **Asset register** — the asset register
- **Maintenance planning** — routines and contractors
- **Maintenance reports** — maintenance figures
- **Facilities & branches** — facilities and branches
- **Departments** — departments
- **Facility services** — services a facility offers, and settings
- **Capacity overview** — capacity overview
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Receptionist

The front desk: visits, passes, calls, deliveries and admission enquiries.

Opens at `/receptionist`. On a phone the bottom bar holds Home, Visits, Residents, Calls; everything else is under **More**.

- **Residents** — find a resident and open the parts of the record your role allows
- **Admissions** — follow applications from draft to admission
- **Enquiries** — record and follow up admission enquiries
- **Emergency alerts** — raise and respond to internal emergency alerts
- **Visits** — book, approve and check visitors in and out
- **Visitors** — visitor records and restrictions
- **Calls** — the reception call log
- **Deliveries** — deliveries received and handed over
- **Trips** — request, approve, assign and record trips
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **Appointments** — resident and staff appointments, and who is free
- **My work** — your shifts, attendance, leave and payslips
- **Rooms & beds** — rooms, beds, allocation and cleaning status
- **Reservations** — bed reservations
- **Occupancy** — occupancy figures and calendar
- **Buildings & categories** — buildings, floors and room categories
- **Maintenance requests** — report a fault and follow it
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Work alerts** — overdue and due work to acknowledge, and which alerts are on
- **Notifications** — what is waiting, and email and push choices
- **Family requests** — answer families
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application

## Transportation Coordinator

Vehicles, drivers, transport requests and trips.

Opens at `/transportation-coordinator`. On a phone the bottom bar holds Home, Trips, Fleet, Calendar; everything else is under **More**.

- **Residents** — find a resident and open the parts of the record your role allows
- **Emergency alerts** — raise and respond to internal emergency alerts
- **Trips** — request, approve, assign and record trips
- **Fleet** — vehicles, drivers and logs
- **Transport reports** — trip figures
- **Calendar** — shifts, appointments, tasks, leave, maintenance and reminders
- **Shifts** — weekly and monthly rosters, availability, swaps and workload
- **Appointments** — resident and staff appointments, and who is free
- **My work** — your shifts, attendance, leave and payslips
- **Maintenance requests** — report a fault and follow it
- **Messages** — conversations with colleagues or the care team
- **Announcements** — read, acknowledge and publish announcements
- **Notifications** — what is waiting, and email and push choices
- **Report centre** — run, export, save and schedule reports
- **Support** — ask for help, follow the replies and, for administrators, handle requests
- **Help** — what your role does and answers to common questions
- **My account** — profile, password, two-step sign-in, sessions and this application
