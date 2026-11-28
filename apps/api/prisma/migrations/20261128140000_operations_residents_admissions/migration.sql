-- CreateEnum
CREATE TYPE "service_category" AS ENUM ('ACCOMMODATION', 'PERSONAL_CARE', 'CLINICAL', 'REHABILITATION', 'MEALS', 'ACTIVITIES', 'TRANSPORT', 'OTHER');

-- CreateEnum
CREATE TYPE "resident_status" AS ENUM ('PENDING_ADMISSION', 'ACTIVE', 'TEMPORARILY_ABSENT', 'HOSPITALIZED', 'TRANSFERRED', 'DISCHARGED', 'DECEASED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "gender" AS ENUM ('FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED');

-- CreateEnum
CREATE TYPE "consent_type" AS ENUM ('CARE', 'MEDICAL_TREATMENT', 'INFORMATION_SHARING', 'PHOTOGRAPHY', 'DATA_PROCESSING');

-- CreateEnum
CREATE TYPE "consent_decision" AS ENUM ('GRANTED', 'REFUSED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "care_role" AS ENUM ('PRIMARY_CAREGIVER', 'CAREGIVER', 'NURSE', 'DOCTOR', 'CARE_MANAGER', 'THERAPIST');

-- CreateEnum
CREATE TYPE "enquiry_status" AS ENUM ('OPEN', 'FOLLOW_UP', 'CONVERTED', 'CLOSED');

-- CreateEnum
CREATE TYPE "application_status" AS ENUM ('DRAFT', 'SUBMITTED', 'ASSESSED', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'ADMITTED');

-- CreateEnum
CREATE TYPE "care_level" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'SPECIALIST');

-- CreateEnum
CREATE TYPE "recommendation" AS ENUM ('ACCEPT', 'ACCEPT_WITH_CONDITIONS', 'DECLINE');

-- CreateEnum
CREATE TYPE "document_category" AS ENUM ('ADMISSION', 'IDENTIFICATION', 'CONSENT', 'MEDICAL_REPORT', 'PHOTOGRAPH', 'FINANCIAL', 'OTHER');

-- CreateTable
CREATE TABLE "departments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(400),
    "head_user_id" UUID,
    "status" "operational_status" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facility_services" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "category" "service_category" NOT NULL,
    "description" VARCHAR(400),
    "status" "operational_status" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "facility_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facility_settings" (
    "facility_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "admissions_open" BOOLEAN NOT NULL DEFAULT true,
    "visiting_from" VARCHAR(5),
    "visiting_to" VARCHAR(5),
    "emergency_phone" VARCHAR(32),
    "operating_notes" VARCHAR(2000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "facility_settings_pkey" PRIMARY KEY ("facility_id")
);

-- CreateTable
CREATE TABLE "residents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "reference" VARCHAR(24) NOT NULL,
    "first_name" VARCHAR(80) NOT NULL,
    "last_name" VARCHAR(80) NOT NULL,
    "preferred_name" VARCHAR(80),
    "date_of_birth" DATE NOT NULL,
    "gender" "gender" NOT NULL DEFAULT 'UNDISCLOSED',
    "national_id" VARCHAR(64),
    "preferred_language" VARCHAR(40),
    "phone" VARCHAR(32),
    "care_requirements" VARCHAR(2000),
    "mobility_needs" VARCHAR(1000),
    "dietary_requirements" VARCHAR(1000),
    "status" "resident_status" NOT NULL DEFAULT 'PENDING_ADMISSION',
    "admitted_on" DATE,
    "ended_on" DATE,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "residents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resident_contacts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "relationship" VARCHAR(60) NOT NULL,
    "phone" VARCHAR(32),
    "email" VARCHAR(254),
    "is_emergency" BOOLEAN NOT NULL DEFAULT false,
    "is_guardian" BOOLEAN NOT NULL DEFAULT false,
    "legal_authority" VARCHAR(240),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "removed_at" TIMESTAMPTZ(3),

    CONSTRAINT "resident_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resident_consents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "type" "consent_type" NOT NULL,
    "decision" "consent_decision" NOT NULL,
    "given_by" VARCHAR(160) NOT NULL,
    "relationship" VARCHAR(60),
    "effective_on" DATE NOT NULL,
    "notes" VARCHAR(1000),
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resident_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resident_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "care_role" "care_role" NOT NULL,
    "assigned_by_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(3),

    CONSTRAINT "resident_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resident_status_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "from_status" "resident_status",
    "to_status" "resident_status" NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "effective_on" DATE NOT NULL,
    "changed_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resident_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resident_transfers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "from_facility_id" UUID NOT NULL,
    "from_branch_id" UUID,
    "to_facility_id" UUID NOT NULL,
    "to_branch_id" UUID,
    "reason" VARCHAR(1000) NOT NULL,
    "effective_on" DATE NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resident_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discharge_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "discharged_on" DATE NOT NULL,
    "destination" VARCHAR(240) NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "summary" VARCHAR(4000),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discharge_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admission_enquiries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "reference" VARCHAR(24) NOT NULL,
    "prospective_name" VARCHAR(160) NOT NULL,
    "contact_name" VARCHAR(160) NOT NULL,
    "contact_phone" VARCHAR(32),
    "contact_email" VARCHAR(254),
    "relationship" VARCHAR(60),
    "notes" VARCHAR(2000),
    "status" "enquiry_status" NOT NULL DEFAULT 'OPEN',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admission_enquiries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admission_applications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "reference" VARCHAR(24) NOT NULL,
    "enquiry_id" UUID,
    "status" "application_status" NOT NULL DEFAULT 'DRAFT',
    "first_name" VARCHAR(80) NOT NULL,
    "last_name" VARCHAR(80) NOT NULL,
    "preferred_name" VARCHAR(80),
    "date_of_birth" DATE,
    "gender" "gender" NOT NULL DEFAULT 'UNDISCLOSED',
    "national_id" VARCHAR(64),
    "preferred_language" VARCHAR(40),
    "care_requirements" VARCHAR(2000),
    "mobility_needs" VARCHAR(1000),
    "dietary_requirements" VARCHAR(1000),
    "contact_name" VARCHAR(160),
    "contact_relationship" VARCHAR(60),
    "contact_phone" VARCHAR(32),
    "contact_email" VARCHAR(254),
    "requested_start_on" DATE,
    "financial_arrangement" VARCHAR(1000),
    "resident_id" UUID,
    "decision_reason" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admission_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admission_assessments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "application_id" UUID NOT NULL,
    "care_level" "care_level" NOT NULL,
    "recommendation" "recommendation" NOT NULL,
    "notes" VARCHAR(4000) NOT NULL,
    "assessed_on" DATE NOT NULL,
    "assessed_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admission_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admission_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "application_id" UUID NOT NULL,
    "status" "application_status" NOT NULL,
    "note" VARCHAR(1000),
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admission_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resident_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "resident_id" UUID,
    "application_id" UUID,
    "category" "document_category" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "file_name" VARCHAR(160) NOT NULL,
    "mime_type" VARCHAR(80) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "storage_key" VARCHAR(200) NOT NULL,
    "replaces_id" UUID,
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),
    "archived_reason" VARCHAR(400),

    CONSTRAINT "resident_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reference_counters" (
    "organization_id" UUID NOT NULL,
    "kind" VARCHAR(8) NOT NULL,
    "year" INTEGER NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "reference_counters_pkey" PRIMARY KEY ("organization_id","kind","year")
);

-- CreateIndex
CREATE INDEX "departments_organization_id_facility_id_idx" ON "departments"("organization_id", "facility_id");

-- CreateIndex
CREATE UNIQUE INDEX "departments_facility_id_code_key" ON "departments"("facility_id", "code");

-- CreateIndex
CREATE INDEX "facility_services_organization_id_facility_id_idx" ON "facility_services"("organization_id", "facility_id");

-- CreateIndex
CREATE UNIQUE INDEX "facility_services_facility_id_name_key" ON "facility_services"("facility_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "facility_settings_organization_id_facility_id_key" ON "facility_settings"("organization_id", "facility_id");

-- CreateIndex
CREATE INDEX "residents_organization_id_facility_id_branch_id_idx" ON "residents"("organization_id", "facility_id", "branch_id");

-- CreateIndex
CREATE INDEX "residents_status_idx" ON "residents"("status");

-- CreateIndex
CREATE INDEX "residents_last_name_first_name_idx" ON "residents"("last_name", "first_name");

-- CreateIndex
CREATE UNIQUE INDEX "residents_organization_id_reference_key" ON "residents"("organization_id", "reference");

-- CreateIndex
CREATE INDEX "resident_contacts_resident_id_idx" ON "resident_contacts"("resident_id");

-- CreateIndex
CREATE INDEX "resident_consents_resident_id_type_created_at_idx" ON "resident_consents"("resident_id", "type", "created_at");

-- CreateIndex
CREATE INDEX "resident_assignments_resident_id_ended_at_idx" ON "resident_assignments"("resident_id", "ended_at");

-- CreateIndex
CREATE INDEX "resident_assignments_user_id_ended_at_idx" ON "resident_assignments"("user_id", "ended_at");

-- CreateIndex
CREATE INDEX "resident_status_history_resident_id_created_at_idx" ON "resident_status_history"("resident_id", "created_at");

-- CreateIndex
CREATE INDEX "resident_transfers_resident_id_created_at_idx" ON "resident_transfers"("resident_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "discharge_records_resident_id_key" ON "discharge_records"("resident_id");

-- CreateIndex
CREATE INDEX "admission_enquiries_organization_id_facility_id_status_idx" ON "admission_enquiries"("organization_id", "facility_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "admission_enquiries_organization_id_reference_key" ON "admission_enquiries"("organization_id", "reference");

-- CreateIndex
CREATE INDEX "admission_applications_organization_id_facility_id_status_idx" ON "admission_applications"("organization_id", "facility_id", "status");

-- CreateIndex
CREATE INDEX "admission_applications_resident_id_idx" ON "admission_applications"("resident_id");

-- CreateIndex
CREATE UNIQUE INDEX "admission_applications_organization_id_reference_key" ON "admission_applications"("organization_id", "reference");

-- CreateIndex
CREATE INDEX "admission_assessments_application_id_idx" ON "admission_assessments"("application_id");

-- CreateIndex
CREATE INDEX "admission_events_application_id_created_at_idx" ON "admission_events"("application_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "resident_documents_storage_key_key" ON "resident_documents"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "resident_documents_replaces_id_key" ON "resident_documents"("replaces_id");

-- CreateIndex
CREATE INDEX "resident_documents_resident_id_created_at_idx" ON "resident_documents"("resident_id", "created_at");

-- CreateIndex
CREATE INDEX "resident_documents_application_id_idx" ON "resident_documents"("application_id");

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "departments_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "departments_facility_id_branch_id_fkey" FOREIGN KEY ("facility_id", "branch_id") REFERENCES "branches"("facility_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "departments_head_user_id_fkey" FOREIGN KEY ("head_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facility_services" ADD CONSTRAINT "facility_services_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facility_settings" ADD CONSTRAINT "facility_settings_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "residents" ADD CONSTRAINT "residents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "residents" ADD CONSTRAINT "residents_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "residents" ADD CONSTRAINT "residents_facility_id_branch_id_fkey" FOREIGN KEY ("facility_id", "branch_id") REFERENCES "branches"("facility_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resident_contacts" ADD CONSTRAINT "resident_contacts_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resident_consents" ADD CONSTRAINT "resident_consents_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resident_assignments" ADD CONSTRAINT "resident_assignments_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resident_assignments" ADD CONSTRAINT "resident_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resident_status_history" ADD CONSTRAINT "resident_status_history_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resident_transfers" ADD CONSTRAINT "resident_transfers_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discharge_records" ADD CONSTRAINT "discharge_records_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_enquiries" ADD CONSTRAINT "admission_enquiries_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_enquiries" ADD CONSTRAINT "admission_enquiries_facility_id_branch_id_fkey" FOREIGN KEY ("facility_id", "branch_id") REFERENCES "branches"("facility_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_applications" ADD CONSTRAINT "admission_applications_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_applications" ADD CONSTRAINT "admission_applications_facility_id_branch_id_fkey" FOREIGN KEY ("facility_id", "branch_id") REFERENCES "branches"("facility_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_applications" ADD CONSTRAINT "admission_applications_enquiry_id_fkey" FOREIGN KEY ("enquiry_id") REFERENCES "admission_enquiries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_applications" ADD CONSTRAINT "admission_applications_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_assessments" ADD CONSTRAINT "admission_assessments_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "admission_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_events" ADD CONSTRAINT "admission_events_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "admission_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resident_documents" ADD CONSTRAINT "resident_documents_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resident_documents" ADD CONSTRAINT "resident_documents_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "admission_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resident_documents" ADD CONSTRAINT "resident_documents_replaces_id_fkey" FOREIGN KEY ("replaces_id") REFERENCES "resident_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express.

-- One open care assignment per person and resident.
CREATE UNIQUE INDEX "resident_assignments_open_key"
  ON "resident_assignments" ("resident_id", "user_id") WHERE "ended_at" IS NULL;

-- A document always belongs to a resident, an application, or both.
ALTER TABLE "resident_documents" ADD CONSTRAINT "resident_documents_owner_check"
  CHECK ("resident_id" IS NOT NULL OR "application_id" IS NOT NULL);

ALTER TABLE "resident_documents" ADD CONSTRAINT "resident_documents_size_check"
  CHECK ("size_bytes" > 0);

-- Consent and status history are records of what happened: they cannot be rewritten.
CREATE FUNCTION "reject_history_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$;

CREATE TRIGGER "resident_consents_append_only"
  BEFORE UPDATE OR DELETE ON "resident_consents"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();

CREATE TRIGGER "resident_status_history_append_only"
  BEFORE UPDATE OR DELETE ON "resident_status_history"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
