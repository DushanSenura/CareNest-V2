-- The Morning Session of the daily report.
ALTER TYPE "daily_category" ADD VALUE 'MORNING' BEFORE 'VITALS';

ALTER TABLE "facility_settings"
  ADD COLUMN "morning_from" VARCHAR(5),
  ADD COLUMN "morning_to" VARCHAR(5);

ALTER TABLE "daily_report_entries"
  ADD COLUMN "scheduled_time" VARCHAR(5),
  ADD COLUMN "required_assistance" VARCHAR(32),
  ADD COLUMN "support_plan_number" INTEGER;
