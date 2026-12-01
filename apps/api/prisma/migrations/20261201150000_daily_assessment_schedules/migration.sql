ALTER TABLE "daily_report_entries" ADD COLUMN "unscheduled_reason" VARCHAR(500);

-- An unfinished form is now kept for each part of the day. Existing drafts keep an empty one.
ALTER TABLE "daily_entry_drafts" ADD COLUMN "period" VARCHAR(16) NOT NULL DEFAULT '';
ALTER TABLE "daily_entry_drafts" DROP CONSTRAINT "daily_entry_drafts_pkey",
  ADD CONSTRAINT "daily_entry_drafts_pkey" PRIMARY KEY ("report_id", "user_id", "category", "period");

CREATE TABLE "daily_assessment_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "resident_id" UUID,
    "item_key" VARCHAR(48) NOT NULL,
    "periods" "daily_shift"[],
    "times" VARCHAR(5)[],
    "weekdays" INTEGER[],
    "frequency" VARCHAR(16) NOT NULL,
    "required" BOOLEAN NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "effective_from" DATE NOT NULL,
    "effective_until" DATE,
    "reason" VARCHAR(500) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_assessment_schedules_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "daily_assessment_schedules_facility_id_resident_id_item_key_idx"
  ON "daily_assessment_schedules"("facility_id", "resident_id", "item_key");
