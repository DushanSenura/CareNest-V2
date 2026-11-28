# Permission matrix

Generated from `packages/permissions`. Do not edit; run `pnpm docs:permissions`.

| Permission                     | SA  | AD  | CM  | CG  | NU  | DR  | HR  | GU  | FM  | BM  | FO  | PH  | PT  | NT  | KM  | AC  | IO  | MO  | RC  | TC  |
| ------------------------------ | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `platform.monitor`             |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `organizations.manage`         |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `subscriptions.manage`         |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `backups.manage`               |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `security.monitor`             |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `platform_settings.manage`     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `facilities.read`              |  ✓  |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |  ✓  |     |     |
| `facilities.manage`            |  ✓  |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |
| `branches.read`                |  ✓  |  ✓  |     |     |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |
| `branches.manage`              |  ✓  |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |
| `admin_accounts.manage`        |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `facility_settings.manage`     |     |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |
| `organization_profile.manage`  |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `residents.read`               |     |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |     |     |     |  ✓  |     |  ✓  |  ✓  |  ✓  |     |     |     |     |     |     |
| `residents.create`             |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `residents.update`             |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `residents.change_status`      |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `residents.assign_staff`       |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `admissions.read`              |     |  ✓  |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |  ✓  |     |
| `admissions.create`            |     |  ✓  |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |  ✓  |     |
| `admissions.approve`           |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `linked_resident.read`         |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |
| `assessments.read`             |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `assessments.create`           |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `care_plans.read`              |     |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |
| `care_plans.create`            |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `care_plans.update`            |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `care_plans.review`            |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `daily_care.read`              |     |     |  ✓  |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `daily_care.create`            |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `daily_care.review`            |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `observations.read`            |     |     |  ✓  |  ✓  |  ✓  |  ✓  |     |     |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |
| `observations.create`          |     |     |  ✓  |  ✓  |  ✓  |     |     |     |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |
| `incidents.read`               |     |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |     |     |  ✓  |  ✓  |     |     |  ✓  |     |     |     |     |     |     |     |
| `incidents.create`             |     |     |  ✓  |  ✓  |  ✓  |     |     |     |     |  ✓  |     |     |  ✓  |     |     |     |     |     |     |     |
| `incidents.review`             |     |     |  ✓  |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `health_reports.read`          |     |  ✓  |  ✓  |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `health_reports.create`        |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `vitals.read`                  |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `vitals.create`                |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `medical_history.read`         |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `medical_history.manage`       |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `diagnoses.read`               |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `diagnoses.manage`             |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `treatment_plans.read`         |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `treatment_plans.manage`       |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `clinical_notes.read`          |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `clinical_notes.create`        |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `allergies.read`               |     |     |  ✓  |  ✓  |  ✓  |  ✓  |     |     |     |     |     |  ✓  |  ✓  |  ✓  |     |     |     |     |     |     |
| `allergies.manage`             |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `lab_requests.read`            |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `lab_requests.manage`          |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `clinical_escalations.create`  |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `clinical_thresholds.approve`  |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `clinical_escalations.respond` |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `emergencies.raise`            |     |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |     |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |
| `emergencies.respond`          |     |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |     |     |  ✓  |  ✓  |     |     |  ✓  |     |     |     |     |  ✓  |  ✓  |     |
| `emergencies.manage`           |     |  ✓  |  ✓  |     |  ✓  |  ✓  |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |
| `medications.read`             |     |  ✓  |     |     |  ✓  |  ✓  |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |
| `medications.prescribe`        |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `medications.review`           |     |     |     |     |     |  ✓  |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |
| `medications.administer`       |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `medication_stock.read`        |     |  ✓  |     |     |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |
| `medication_stock.manage`      |     |  ✓  |     |     |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |
| `tasks.read`                   |     |  ✓  |  ✓  |  ✓  |  ✓  |     |     |     |  ✓  |  ✓  |     |     |  ✓  |     |     |     |     |     |     |     |
| `tasks.manage`                 |     |  ✓  |  ✓  |     |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |
| `tasks.update_assigned`        |     |     |  ✓  |  ✓  |  ✓  |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |
| `shifts.read_own`              |     |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |     |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |
| `shifts.read`                  |     |  ✓  |  ✓  |     |     |     |  ✓  |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |
| `shifts.manage`                |     |  ✓  |     |     |     |     |  ✓  |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |
| `schedule.read`                |     |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |     |  ✓  |  ✓  |     |     |  ✓  |  ✓  |     |  ✓  |     |     |  ✓  |  ✓  |
| `schedule.manage`              |     |  ✓  |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |
| `staff.read`                   |     |  ✓  |     |     |     |     |  ✓  |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |
| `staff.manage`                 |     |  ✓  |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `attendance.manage`            |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `leave.request`                |     |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |     |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |
| `leave.approve`                |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `training.manage`              |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `certifications.manage`        |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `staff_documents.manage`       |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `billing.read`                 |     |  ✓  |     |     |     |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |
| `billing.manage`               |     |  ✓  |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |
| `announcements.read`           |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |
| `announcements.manage`         |  ✓  |  ✓  |     |     |     |     |  ✓  |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |
| `messages.use`                 |     |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |
| `notifications.read`           |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |
| `documents.read`               |     |  ✓  |  ✓  |     |  ✓  |  ✓  |     |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |
| `documents.upload`             |     |  ✓  |  ✓  |     |  ✓  |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |
| `reports.read`                 |     |  ✓  |  ✓  |     |  ✓  |  ✓  |  ✓  |     |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |     |  ✓  |
| `reports.export`               |     |  ✓  |  ✓  |     |     |     |  ✓  |     |  ✓  |     |  ✓  |  ✓  |     |     |     |     |  ✓  |     |     |     |
| `audit_logs.read`              |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `rooms.read`                   |     |  ✓  |     |     |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |  ✓  |  ✓  |     |
| `rooms.manage`                 |     |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |
| `rooms.allocate`               |     |  ✓  |     |     |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |     |     |     |
| `residents.read_directory`     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |  ✓  |     |     |  ✓  |  ✓  |
| `admission_enquiries.manage`   |     |  ✓  |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |  ✓  |     |
| `medications.dispense`         |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |
| `rehabilitation.read`          |     |     |  ✓  |     |  ✓  |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |
| `rehabilitation.manage`        |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |
| `nutrition.read`               |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |
| `nutrition.manage`             |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |
| `diet_requirements.read`       |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |
| `meals.read`                   |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |
| `kitchen.manage`               |     |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |
| `menus.approve`                |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |
| `activities.read`              |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |
| `activities.manage`            |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |
| `appointments.manage`          |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |
| `visitors.read`                |     |  ✓  |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |  ✓  |     |
| `visitors.manage`              |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |
| `transportation.read`          |     |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |  ✓  |
| `transportation.request`       |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |  ✓  |
| `transportation.manage`        |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |
| `inventory.read`               |     |  ✓  |     |     |     |     |     |     |  ✓  |  ✓  |     |     |     |     |  ✓  |     |  ✓  |     |     |     |
| `inventory.manage`             |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |
| `inventory.adjust`             |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |
| `suppliers.manage`             |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |
| `procurement.request`          |     |  ✓  |     |     |     |     |     |     |  ✓  |     |     |  ✓  |     |     |  ✓  |     |  ✓  |  ✓  |     |     |
| `procurement.approve`          |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `procurement.manage`           |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |
| `assets.read`                  |     |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |  ✓  |     |     |
| `assets.manage`                |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |
| `maintenance.read`             |     |  ✓  |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |  ✓  |     |     |
| `maintenance.request`          |     |  ✓  |     |     |     |     |     |     |  ✓  |  ✓  |     |     |     |     |     |     |     |  ✓  |     |     |
| `maintenance.manage`           |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |
| `payments.record`              |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |
| `payments.refund`              |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |
| `expenses.manage`              |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |
| `attendance.read`              |     |  ✓  |     |     |     |     |  ✓  |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |
| `payroll.read`                 |     |  ✓  |     |     |     |     |  ✓  |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |
| `payroll.prepare`              |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `payroll.approve`              |     |     |     |     |     |     |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |
| `roles.assign`                 |  ✓  |  ✓  |     |     |     |     |  ✓  |     |     |     |     |     |     |     |     |     |     |     |     |     |
| `account.manage_own`           |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |  ✓  |

SA = Super Admin · AD = Admin · CM = Care Manager · CG = Caregiver · NU = Nurse · DR = Doctor · HR = HR Manager · GU = Guest / Family Member · FM = Facility Manager · BM = Branch Manager · FO = Finance Officer · PH = Pharmacist · PT = Physiotherapist · NT = Nutritionist · KM = Kitchen Manager · AC = Activities Coordinator · IO = Inventory Officer · MO = Maintenance Officer · RC = Receptionist · TC = Transportation Coordinator

Scope rules and open decisions: [permissions/README.md](permissions/README.md).
