-- The role in use when an admission step was taken.
ALTER TABLE "admission_events" ADD COLUMN "actor_role" VARCHAR(40);
