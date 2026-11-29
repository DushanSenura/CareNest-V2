-- CreateEnum
CREATE TYPE "ai_draft_kind" AS ENUM ('CARE_SUMMARY', 'INCIDENT_SUMMARY', 'REPORT_SUMMARY');

-- CreateEnum
CREATE TYPE "ai_draft_status" AS ENUM ('DRAFT', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "consultation_status" AS ENUM ('SCHEDULED', 'WAITING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "device_status" AS ENUM ('ACTIVE', 'DISABLED');

-- CreateEnum
CREATE TYPE "measurement_type" AS ENUM ('HEART_RATE', 'OXYGEN_SATURATION', 'STEPS', 'ACTIVITY_MINUTES', 'SLEEP_MINUTES');

-- CreateEnum
CREATE TYPE "reading_quality" AS ENUM ('PLAUSIBLE', 'OUT_OF_RANGE', 'DELAYED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "consent_type" ADD VALUE 'HEALTH_DEVICES';
ALTER TYPE "consent_type" ADD VALUE 'TELEMEDICINE';

-- AlterTable
ALTER TABLE "notification_preferences" ADD COLUMN     "push" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "endpoint" VARCHAR(1000) NOT NULL,
    "p256dh" VARCHAR(200) NOT NULL,
    "auth" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_drafts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID,
    "resident_id" UUID,
    "kind" "ai_draft_kind" NOT NULL,
    "status" "ai_draft_status" NOT NULL DEFAULT 'DRAFT',
    "title" VARCHAR(200) NOT NULL,
    "sources" JSONB NOT NULL,
    "output" VARCHAR(8000) NOT NULL,
    "reviewed_text" VARCHAR(8000),
    "provider" VARCHAR(60) NOT NULL,
    "model" VARCHAR(120) NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "review_note" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "ai_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consultations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "clinician_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "status" "consultation_status" NOT NULL DEFAULT 'SCHEDULED',
    "invited_user_id" UUID,
    "consent_by" VARCHAR(160),
    "consent_at" TIMESTAMPTZ(3),
    "notes" VARCHAR(8000),
    "follow_up_on" DATE,
    "cancel_reason" VARCHAR(500),
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "consultations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "health_devices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "resident_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "model" VARCHAR(120) NOT NULL,
    "serial_number" VARCHAR(80) NOT NULL,
    "status" "device_status" NOT NULL DEFAULT 'ACTIVE',
    "key_hash" CHAR(64) NOT NULL,
    "battery_percent" INTEGER,
    "last_seen_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "health_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_readings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "device_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "type" "measurement_type" NOT NULL,
    "value" DECIMAL(10,2) NOT NULL,
    "quality" "reading_quality" NOT NULL,
    "measured_at" TIMESTAMPTZ(3) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "device_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "device_id" UUID NOT NULL,
    "action" VARCHAR(60) NOT NULL,
    "resident_id" UUID,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "device_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");

-- CreateIndex
CREATE INDEX "ai_drafts_organization_id_created_at_idx" ON "ai_drafts"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_drafts_requested_by_id_created_at_idx" ON "ai_drafts"("requested_by_id", "created_at");

-- CreateIndex
CREATE INDEX "consultations_organization_id_starts_at_idx" ON "consultations"("organization_id", "starts_at");

-- CreateIndex
CREATE INDEX "consultations_clinician_id_starts_at_idx" ON "consultations"("clinician_id", "starts_at");

-- CreateIndex
CREATE INDEX "consultations_resident_id_starts_at_idx" ON "consultations"("resident_id", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "health_devices_key_hash_key" ON "health_devices"("key_hash");

-- CreateIndex
CREATE INDEX "health_devices_facility_id_idx" ON "health_devices"("facility_id");

-- CreateIndex
CREATE UNIQUE INDEX "health_devices_organization_id_serial_number_key" ON "health_devices"("organization_id", "serial_number");

-- CreateIndex
CREATE INDEX "device_readings_resident_id_measured_at_idx" ON "device_readings"("resident_id", "measured_at");

-- CreateIndex
CREATE UNIQUE INDEX "device_readings_device_id_type_measured_at_key" ON "device_readings"("device_id", "type", "measured_at");

-- CreateIndex
CREATE INDEX "device_events_device_id_created_at_idx" ON "device_events"("device_id", "created_at");

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_devices" ADD CONSTRAINT "health_devices_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_readings" ADD CONSTRAINT "device_readings_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "health_devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_events" ADD CONSTRAINT "device_events_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "health_devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express.

ALTER TABLE "consultations" ADD CONSTRAINT "consultations_times_check" CHECK ("ends_at" > "starts_at");
-- Nobody is seen without recorded consent.
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_consent_check"
  CHECK ("status" NOT IN ('WAITING', 'IN_PROGRESS', 'COMPLETED') OR "consent_at" IS NOT NULL);
-- A clinician cannot hold two consultations at once.
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_clinician_overlap"
  EXCLUDE USING gist ("clinician_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&)
  WHERE ("status" IN ('SCHEDULED', 'WAITING', 'IN_PROGRESS'));

CREATE FUNCTION "protect_consultation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" IN ('COMPLETED', 'CANCELLED', 'NO_SHOW') THEN
    RAISE EXCEPTION 'A closed consultation cannot be changed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "consultations_closed" BEFORE UPDATE ON "consultations"
  FOR EACH ROW EXECUTE FUNCTION "protect_consultation"();
CREATE TRIGGER "consultations_keep" BEFORE DELETE ON "consultations"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();

CREATE FUNCTION "protect_ai_draft"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- What the model wrote and what it was given never change; a decision is made once.
  IF OLD."status" <> 'DRAFT' OR ROW(NEW."output", NEW."sources", NEW."model", NEW."provider")
     IS DISTINCT FROM ROW(OLD."output", OLD."sources", OLD."model", OLD."provider") THEN
    RAISE EXCEPTION 'An AI draft cannot be rewritten';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ai_drafts_fixed" BEFORE UPDATE ON "ai_drafts"
  FOR EACH ROW EXECUTE FUNCTION "protect_ai_draft"();
CREATE TRIGGER "ai_drafts_keep" BEFORE DELETE ON "ai_drafts"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();

ALTER TABLE "health_devices" ADD CONSTRAINT "health_devices_battery_check"
  CHECK ("battery_percent" IS NULL OR "battery_percent" BETWEEN 0 AND 100);
CREATE TRIGGER "health_devices_keep" BEFORE DELETE ON "health_devices"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "device_readings_append_only" BEFORE UPDATE OR DELETE ON "device_readings"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "device_events_append_only" BEFORE UPDATE OR DELETE ON "device_events"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
