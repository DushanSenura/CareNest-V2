-- Phase 14: the rest of activities, visitors and transport. Additive only.
ALTER TABLE "activities" ADD COLUMN "assistant_ids" UUID[] DEFAULT ARRAY[]::UUID[];
ALTER TABLE "visitors"
  ADD COLUMN "contact_consent_on" DATE,
  ADD COLUMN "consent_note" VARCHAR(500);
ALTER TABLE "trips"
  ADD COLUMN "picked_up_at" TIMESTAMPTZ(3),
  ADD COLUMN "dropped_off_at" TIMESTAMPTZ(3);
ALTER TABLE "maintenance_requests" ADD COLUMN "vehicle_id" UUID;
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
