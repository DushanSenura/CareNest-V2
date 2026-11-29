-- CreateEnum
CREATE TYPE "employment_category" AS ENUM ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'TEMPORARY');

-- CreateEnum
CREATE TYPE "employment_status" AS ENUM ('ONBOARDING', 'ACTIVE', 'SUSPENDED', 'OFFBOARDING', 'OFFBOARDED');

-- CreateEnum
CREATE TYPE "checklist_phase" AS ENUM ('ONBOARDING', 'OFFBOARDING');

-- CreateEnum
CREATE TYPE "credential_kind" AS ENUM ('QUALIFICATION', 'CERTIFICATION', 'TRAINING');

-- CreateEnum
CREATE TYPE "credential_status" AS ENUM ('PLANNED', 'COMPLETED', 'REVOKED');

-- CreateEnum
CREATE TYPE "employee_document_category" AS ENUM ('CONTRACT', 'IDENTIFICATION', 'QUALIFICATION', 'CERTIFICATE', 'OTHER');

-- CreateEnum
CREATE TYPE "review_status" AS ENUM ('DRAFT', 'SHARED', 'ACKNOWLEDGED');

-- CreateEnum
CREATE TYPE "attendance_source" AS ENUM ('SELF', 'MANUAL');

-- CreateEnum
CREATE TYPE "leave_type" AS ENUM ('ANNUAL', 'CASUAL', 'SICK', 'MATERNITY', 'UNPAID', 'OTHER');

-- CreateEnum
CREATE TYPE "leave_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "pay_type" AS ENUM ('MONTHLY', 'HOURLY');

-- CreateEnum
CREATE TYPE "payroll_rule_kind" AS ENUM ('EMPLOYEE_DEDUCTION', 'TAX', 'EMPLOYER_CONTRIBUTION');

-- CreateEnum
CREATE TYPE "payroll_rule_method" AS ENUM ('PERCENT', 'BRACKETS', 'FIXED');

-- CreateEnum
CREATE TYPE "payroll_rule_base" AS ENUM ('BASIC', 'GROSS');

-- CreateEnum
CREATE TYPE "payroll_rule_status" AS ENUM ('PROPOSED', 'APPROVED', 'RETIRED');

-- CreateEnum
CREATE TYPE "payroll_run_status" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "shift_kind" AS ENUM ('MORNING', 'AFTERNOON', 'NIGHT', 'CUSTOM');

