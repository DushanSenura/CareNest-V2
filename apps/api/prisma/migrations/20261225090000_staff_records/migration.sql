-- Probation, employment history, attendance approval, credential verification and reminders,
-- mandatory training requirements and leave supporting documents. Additive only.

ALTER TYPE "credential_kind" ADD VALUE 'COMPETENCY';
ALTER TYPE "notification_category" ADD VALUE 'STAFF';

CREATE TYPE "employment_event_kind" AS ENUM
  ('HIRED', 'TRANSFER', 'ROLE_CHANGE', 'STATUS_CHANGE', 'PROBATION_CONFIRMED', 'PROBATION_EXTENDED');

ALTER TABLE "employees"
  ADD COLUMN "probation_ends_on" DATE,
  ADD COLUMN "probation_confirmed_on" DATE;

CREATE TABLE "employment_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "employee_id" UUID NOT NULL,
  "kind" "employment_event_kind" NOT NULL,
  "effective_on" DATE NOT NULL,
  "detail" VARCHAR(500) NOT NULL,
  "recorded_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "employment_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "employment_events_employee_id_created_at_idx"
  ON "employment_events" ("employee_id", "created_at");
ALTER TABLE "employment_events" ADD CONSTRAINT "employment_events_employee_id_fkey"
  FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "attendance_entries"
  ADD COLUMN "approved_by_id" UUID,
  ADD COLUMN "approved_at" TIMESTAMPTZ(3);

ALTER TABLE "staff_credentials"
  ADD COLUMN "verified_by_id" UUID,
  ADD COLUMN "verified_at" TIMESTAMPTZ(3),
  ADD COLUMN "reminded_stage" VARCHAR(10);

CREATE TABLE "training_requirements" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "kind" "credential_kind" NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "job_title" VARCHAR(120),
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "retired_at" TIMESTAMPTZ(3),
  CONSTRAINT "training_requirements_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "training_requirements_organization_id_idx"
  ON "training_requirements" ("organization_id");
ALTER TABLE "training_requirements" ADD CONSTRAINT "training_requirements_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "leave_requests" ADD COLUMN "document_id" UUID;
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_document_id_fkey"
  FOREIGN KEY ("document_id") REFERENCES "employee_documents" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
