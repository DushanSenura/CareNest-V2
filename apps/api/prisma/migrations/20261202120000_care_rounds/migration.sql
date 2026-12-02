-- Care rounds: configurable periods and the record of what was done in each round.
ALTER TABLE "facility_settings"
  ADD COLUMN "afternoon_from" VARCHAR(5),
  ADD COLUMN "afternoon_to" VARCHAR(5),
  ADD COLUMN "evening_from" VARCHAR(5),
  ADD COLUMN "evening_to" VARCHAR(5),
  ADD COLUMN "night_from" VARCHAR(5),
  ADD COLUMN "night_to" VARCHAR(5);

CREATE TABLE "care_round_records" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "resident_id" UUID NOT NULL,
  "round_date" DATE NOT NULL,
  "round" "daily_shift" NOT NULL,
  "activity_key" VARCHAR(48) NOT NULL,
  "status" VARCHAR(24) NOT NULL,
  "assistance" VARCHAR(16),
  "service" VARCHAR(500),
  "planned_assistance" VARCHAR(32),
  "scheduled_time" VARCHAR(5),
  "data" JSONB NOT NULL,
  "note" VARCHAR(1000),
  "observed_at" TIMESTAMPTZ(3) NOT NULL,
  "recorded_by_id" UUID NOT NULL,
  "recorded_by_role" VARCHAR(32) NOT NULL,
  "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "care_round_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "care_round_records_resident_id_fkey"
    FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "care_round_records_resident_id_round_date_round_idx"
  ON "care_round_records"("resident_id", "round_date", "round");
CREATE INDEX "care_round_records_facility_id_round_date_idx"
  ON "care_round_records"("facility_id", "round_date");
