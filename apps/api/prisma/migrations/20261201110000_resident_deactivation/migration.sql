-- A deactivated resident is archived but can be returned to the status held before.
ALTER TABLE "residents"
  ADD COLUMN "deactivated_at" TIMESTAMPTZ(3),
  ADD COLUMN "deactivated_from" "resident_status";
