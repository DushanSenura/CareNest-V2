-- CreateEnum
CREATE TYPE "clinical_kind" AS ENUM ('MEDICAL_HISTORY', 'DIAGNOSIS', 'TREATMENT_PLAN', 'CLINICAL_NOTE', 'NURSING_NOTE', 'CONSULTATION', 'REFERRAL', 'DAILY_HEALTH', 'REHAB_ASSESSMENT', 'REHAB_REFERRAL');

-- CreateEnum
CREATE TYPE "allergy_category" AS ENUM ('MEDICATION', 'FOOD', 'ENVIRONMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "allergy_severity" AS ENUM ('MILD', 'MODERATE', 'SEVERE', 'LIFE_THREATENING');

-- CreateEnum
CREATE TYPE "allergy_status" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "allergy_event_kind" AS ENUM ('ADDED', 'UPDATED', 'INACTIVATED', 'REACTIVATED', 'NO_KNOWN_ALLERGIES');

-- CreateEnum
CREATE TYPE "vital_measure" AS ENUM ('SYSTOLIC', 'DIASTOLIC', 'HEART_RATE', 'TEMPERATURE', 'RESPIRATORY_RATE', 'OXYGEN_SATURATION', 'BLOOD_GLUCOSE', 'WEIGHT', 'PAIN');

-- CreateEnum
CREATE TYPE "threshold_severity" AS ENUM ('ALERT', 'URGENT');

-- CreateEnum
CREATE TYPE "threshold_status" AS ENUM ('PROPOSED', 'APPROVED', 'RETIRED');

-- CreateEnum
CREATE TYPE "urgency" AS ENUM ('ROUTINE', 'URGENT', 'EMERGENCY');

-- CreateEnum
CREATE TYPE "escalation_source" AS ENUM ('VITALS', 'OBSERVATION', 'MEDICATION', 'OTHER');

-- CreateEnum
CREATE TYPE "escalation_status" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "lab_status" AS ENUM ('REQUESTED', 'SAMPLE_COLLECTED', 'RESULTED', 'REVIEWED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "rehab_plan_status" AS ENUM ('DRAFT', 'ACTIVE', 'COMPLETED', 'DISCONTINUED');

-- CreateEnum
CREATE TYPE "therapy_session_status" AS ENUM ('SCHEDULED', 'ATTENDED', 'DECLINED', 'MISSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "incident_category" AS ENUM ('FALL', 'INJURY', 'MEDICATION', 'DETERIORATION', 'SAFETY', 'BEHAVIOURAL', 'OPERATIONAL');

-- CreateEnum
CREATE TYPE "incident_severity" AS ENUM ('LOW', 'MODERATE', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "incident_status" AS ENUM ('REPORTED', 'UNDER_REVIEW', 'RESOLVED');

-- CreateEnum
CREATE TYPE "incident_event_kind" AS ENUM ('REPORTED', 'NOTE', 'REVIEW_STARTED', 'SEVERITY_CHANGED', 'ACTION_ADDED', 'ACTION_COMPLETED', 'DOCUMENT_ADDED', 'RESOLVED', 'REOPENED');

-- CreateEnum
CREATE TYPE "emergency_category" AS ENUM ('MEDICAL', 'FALL', 'FIRE', 'MISSING_PERSON', 'SECURITY', 'OTHER');

-- CreateEnum
CREATE TYPE "emergency_status" AS ENUM ('ACTIVE', 'ACKNOWLEDGED', 'RESPONDING', 'RESOLVED', 'FALSE_ALARM');

-- CreateEnum
CREATE TYPE "emergency_event_kind" AS ENUM ('RAISED', 'ACKNOWLEDGED', 'RESPONDER_ASSIGNED', 'ESCALATED', 'RESPONDING', 'NOTE', 'RESOLVED', 'FALSE_ALARM', 'REVIEWED');

-- CreateTable
CREATE TABLE "clinical_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "kind" "clinical_kind" NOT NULL,
    "author_id" UUID NOT NULL,
    "current_version" INTEGER NOT NULL DEFAULT 1,
    "signed_at" TIMESTAMPTZ(3),
    "review_requested" BOOLEAN NOT NULL DEFAULT false,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "review_note" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinical_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_record_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "record_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "occurred_on" DATE NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "body" VARCHAR(8000),
    "data" JSONB NOT NULL,
    "amendment_reason" VARCHAR(1000),
    "author_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "signed_at" TIMESTAMPTZ(3),

    CONSTRAINT "clinical_record_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "allergies" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "substance" VARCHAR(160) NOT NULL,
    "category" "allergy_category" NOT NULL,
    "severity" "allergy_severity" NOT NULL,
    "reaction" VARCHAR(1000),
    "status" "allergy_status" NOT NULL DEFAULT 'ACTIVE',
    "recorded_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "allergies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "allergy_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "allergy_id" UUID,
    "kind" "allergy_event_kind" NOT NULL,
    "detail" JSONB,
    "note" VARCHAR(1000),
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "allergy_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vital_sets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "taken_at" TIMESTAMPTZ(3) NOT NULL,
    "systolic" INTEGER,
    "diastolic" INTEGER,
    "heart_rate" INTEGER,
    "temperature" DECIMAL(6,1),
    "respiratory_rate" INTEGER,
    "oxygen_saturation" INTEGER,
    "blood_glucose" DECIMAL(6,1),
    "weight" DECIMAL(6,1),
    "pain" INTEGER,
    "note" VARCHAR(1000),
    "flags" JSONB NOT NULL,
    "flagged" BOOLEAN NOT NULL DEFAULT false,
    "corrects_id" UUID,
    "correction_reason" VARCHAR(1000),
    "recorded_by_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vital_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vital_thresholds" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "resident_id" UUID,
    "measure" "vital_measure" NOT NULL,
    "severity" "threshold_severity" NOT NULL,
    "low" DECIMAL(6,1),
    "high" DECIMAL(6,1),
    "basis" VARCHAR(1000) NOT NULL,
    "status" "threshold_status" NOT NULL DEFAULT 'PROPOSED',
    "proposed_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "retired_by_id" UUID,
    "retired_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vital_thresholds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_escalations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "urgency" "urgency" NOT NULL,
    "source" "escalation_source" NOT NULL,
    "summary" VARCHAR(2000) NOT NULL,
    "status" "escalation_status" NOT NULL DEFAULT 'OPEN',
    "raised_by_id" UUID NOT NULL,
    "raised_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_by_id" UUID,
    "acknowledged_at" TIMESTAMPTZ(3),
    "response" VARCHAR(2000),
    "resolved_by_id" UUID,
    "resolved_at" TIMESTAMPTZ(3),
    "resolution" VARCHAR(2000),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "clinical_escalations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "tests" VARCHAR(500) NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "priority" "urgency" NOT NULL DEFAULT 'ROUTINE',
    "status" "lab_status" NOT NULL DEFAULT 'REQUESTED',
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "collected_by_id" UUID,
    "collected_at" TIMESTAMPTZ(3),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "review_note" VARCHAR(2000),
    "cancel_reason" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "lab_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_results" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "request_id" UUID NOT NULL,
    "summary" VARCHAR(4000) NOT NULL,
    "abnormal" BOOLEAN NOT NULL DEFAULT false,
    "document_id" UUID,
    "recorded_by_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lab_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rehab_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "status" "rehab_plan_status" NOT NULL DEFAULT 'DRAFT',
    "starts_on" DATE NOT NULL,
    "review_on" DATE NOT NULL,
    "precautions" VARCHAR(2000),
    "created_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    "closing_note" VARCHAR(2000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rehab_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rehab_goals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "plan_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "target" VARCHAR(300),

    CONSTRAINT "rehab_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rehab_exercises" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "plan_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "instructions" VARCHAR(2000) NOT NULL,
    "frequency" VARCHAR(160) NOT NULL,

    CONSTRAINT "rehab_exercises_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rehab_progress" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "goal_id" UUID NOT NULL,
    "rating" "progress_rating" NOT NULL,
    "note" VARCHAR(2000) NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rehab_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "therapy_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "plan_id" UUID,
    "session_date" DATE NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "therapist_id" UUID NOT NULL,
    "purpose" VARCHAR(300) NOT NULL,
    "status" "therapy_session_status" NOT NULL DEFAULT 'SCHEDULED',
    "notes" VARCHAR(4000),
    "pain_before" INTEGER,
    "pain_after" INTEGER,
    "recorded_by_id" UUID,
    "recorded_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "therapy_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistive_equipment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "item" VARCHAR(160) NOT NULL,
    "identifier" VARCHAR(80),
    "instructions" VARCHAR(1000),
    "assigned_on" DATE NOT NULL,
    "assigned_by_id" UUID NOT NULL,
    "returned_on" DATE,
    "return_note" VARCHAR(1000),
    "returned_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assistive_equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incidents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "resident_id" UUID,
    "reference" VARCHAR(24) NOT NULL,
    "category" "incident_category" NOT NULL,
    "severity" "incident_severity" NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "location" VARCHAR(160) NOT NULL,
    "description" VARCHAR(4000) NOT NULL,
    "immediate_action" VARCHAR(2000),
    "status" "incident_status" NOT NULL DEFAULT 'REPORTED',
    "reported_by_id" UUID NOT NULL,
    "reported_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewer_id" UUID,
    "resolution" VARCHAR(4000),
    "resolved_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "incident_id" UUID NOT NULL,
    "kind" "incident_event_kind" NOT NULL,
    "note" VARCHAR(2000),
    "document_id" UUID,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incident_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_actions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "incident_id" UUID NOT NULL,
    "description" VARCHAR(1000) NOT NULL,
    "assignee_id" UUID,
    "due_on" DATE,
    "completed_at" TIMESTAMPTZ(3),
    "completed_by_id" UUID,
    "outcome" VARCHAR(1000),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incident_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_alerts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "resident_id" UUID,
    "incident_id" UUID,
    "category" "emergency_category" NOT NULL,
    "location" VARCHAR(160) NOT NULL,
    "details" VARCHAR(2000),
    "status" "emergency_status" NOT NULL DEFAULT 'ACTIVE',
    "level" INTEGER NOT NULL DEFAULT 1,
    "raised_by_id" UUID NOT NULL,
    "raised_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),
    "outcome" VARCHAR(2000),
    "review" VARCHAR(4000),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "emergency_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_responders" (
    "alert_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "assigned_by_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_at" TIMESTAMPTZ(3),

    CONSTRAINT "emergency_responders_pkey" PRIMARY KEY ("alert_id","user_id")
);

-- CreateTable
CREATE TABLE "emergency_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "alert_id" UUID NOT NULL,
    "kind" "emergency_event_kind" NOT NULL,
    "note" VARCHAR(2000),
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emergency_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_instructions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "category" "emergency_category" NOT NULL,
    "instructions" VARCHAR(4000) NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "emergency_instructions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "clinical_records_resident_id_kind_created_at_idx" ON "clinical_records"("resident_id", "kind", "created_at");

-- CreateIndex
CREATE INDEX "clinical_records_review_requested_reviewed_at_idx" ON "clinical_records"("review_requested", "reviewed_at");

-- CreateIndex
CREATE UNIQUE INDEX "clinical_record_versions_record_id_number_key" ON "clinical_record_versions"("record_id", "number");

-- CreateIndex
CREATE INDEX "allergies_resident_id_status_idx" ON "allergies"("resident_id", "status");

-- CreateIndex
CREATE INDEX "allergy_events_resident_id_created_at_idx" ON "allergy_events"("resident_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "vital_sets_corrects_id_key" ON "vital_sets"("corrects_id");

-- CreateIndex
CREATE INDEX "vital_sets_resident_id_taken_at_idx" ON "vital_sets"("resident_id", "taken_at");

-- CreateIndex
CREATE INDEX "vital_sets_flagged_taken_at_idx" ON "vital_sets"("flagged", "taken_at");

-- CreateIndex
CREATE INDEX "vital_thresholds_organization_id_status_idx" ON "vital_thresholds"("organization_id", "status");

-- CreateIndex
CREATE INDEX "clinical_escalations_status_raised_at_idx" ON "clinical_escalations"("status", "raised_at");

-- CreateIndex
CREATE INDEX "clinical_escalations_resident_id_raised_at_idx" ON "clinical_escalations"("resident_id", "raised_at");

-- CreateIndex
CREATE INDEX "lab_requests_status_requested_at_idx" ON "lab_requests"("status", "requested_at");

-- CreateIndex
CREATE INDEX "lab_requests_resident_id_requested_at_idx" ON "lab_requests"("resident_id", "requested_at");

-- CreateIndex
CREATE INDEX "lab_results_request_id_recorded_at_idx" ON "lab_results"("request_id", "recorded_at");

-- CreateIndex
CREATE INDEX "rehab_plans_resident_id_status_idx" ON "rehab_plans"("resident_id", "status");

-- CreateIndex
CREATE INDEX "rehab_goals_plan_id_idx" ON "rehab_goals"("plan_id");

-- CreateIndex
CREATE INDEX "rehab_exercises_plan_id_idx" ON "rehab_exercises"("plan_id");

-- CreateIndex
CREATE INDEX "rehab_progress_goal_id_created_at_idx" ON "rehab_progress"("goal_id", "created_at");

-- CreateIndex
CREATE INDEX "therapy_sessions_session_date_status_idx" ON "therapy_sessions"("session_date", "status");

-- CreateIndex
CREATE INDEX "therapy_sessions_resident_id_session_date_idx" ON "therapy_sessions"("resident_id", "session_date");

-- CreateIndex
CREATE INDEX "assistive_equipment_resident_id_returned_on_idx" ON "assistive_equipment"("resident_id", "returned_on");

-- CreateIndex
CREATE INDEX "incidents_organization_id_facility_id_status_idx" ON "incidents"("organization_id", "facility_id", "status");

-- CreateIndex
CREATE INDEX "incidents_resident_id_occurred_at_idx" ON "incidents"("resident_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "incidents_organization_id_reference_key" ON "incidents"("organization_id", "reference");

-- CreateIndex
CREATE INDEX "incident_events_incident_id_created_at_idx" ON "incident_events"("incident_id", "created_at");

-- CreateIndex
CREATE INDEX "incident_actions_incident_id_idx" ON "incident_actions"("incident_id");

-- CreateIndex
CREATE INDEX "emergency_alerts_organization_id_facility_id_status_idx" ON "emergency_alerts"("organization_id", "facility_id", "status");

-- CreateIndex
CREATE INDEX "emergency_responders_user_id_idx" ON "emergency_responders"("user_id");

-- CreateIndex
CREATE INDEX "emergency_events_alert_id_created_at_idx" ON "emergency_events"("alert_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_instructions_facility_id_category_key" ON "emergency_instructions"("facility_id", "category");

-- AddForeignKey
ALTER TABLE "clinical_records" ADD CONSTRAINT "clinical_records_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_record_versions" ADD CONSTRAINT "clinical_record_versions_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "clinical_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergies" ADD CONSTRAINT "allergies_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergy_events" ADD CONSTRAINT "allergy_events_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergy_events" ADD CONSTRAINT "allergy_events_allergy_id_fkey" FOREIGN KEY ("allergy_id") REFERENCES "allergies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vital_sets" ADD CONSTRAINT "vital_sets_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vital_sets" ADD CONSTRAINT "vital_sets_corrects_id_fkey" FOREIGN KEY ("corrects_id") REFERENCES "vital_sets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vital_thresholds" ADD CONSTRAINT "vital_thresholds_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vital_thresholds" ADD CONSTRAINT "vital_thresholds_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_escalations" ADD CONSTRAINT "clinical_escalations_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_requests" ADD CONSTRAINT "lab_requests_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "lab_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "resident_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rehab_plans" ADD CONSTRAINT "rehab_plans_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rehab_goals" ADD CONSTRAINT "rehab_goals_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "rehab_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rehab_exercises" ADD CONSTRAINT "rehab_exercises_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "rehab_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rehab_progress" ADD CONSTRAINT "rehab_progress_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "rehab_goals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "therapy_sessions" ADD CONSTRAINT "therapy_sessions_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "therapy_sessions" ADD CONSTRAINT "therapy_sessions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "rehab_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistive_equipment" ADD CONSTRAINT "assistive_equipment_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_facility_id_branch_id_fkey" FOREIGN KEY ("facility_id", "branch_id") REFERENCES "branches"("facility_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_events" ADD CONSTRAINT "incident_events_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_events" ADD CONSTRAINT "incident_events_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "resident_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_actions" ADD CONSTRAINT "incident_actions_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_alerts" ADD CONSTRAINT "emergency_alerts_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_alerts" ADD CONSTRAINT "emergency_alerts_facility_id_branch_id_fkey" FOREIGN KEY ("facility_id", "branch_id") REFERENCES "branches"("facility_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_alerts" ADD CONSTRAINT "emergency_alerts_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_alerts" ADD CONSTRAINT "emergency_alerts_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_responders" ADD CONSTRAINT "emergency_responders_alert_id_fkey" FOREIGN KEY ("alert_id") REFERENCES "emergency_alerts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_events" ADD CONSTRAINT "emergency_events_alert_id_fkey" FOREIGN KEY ("alert_id") REFERENCES "emergency_alerts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_instructions" ADD CONSTRAINT "emergency_instructions_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express.

-- One active entry per substance, and one approved threshold per measure, severity and target.
CREATE UNIQUE INDEX "allergies_active_substance_key"
  ON "allergies" ("resident_id", lower("substance")) WHERE "status" = 'ACTIVE';
CREATE UNIQUE INDEX "vital_thresholds_approved_key"
  ON "vital_thresholds" ("organization_id", COALESCE("resident_id", "organization_id"), "measure", "severity")
  WHERE "status" = 'APPROVED';

-- Ranges here reject typing mistakes. They are not clinical alert limits.
ALTER TABLE "vital_sets" ADD CONSTRAINT "vital_sets_plausible_check" CHECK (
  ("systolic" IS NULL OR "systolic" BETWEEN 40 AND 300) AND
  ("diastolic" IS NULL OR "diastolic" BETWEEN 20 AND 200) AND
  ("heart_rate" IS NULL OR "heart_rate" BETWEEN 20 AND 300) AND
  ("temperature" IS NULL OR "temperature" BETWEEN 25 AND 45) AND
  ("respiratory_rate" IS NULL OR "respiratory_rate" BETWEEN 4 AND 80) AND
  ("oxygen_saturation" IS NULL OR "oxygen_saturation" BETWEEN 40 AND 100) AND
  ("blood_glucose" IS NULL OR "blood_glucose" BETWEEN 0.5 AND 60) AND
  ("weight" IS NULL OR "weight" BETWEEN 1 AND 400) AND
  ("pain" IS NULL OR "pain" BETWEEN 0 AND 10)
);
ALTER TABLE "vital_thresholds" ADD CONSTRAINT "vital_thresholds_limits_check" CHECK (
  ("low" IS NOT NULL OR "high" IS NOT NULL) AND ("low" IS NULL OR "high" IS NULL OR "low" < "high")
);
ALTER TABLE "therapy_sessions" ADD CONSTRAINT "therapy_sessions_pain_check" CHECK (
  ("pain_before" IS NULL OR "pain_before" BETWEEN 0 AND 10) AND
  ("pain_after" IS NULL OR "pain_after" BETWEEN 0 AND 10)
);

-- History is only ever added to.
CREATE TRIGGER "allergy_events_append_only" BEFORE UPDATE OR DELETE ON "allergy_events"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "vital_sets_append_only" BEFORE UPDATE OR DELETE ON "vital_sets"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "lab_results_append_only" BEFORE UPDATE OR DELETE ON "lab_results"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "rehab_progress_append_only" BEFORE UPDATE OR DELETE ON "rehab_progress"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "incident_events_append_only" BEFORE UPDATE OR DELETE ON "incident_events"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "emergency_events_append_only" BEFORE UPDATE OR DELETE ON "emergency_events"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();

-- Signed clinical content cannot be altered or removed. Changes are new versions.
CREATE TRIGGER "clinical_record_versions_signed" BEFORE UPDATE OR DELETE ON "clinical_record_versions"
  FOR EACH ROW WHEN (OLD."signed_at" IS NOT NULL) EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "therapy_sessions_recorded" BEFORE UPDATE OR DELETE ON "therapy_sessions"
  FOR EACH ROW WHEN (OLD."status" <> 'SCHEDULED') EXECUTE FUNCTION "reject_history_change"();

-- Clinical, incident and emergency records are never deleted.
CREATE TRIGGER "clinical_records_keep" BEFORE DELETE ON "clinical_records"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "allergies_keep" BEFORE DELETE ON "allergies"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "clinical_escalations_keep" BEFORE DELETE ON "clinical_escalations"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "lab_requests_keep" BEFORE DELETE ON "lab_requests"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "vital_thresholds_keep" BEFORE DELETE ON "vital_thresholds"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "incidents_keep" BEFORE DELETE ON "incidents"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "emergency_alerts_keep" BEFORE DELETE ON "emergency_alerts"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();

-- The limits of a threshold and the facts first reported about an incident are fixed.
CREATE TRIGGER "vital_thresholds_fixed" BEFORE UPDATE ON "vital_thresholds"
  FOR EACH ROW WHEN (
    (OLD."organization_id", OLD."resident_id", OLD."measure", OLD."severity", OLD."low", OLD."high", OLD."basis")
    IS DISTINCT FROM
    (NEW."organization_id", NEW."resident_id", NEW."measure", NEW."severity", NEW."low", NEW."high", NEW."basis")
  ) EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "incidents_fixed" BEFORE UPDATE ON "incidents"
  FOR EACH ROW WHEN (
    (OLD."reference", OLD."resident_id", OLD."category", OLD."occurred_at", OLD."location", OLD."description", OLD."immediate_action", OLD."reported_by_id")
    IS DISTINCT FROM
    (NEW."reference", NEW."resident_id", NEW."category", NEW."occurred_at", NEW."location", NEW."description", NEW."immediate_action", NEW."reported_by_id")
  ) EXECUTE FUNCTION "reject_history_change"();
