-- CreateEnum
CREATE TYPE "medication_form" AS ENUM ('TABLET', 'CAPSULE', 'LIQUID', 'INJECTION', 'INHALER', 'CREAM', 'DROPS', 'PATCH', 'SUPPOSITORY', 'OTHER');

-- CreateEnum
CREATE TYPE "medication_route" AS ENUM ('ORAL', 'SUBLINGUAL', 'TOPICAL', 'INHALED', 'SUBCUTANEOUS', 'INTRAMUSCULAR', 'INTRAVENOUS', 'OPHTHALMIC', 'OTIC', 'NASAL', 'RECTAL', 'TRANSDERMAL', 'OTHER');

-- CreateEnum
CREATE TYPE "stock_movement_kind" AS ENUM ('RECEIVED', 'DISPENSED', 'RETURNED', 'TRANSFER_OUT', 'TRANSFER_IN', 'ADJUSTMENT', 'DISPOSED');

-- CreateEnum
CREATE TYPE "prescription_status" AS ENUM ('ACTIVE', 'ON_HOLD', 'DISCONTINUED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "prescription_event_kind" AS ENUM ('PRESCRIBED', 'ALLERGY_OVERRIDE', 'VERIFIED', 'QUERY_RAISED', 'QUERY_ANSWERED', 'REVIEWED', 'HELD', 'RESUMED', 'DISCONTINUED', 'AMENDED');

-- CreateEnum
CREATE TYPE "dispense_request_status" AS ENUM ('OPEN', 'FULFILLED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "administration_outcome" AS ENUM ('ADMINISTERED', 'REFUSED', 'MISSED', 'WITHHELD');

-- CreateTable
CREATE TABLE "medications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "strength" VARCHAR(60) NOT NULL,
    "form" "medication_form" NOT NULL,
    "unit" VARCHAR(30) NOT NULL,
    "ingredients" VARCHAR(120)[],
    "manufacturer" VARCHAR(160),
    "supplier" VARCHAR(160),
    "storage" VARCHAR(300),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "medications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medication_stock_levels" (
    "facility_id" UUID NOT NULL,
    "medication_id" UUID NOT NULL,
    "reorder_level" DECIMAL(12,2) NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "medication_stock_levels_pkey" PRIMARY KEY ("facility_id","medication_id")
);

-- CreateTable
CREATE TABLE "medication_batches" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "medication_id" UUID NOT NULL,
    "batch_number" VARCHAR(60) NOT NULL,
    "expires_on" DATE NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "supplier" VARCHAR(160),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "medication_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "batch_id" UUID NOT NULL,
    "kind" "stock_movement_kind" NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "balance_after" DECIMAL(12,2) NOT NULL,
    "reason" VARCHAR(1000),
    "dispensing_id" UUID,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "medication_id" UUID NOT NULL,
    "prescriber_id" UUID NOT NULL,
    "dose" DECIMAL(12,2) NOT NULL,
    "route" "medication_route" NOT NULL,
    "times" VARCHAR(5)[],
    "weekdays" INTEGER[],
    "as_needed" BOOLEAN NOT NULL DEFAULT false,
    "indication" VARCHAR(500),
    "max_per_day" INTEGER,
    "min_hours_between" INTEGER,
    "instructions" VARCHAR(2000),
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "review_on" DATE NOT NULL,
    "status" "prescription_status" NOT NULL DEFAULT 'ACTIVE',
    "status_reason" VARCHAR(1000),
    "allergy_override" VARCHAR(1000),
    "replaces_id" UUID,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMPTZ(3),
    "open_query" VARCHAR(2000),
    "queried_by_id" UUID,
    "ended_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "prescriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescription_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "prescription_id" UUID NOT NULL,
    "kind" "prescription_event_kind" NOT NULL,
    "note" VARCHAR(2000),
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prescription_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispense_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "prescription_id" UUID NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "note" VARCHAR(1000),
    "status" "dispense_request_status" NOT NULL DEFAULT 'OPEN',
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "close_reason" VARCHAR(1000),

    CONSTRAINT "dispense_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispensings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "prescription_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "request_id" UUID,
    "quantity" DECIMAL(12,2) NOT NULL,
    "note" VARCHAR(1000),
    "dispensed_by_id" UUID NOT NULL,
    "dispensed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dispensings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medication_returns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "dispensing_id" UUID NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "restocked" BOOLEAN NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "medication_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medication_administrations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "prescription_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "scheduled_date" DATE NOT NULL,
    "scheduled_time" VARCHAR(5),
    "outcome" "administration_outcome" NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "dose" DECIMAL(12,2),
    "reason" VARCHAR(1000),
    "escalation_id" UUID,
    "corrects_id" UUID,
    "correction_reason" VARCHAR(1000),
    "recorded_by_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "medication_administrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_records" (
    "user_id" UUID NOT NULL,
    "key" VARCHAR(80) NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "response" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("user_id","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "medications_organization_id_name_strength_form_key" ON "medications"("organization_id", "name", "strength", "form");

-- CreateIndex
CREATE INDEX "medication_batches_organization_id_facility_id_expires_on_idx" ON "medication_batches"("organization_id", "facility_id", "expires_on");

-- CreateIndex
CREATE UNIQUE INDEX "medication_batches_facility_id_medication_id_batch_number_key" ON "medication_batches"("facility_id", "medication_id", "batch_number");

-- CreateIndex
CREATE INDEX "stock_movements_batch_id_created_at_idx" ON "stock_movements"("batch_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_movements_created_at_idx" ON "stock_movements"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "prescriptions_replaces_id_key" ON "prescriptions"("replaces_id");

-- CreateIndex
CREATE INDEX "prescriptions_resident_id_status_idx" ON "prescriptions"("resident_id", "status");

-- CreateIndex
CREATE INDEX "prescriptions_status_review_on_idx" ON "prescriptions"("status", "review_on");

-- CreateIndex
CREATE INDEX "prescription_events_prescription_id_created_at_idx" ON "prescription_events"("prescription_id", "created_at");

-- CreateIndex
CREATE INDEX "dispense_requests_status_requested_at_idx" ON "dispense_requests"("status", "requested_at");

-- CreateIndex
CREATE INDEX "dispense_requests_prescription_id_idx" ON "dispense_requests"("prescription_id");

-- CreateIndex
CREATE INDEX "dispensings_prescription_id_idx" ON "dispensings"("prescription_id");

-- CreateIndex
CREATE INDEX "dispensings_dispensed_at_idx" ON "dispensings"("dispensed_at");

-- CreateIndex
CREATE INDEX "medication_returns_dispensing_id_idx" ON "medication_returns"("dispensing_id");

-- CreateIndex
CREATE UNIQUE INDEX "medication_administrations_corrects_id_key" ON "medication_administrations"("corrects_id");

-- CreateIndex
CREATE INDEX "medication_administrations_resident_id_scheduled_date_idx" ON "medication_administrations"("resident_id", "scheduled_date");

-- CreateIndex
CREATE INDEX "medication_administrations_prescription_id_scheduled_date_idx" ON "medication_administrations"("prescription_id", "scheduled_date");

-- AddForeignKey
ALTER TABLE "medications" ADD CONSTRAINT "medications_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_stock_levels" ADD CONSTRAINT "medication_stock_levels_medication_id_fkey" FOREIGN KEY ("medication_id") REFERENCES "medications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_batches" ADD CONSTRAINT "medication_batches_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_batches" ADD CONSTRAINT "medication_batches_medication_id_fkey" FOREIGN KEY ("medication_id") REFERENCES "medications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "medication_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_dispensing_id_fkey" FOREIGN KEY ("dispensing_id") REFERENCES "dispensings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_medication_id_fkey" FOREIGN KEY ("medication_id") REFERENCES "medications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_replaces_id_fkey" FOREIGN KEY ("replaces_id") REFERENCES "prescriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_events" ADD CONSTRAINT "prescription_events_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispense_requests" ADD CONSTRAINT "dispense_requests_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispensings" ADD CONSTRAINT "dispensings_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispensings" ADD CONSTRAINT "dispensings_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "medication_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispensings" ADD CONSTRAINT "dispensings_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "dispense_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_returns" ADD CONSTRAINT "medication_returns_dispensing_id_fkey" FOREIGN KEY ("dispensing_id") REFERENCES "dispensings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_administrations" ADD CONSTRAINT "medication_administrations_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_administrations" ADD CONSTRAINT "medication_administrations_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_administrations" ADD CONSTRAINT "medication_administrations_corrects_id_fkey" FOREIGN KEY ("corrects_id") REFERENCES "medication_administrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express.

ALTER TABLE "medication_batches" ADD CONSTRAINT "medication_batches_quantity_check"
  CHECK ("quantity" >= 0);
ALTER TABLE "medication_stock_levels" ADD CONSTRAINT "medication_stock_levels_check"
  CHECK ("reorder_level" >= 0);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_quantity_check"
  CHECK ("quantity" <> 0 AND "balance_after" >= 0);
ALTER TABLE "dispensings" ADD CONSTRAINT "dispensings_quantity_check" CHECK ("quantity" > 0);
ALTER TABLE "medication_returns" ADD CONSTRAINT "medication_returns_quantity_check"
  CHECK ("quantity" > 0);
ALTER TABLE "dispense_requests" ADD CONSTRAINT "dispense_requests_quantity_check"
  CHECK ("quantity" > 0);
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_dose_check" CHECK (
  "dose" > 0
  AND ("ends_on" IS NULL OR "ends_on" >= "starts_on")
  -- Scheduled medication has times; as-needed medication has an indication and a daily limit.
  AND (CASE WHEN "as_needed"
        THEN cardinality("times") = 0 AND "indication" IS NOT NULL AND "max_per_day" > 0
        ELSE cardinality("times") > 0 AND cardinality("weekdays") > 0 END)
);
ALTER TABLE "medication_administrations" ADD CONSTRAINT "medication_administrations_check" CHECK (
  ("outcome" = 'ADMINISTERED' AND "dose" > 0) OR ("outcome" <> 'ADMINISTERED' AND "reason" IS NOT NULL)
);

-- A scheduled dose is recorded once; later changes are corrections of that entry.
CREATE UNIQUE INDEX "medication_administrations_slot_key"
  ON "medication_administrations" ("prescription_id", "scheduled_date", "scheduled_time")
  WHERE "corrects_id" IS NULL AND "scheduled_time" IS NOT NULL;

-- History is only ever added to.
CREATE TRIGGER "stock_movements_append_only" BEFORE UPDATE OR DELETE ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "prescription_events_append_only" BEFORE UPDATE OR DELETE ON "prescription_events"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "dispensings_append_only" BEFORE UPDATE OR DELETE ON "dispensings"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "medication_returns_append_only" BEFORE UPDATE OR DELETE ON "medication_returns"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "medication_administrations_append_only"
  BEFORE UPDATE OR DELETE ON "medication_administrations"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "prescriptions_keep" BEFORE DELETE ON "prescriptions"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "medication_batches_keep" BEFORE DELETE ON "medication_batches"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();

-- What was prescribed cannot be edited. A change is a new prescription that replaces it.
CREATE TRIGGER "prescriptions_fixed" BEFORE UPDATE ON "prescriptions"
  FOR EACH ROW WHEN (
    (OLD."resident_id", OLD."medication_id", OLD."prescriber_id", OLD."dose", OLD."route", OLD."times",
     OLD."weekdays", OLD."as_needed", OLD."indication", OLD."max_per_day", OLD."min_hours_between",
     OLD."instructions", OLD."starts_on", OLD."allergy_override", OLD."replaces_id")
    IS DISTINCT FROM
    (NEW."resident_id", NEW."medication_id", NEW."prescriber_id", NEW."dose", NEW."route", NEW."times",
     NEW."weekdays", NEW."as_needed", NEW."indication", NEW."max_per_day", NEW."min_hours_between",
     NEW."instructions", NEW."starts_on", NEW."allergy_override", NEW."replaces_id")
  ) EXECUTE FUNCTION "reject_history_change"();

-- Stock identity never changes, and at commit every balance equals the sum of its movements.
CREATE TRIGGER "medication_batches_fixed" BEFORE UPDATE ON "medication_batches"
  FOR EACH ROW WHEN (
    (OLD."organization_id", OLD."facility_id", OLD."medication_id", OLD."batch_number", OLD."expires_on")
    IS DISTINCT FROM
    (NEW."organization_id", NEW."facility_id", NEW."medication_id", NEW."batch_number", NEW."expires_on")
  ) EXECUTE FUNCTION "reject_history_change"();

CREATE FUNCTION "check_batch_ledger"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target uuid;
BEGIN
  IF TG_TABLE_NAME = 'stock_movements' THEN
    target := NEW."batch_id";
  ELSE
    target := NEW."id";
  END IF;
  IF EXISTS (
    SELECT 1 FROM "medication_batches" b
    WHERE b."id" = target AND b."quantity" <>
      COALESCE((SELECT SUM(m."quantity") FROM "stock_movements" m WHERE m."batch_id" = b."id"), 0)
  ) THEN
    RAISE EXCEPTION 'Stock balance of batch % does not match its movements', target
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER "medication_batches_ledger" AFTER INSERT OR UPDATE ON "medication_batches"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_batch_ledger"();
CREATE CONSTRAINT TRIGGER "stock_movements_ledger" AFTER INSERT ON "stock_movements"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_batch_ledger"();