-- CreateEnum
CREATE TYPE "shift_status" AS ENUM ('SCHEDULED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "availability_kind" AS ENUM ('UNAVAILABLE', 'PREFERRED');

-- CreateEnum
CREATE TYPE "swap_status" AS ENUM ('PENDING_COLLEAGUE', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "appointment_category" AS ENUM ('MEDICAL', 'THERAPY', 'CONSULTATION', 'EXTERNAL', 'FAMILY_VISIT', 'STAFF_MEETING');

-- CreateEnum
CREATE TYPE "appointment_status" AS ENUM ('SCHEDULED', 'COMPLETED', 'MISSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "appointment_event_kind" AS ENUM ('BOOKED', 'RESCHEDULED', 'UPDATED', 'COMPLETED', 'MISSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "task_event_kind" AS ENUM ('CREATED', 'UPDATED', 'STATUS_CHANGED', 'CHECKLIST_CHANGED', 'COMMENTED', 'ATTACHED');

-- AlterTable
ALTER TABLE "care_tasks" ADD COLUMN     "department_id" UUID;

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "number" VARCHAR(24) NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "department_id" UUID,
    "job_title" VARCHAR(120) NOT NULL,
    "category" "employment_category" NOT NULL,
    "status" "employment_status" NOT NULL DEFAULT 'ONBOARDING',
    "started_on" DATE NOT NULL,
    "ended_on" DATE,
    "end_reason" VARCHAR(1000),
    "national_id" VARCHAR(64),
    "emergency_contact_name" VARCHAR(160),
    "emergency_contact_phone" VARCHAR(32),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employment_contracts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "employee_id" UUID NOT NULL,
    "category" "employment_category" NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "hours_per_week" DECIMAL(5,1),
    "reference" VARCHAR(80),
    "notes" VARCHAR(2000),
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employment_contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_checklist_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "employee_id" UUID NOT NULL,
    "phase" "checklist_phase" NOT NULL,
    "position" INTEGER NOT NULL,
    "label" VARCHAR(200) NOT NULL,
    "done_by_id" UUID,
    "done_at" TIMESTAMPTZ(3),

    CONSTRAINT "employee_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_credentials" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "employee_id" UUID NOT NULL,
    "kind" "credential_kind" NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "issuer" VARCHAR(160),
    "reference" VARCHAR(80),
    "status" "credential_status" NOT NULL,
    "completed_on" DATE,
    "expires_on" DATE,
    "document_id" UUID,
    "note" VARCHAR(1000),
    "recorded_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "staff_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "employee_id" UUID NOT NULL,
    "category" "employee_document_category" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "file_name" VARCHAR(160) NOT NULL,
    "mime_type" VARCHAR(80) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "storage_key" VARCHAR(200) NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),
    "archived_reason" VARCHAR(400),

    CONSTRAINT "employee_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "performance_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "employee_id" UUID NOT NULL,
    "period_from" DATE NOT NULL,
    "period_to" DATE NOT NULL,
    "rating" INTEGER NOT NULL,
    "strengths" VARCHAR(4000) NOT NULL,
    "goals" VARCHAR(4000) NOT NULL,
    "status" "review_status" NOT NULL DEFAULT 'DRAFT',
    "reviewer_id" UUID NOT NULL,
    "shared_at" TIMESTAMPTZ(3),
    "employee_comment" VARCHAR(2000),
    "acknowledged_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "performance_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "employee_id" UUID NOT NULL,
    "work_date" DATE NOT NULL,
    "clock_in" TIMESTAMPTZ(3) NOT NULL,
    "clock_out" TIMESTAMPTZ(3),
    "source" "attendance_source" NOT NULL,
    "note" VARCHAR(1000),
    "corrects_id" UUID,
    "voided" BOOLEAN NOT NULL DEFAULT false,
    "superseded" BOOLEAN NOT NULL DEFAULT false,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_balances" (
    "employee_id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "type" "leave_type" NOT NULL,
    "entitled_days" DECIMAL(5,1) NOT NULL,
    "set_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "leave_balances_pkey" PRIMARY KEY ("employee_id","year","type")
);

-- CreateTable
CREATE TABLE "leave_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "employee_id" UUID NOT NULL,
    "type" "leave_type" NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "days" DECIMAL(5,1) NOT NULL,
    "reason" VARCHAR(1000),
    "status" "leave_status" NOT NULL DEFAULT 'PENDING',
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_structures" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "employee_id" UUID NOT NULL,
    "effective_from" DATE NOT NULL,
    "pay_type" "pay_type" NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "basic_amount" DECIMAL(14,2) NOT NULL,
    "overtime_rate" DECIMAL(14,2) NOT NULL,
    "components" JSONB NOT NULL,
    "note" VARCHAR(1000),
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "salary_structures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_rules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "kind" "payroll_rule_kind" NOT NULL,
    "method" "payroll_rule_method" NOT NULL,
    "base" "payroll_rule_base" NOT NULL,
    "rate" DECIMAL(7,4),
    "amount" DECIMAL(14,2),
    "brackets" JSONB,
    "effective_from" DATE NOT NULL,
    "basis" VARCHAR(1000) NOT NULL,
    "status" "payroll_rule_status" NOT NULL DEFAULT 'PROPOSED',
    "proposed_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "retired_by_id" UUID,
    "retired_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "period_from" DATE NOT NULL,
    "period_to" DATE NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "payroll_run_status" NOT NULL DEFAULT 'DRAFT',
    "prepared_by_id" UUID NOT NULL,
    "submitted_at" TIMESTAMPTZ(3),
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "paid_by_id" UUID,
    "paid_at" TIMESTAMPTZ(3),
    "payment_reference" VARCHAR(120),
    "note" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "run_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "hours" DECIMAL(14,2) NOT NULL,
    "overtime_hours" DECIMAL(14,2) NOT NULL,
    "adjustments" JSONB NOT NULL,
    "gross" DECIMAL(14,2) NOT NULL,
    "deductions" DECIMAL(14,2) NOT NULL,
    "employer_contributions" DECIMAL(14,2) NOT NULL,
    "net" DECIMAL(14,2) NOT NULL,
    "calculation" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_patterns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "kind" "shift_kind" NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "end_time" VARCHAR(5) NOT NULL,
    "required_staff" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "shift_patterns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shifts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "pattern_id" UUID,
    "shift_date" DATE NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "end_time" VARCHAR(5) NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "user_id" UUID,
    "status" "shift_status" NOT NULL DEFAULT 'SCHEDULED',
    "note" VARCHAR(500),
    "series_id" UUID,
    "created_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_swaps" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "shift_id" UUID NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "to_user_id" UUID NOT NULL,
    "note" VARCHAR(500),
    "status" "swap_status" NOT NULL DEFAULT 'PENDING_COLLEAGUE',
    "responded_at" TIMESTAMPTZ(3),
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shift_swaps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "availability_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "kind" "availability_kind" NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "note" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "availability_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "resident_id" UUID,
    "category" "appointment_category" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "location" VARCHAR(200),
    "notes" VARCHAR(2000),
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "appointment_status" NOT NULL DEFAULT 'SCHEDULED',
    "transport_required" BOOLEAN NOT NULL DEFAULT false,
    "transport_note" VARCHAR(500),
    "remind_minutes" INTEGER,
    "outcome" VARCHAR(2000),
    "created_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_attendees" (
    "appointment_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "appointment_attendees_pkey" PRIMARY KEY ("appointment_id","user_id")
);

-- CreateTable
CREATE TABLE "appointment_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "appointment_id" UUID NOT NULL,
    "kind" "appointment_event_kind" NOT NULL,
    "note" VARCHAR(2000),
    "detail" JSONB,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appointment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_checklist_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "task_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "label" VARCHAR(200) NOT NULL,
    "done_by_id" UUID,
    "done_at" TIMESTAMPTZ(3),

    CONSTRAINT "task_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_comments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "task_id" UUID NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_attachments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "task_id" UUID NOT NULL,
    "file_name" VARCHAR(160) NOT NULL,
    "mime_type" VARCHAR(80) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_key" VARCHAR(200) NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "task_id" UUID NOT NULL,
    "kind" "task_event_kind" NOT NULL,
    "detail" VARCHAR(300),
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "employees_user_id_key" ON "employees"("user_id");

-- CreateIndex
CREATE INDEX "employees_organization_id_facility_id_status_idx" ON "employees"("organization_id", "facility_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "employees_organization_id_number_key" ON "employees"("organization_id", "number");

-- CreateIndex
CREATE INDEX "employment_contracts_employee_id_starts_on_idx" ON "employment_contracts"("employee_id", "starts_on");

-- CreateIndex
CREATE INDEX "employee_checklist_items_employee_id_phase_idx" ON "employee_checklist_items"("employee_id", "phase");

-- CreateIndex
CREATE INDEX "staff_credentials_employee_id_kind_idx" ON "staff_credentials"("employee_id", "kind");

-- CreateIndex
CREATE INDEX "staff_credentials_status_expires_on_idx" ON "staff_credentials"("status", "expires_on");

-- CreateIndex
CREATE UNIQUE INDEX "employee_documents_storage_key_key" ON "employee_documents"("storage_key");

-- CreateIndex
CREATE INDEX "employee_documents_employee_id_created_at_idx" ON "employee_documents"("employee_id", "created_at");

-- CreateIndex
CREATE INDEX "performance_reviews_employee_id_period_to_idx" ON "performance_reviews"("employee_id", "period_to");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_entries_corrects_id_key" ON "attendance_entries"("corrects_id");

-- CreateIndex
CREATE INDEX "attendance_entries_employee_id_work_date_idx" ON "attendance_entries"("employee_id", "work_date");

-- CreateIndex
CREATE INDEX "attendance_entries_work_date_idx" ON "attendance_entries"("work_date");

-- CreateIndex
CREATE INDEX "leave_requests_employee_id_starts_on_idx" ON "leave_requests"("employee_id", "starts_on");

-- CreateIndex
CREATE INDEX "leave_requests_status_starts_on_idx" ON "leave_requests"("status", "starts_on");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structures_employee_id_effective_from_key" ON "salary_structures"("employee_id", "effective_from");

-- CreateIndex
CREATE INDEX "payroll_rules_organization_id_status_idx" ON "payroll_rules"("organization_id", "status");

-- CreateIndex
CREATE INDEX "payroll_runs_organization_id_period_from_idx" ON "payroll_runs"("organization_id", "period_from");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_lines_run_id_employee_id_key" ON "payroll_lines"("run_id", "employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "shift_patterns_facility_id_name_key" ON "shift_patterns"("facility_id", "name");

-- CreateIndex
CREATE INDEX "shifts_organization_id_facility_id_shift_date_idx" ON "shifts"("organization_id", "facility_id", "shift_date");

-- CreateIndex
CREATE INDEX "shifts_user_id_starts_at_idx" ON "shifts"("user_id", "starts_at");

-- CreateIndex
CREATE INDEX "shift_swaps_shift_id_status_idx" ON "shift_swaps"("shift_id", "status");

-- CreateIndex
CREATE INDEX "shift_swaps_to_user_id_status_idx" ON "shift_swaps"("to_user_id", "status");

-- CreateIndex
CREATE INDEX "availability_entries_user_id_starts_on_idx" ON "availability_entries"("user_id", "starts_on");

-- CreateIndex
CREATE INDEX "appointments_organization_id_facility_id_starts_at_idx" ON "appointments"("organization_id", "facility_id", "starts_at");

-- CreateIndex
CREATE INDEX "appointments_resident_id_starts_at_idx" ON "appointments"("resident_id", "starts_at");

-- CreateIndex
CREATE INDEX "appointment_attendees_user_id_idx" ON "appointment_attendees"("user_id");

-- CreateIndex
CREATE INDEX "appointment_events_appointment_id_created_at_idx" ON "appointment_events"("appointment_id", "created_at");

-- CreateIndex
CREATE INDEX "task_checklist_items_task_id_idx" ON "task_checklist_items"("task_id");

-- CreateIndex
CREATE INDEX "task_comments_task_id_created_at_idx" ON "task_comments"("task_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "task_attachments_storage_key_key" ON "task_attachments"("storage_key");

-- CreateIndex
CREATE INDEX "task_attachments_task_id_idx" ON "task_attachments"("task_id");

-- CreateIndex
CREATE INDEX "task_events_task_id_created_at_idx" ON "task_events"("task_id", "created_at");

-- AddForeignKey
ALTER TABLE "care_tasks" ADD CONSTRAINT "care_tasks_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_facility_id_branch_id_fkey" FOREIGN KEY ("facility_id", "branch_id") REFERENCES "branches"("facility_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employment_contracts" ADD CONSTRAINT "employment_contracts_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_checklist_items" ADD CONSTRAINT "employee_checklist_items_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_credentials" ADD CONSTRAINT "staff_credentials_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_credentials" ADD CONSTRAINT "staff_credentials_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "employee_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_documents" ADD CONSTRAINT "employee_documents_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "performance_reviews" ADD CONSTRAINT "performance_reviews_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_entries" ADD CONSTRAINT "attendance_entries_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_entries" ADD CONSTRAINT "attendance_entries_corrects_id_fkey" FOREIGN KEY ("corrects_id") REFERENCES "attendance_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structures" ADD CONSTRAINT "salary_structures_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_rules" ADD CONSTRAINT "payroll_rules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_lines" ADD CONSTRAINT "payroll_lines_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_lines" ADD CONSTRAINT "payroll_lines_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_patterns" ADD CONSTRAINT "shift_patterns_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_facility_id_branch_id_fkey" FOREIGN KEY ("facility_id", "branch_id") REFERENCES "branches"("facility_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_pattern_id_fkey" FOREIGN KEY ("pattern_id") REFERENCES "shift_patterns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_swaps" ADD CONSTRAINT "shift_swaps_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_facility_id_branch_id_fkey" FOREIGN KEY ("facility_id", "branch_id") REFERENCES "branches"("facility_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_attendees" ADD CONSTRAINT "appointment_attendees_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_events" ADD CONSTRAINT "appointment_events_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_checklist_items" ADD CONSTRAINT "task_checklist_items_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "care_tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "care_tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_attachments" ADD CONSTRAINT "task_attachments_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "care_tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_events" ADD CONSTRAINT "task_events_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "care_tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express.

-- Nobody is rostered twice at once, and a resident has one appointment at a time.
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_time_check" CHECK ("ends_at" > "starts_at");
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_no_overlap"
  EXCLUDE USING gist ("user_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&)
  WHERE ("status" = 'SCHEDULED' AND "user_id" IS NOT NULL);
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_time_check" CHECK ("ends_at" > "starts_at");
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_resident_no_overlap"
  EXCLUDE USING gist ("resident_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&)
  WHERE ("status" = 'SCHEDULED' AND "resident_id" IS NOT NULL);
CREATE UNIQUE INDEX "shift_swaps_open_key" ON "shift_swaps" ("shift_id")
  WHERE "status" IN ('PENDING_COLLEAGUE', 'PENDING_APPROVAL');

ALTER TABLE "availability_entries" ADD CONSTRAINT "availability_entries_range_check"
  CHECK ("ends_on" >= "starts_on");
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_check"
  CHECK ("ends_on" >= "starts_on" AND "days" > 0 AND "days" <= ("ends_on" - "starts_on" + 1));
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_no_overlap"
  EXCLUDE USING gist ("employee_id" WITH =, daterange("starts_on", "ends_on", '[]') WITH &&)
  WHERE ("status" IN ('PENDING', 'APPROVED'));
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_check" CHECK ("entitled_days" >= 0);
ALTER TABLE "performance_reviews" ADD CONSTRAINT "performance_reviews_check"
  CHECK ("rating" BETWEEN 1 AND 5 AND "period_to" >= "period_from");

-- One attendance entry may be open per employee. Entries are corrected, never rewritten.
ALTER TABLE "attendance_entries" ADD CONSTRAINT "attendance_entries_time_check"
  CHECK ("clock_out" IS NULL OR "clock_out" > "clock_in");
CREATE UNIQUE INDEX "attendance_entries_open_key" ON "attendance_entries" ("employee_id")
  WHERE "clock_out" IS NULL AND NOT "superseded" AND NOT "voided";
CREATE TRIGGER "attendance_entries_fixed" BEFORE UPDATE ON "attendance_entries"
  FOR EACH ROW WHEN (
    (OLD."employee_id", OLD."work_date", OLD."clock_in", OLD."source", OLD."note", OLD."corrects_id", OLD."voided", OLD."recorded_by_id")
    IS DISTINCT FROM
    (NEW."employee_id", NEW."work_date", NEW."clock_in", NEW."source", NEW."note", NEW."corrects_id", NEW."voided", NEW."recorded_by_id")
    OR (OLD."clock_out" IS NOT NULL AND NEW."clock_out" IS DISTINCT FROM OLD."clock_out")
    OR (OLD."superseded" AND NOT NEW."superseded")
  ) EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "attendance_entries_keep" BEFORE DELETE ON "attendance_entries"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();

-- Pay: one live run per period, three different people, and fixed figures after submission.
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_period_check" CHECK ("period_to" >= "period_from");
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_no_overlap"
  EXCLUDE USING gist ("organization_id" WITH =, "currency" WITH =, daterange("period_from", "period_to", '[]') WITH &&)
  WHERE ("status" <> 'CANCELLED');
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_segregation_check" CHECK (
  ("approved_by_id" IS NULL OR "approved_by_id" <> "prepared_by_id")
  AND ("paid_by_id" IS NULL OR ("paid_by_id" <> "prepared_by_id" AND "paid_by_id" <> "approved_by_id"))
);
ALTER TABLE "payroll_lines" ADD CONSTRAINT "payroll_lines_net_check" CHECK ("gross" >= 0 AND "hours" >= 0 AND "overtime_hours" >= 0);

CREATE FUNCTION "reject_closed_payroll_line"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target := OLD."run_id";
  ELSE
    target := NEW."run_id";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "payroll_runs" r WHERE r."id" = target AND r."status" = 'DRAFT') THEN
    RAISE EXCEPTION 'Payroll lines change only while the run is a draft' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "payroll_lines_draft_only" BEFORE INSERT OR UPDATE OR DELETE ON "payroll_lines"
  FOR EACH ROW EXECUTE FUNCTION "reject_closed_payroll_line"();
CREATE TRIGGER "payroll_runs_keep" BEFORE DELETE ON "payroll_runs"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "payroll_rules_keep" BEFORE DELETE ON "payroll_rules"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "payroll_rules_fixed" BEFORE UPDATE ON "payroll_rules"
  FOR EACH ROW WHEN (
    (OLD."organization_id", OLD."name", OLD."kind", OLD."method", OLD."base", OLD."rate", OLD."amount", OLD."brackets", OLD."effective_from", OLD."basis")
    IS DISTINCT FROM
    (NEW."organization_id", NEW."name", NEW."kind", NEW."method", NEW."base", NEW."rate", NEW."amount", NEW."brackets", NEW."effective_from", NEW."basis")
  ) EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "salary_structures_append_only" BEFORE UPDATE OR DELETE ON "salary_structures"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "employment_contracts_append_only" BEFORE UPDATE OR DELETE ON "employment_contracts"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "employees_keep" BEFORE DELETE ON "employees"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();

-- A review the employee has seen is not rewritten.
CREATE TRIGGER "performance_reviews_shared" BEFORE UPDATE ON "performance_reviews"
  FOR EACH ROW WHEN (
    OLD."status" <> 'DRAFT' AND
    (OLD."rating", OLD."strengths", OLD."goals", OLD."period_from", OLD."period_to", OLD."reviewer_id")
    IS DISTINCT FROM
    (NEW."rating", NEW."strengths", NEW."goals", NEW."period_from", NEW."period_to", NEW."reviewer_id")
  ) EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "performance_reviews_keep" BEFORE DELETE ON "performance_reviews"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();

CREATE TRIGGER "appointment_events_append_only" BEFORE UPDATE OR DELETE ON "appointment_events"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "task_events_append_only" BEFORE UPDATE OR DELETE ON "task_events"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "task_comments_append_only" BEFORE UPDATE OR DELETE ON "task_comments"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
