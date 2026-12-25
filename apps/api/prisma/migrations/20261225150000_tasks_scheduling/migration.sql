-- Task categories, dependencies, completion verification and escalation; nursing and nutrition
-- appointments. Additive only: existing tasks become care tasks that need no verification.

CREATE TYPE "task_category" AS ENUM
  ('CARE', 'HOUSEKEEPING', 'MAINTENANCE', 'KITCHEN', 'ADMINISTRATION', 'SAFETY', 'OTHER');

ALTER TYPE "task_event_kind" ADD VALUE 'VERIFIED';
ALTER TYPE "task_event_kind" ADD VALUE 'REOPENED';
ALTER TYPE "task_event_kind" ADD VALUE 'ESCALATED';
ALTER TYPE "task_event_kind" ADD VALUE 'DEPENDENCY_CHANGED';
ALTER TYPE "appointment_category" ADD VALUE 'NURSING';
ALTER TYPE "appointment_category" ADD VALUE 'NUTRITION';

ALTER TABLE "care_tasks"
  ADD COLUMN "category" "task_category" NOT NULL DEFAULT 'CARE',
  ADD COLUMN "requires_verification" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "verified_by_id" UUID,
  ADD COLUMN "verified_at" TIMESTAMPTZ(3),
  ADD COLUMN "escalated_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "care_tasks_verification_check"
    CHECK ("verified_by_id" IS NULL OR "verified_by_id" IS DISTINCT FROM "completed_by_id");

CREATE TABLE "task_dependencies" (
  "task_id" UUID NOT NULL,
  "depends_on_id" UUID NOT NULL,
  CONSTRAINT "task_dependencies_pkey" PRIMARY KEY ("task_id", "depends_on_id"),
  CONSTRAINT "task_dependencies_other_check" CHECK ("task_id" <> "depends_on_id")
);
CREATE INDEX "task_dependencies_depends_on_id_idx" ON "task_dependencies" ("depends_on_id");
ALTER TABLE "task_dependencies" ADD CONSTRAINT "task_dependencies_task_id_fkey"
  FOREIGN KEY ("task_id") REFERENCES "care_tasks" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "task_dependencies" ADD CONSTRAINT "task_dependencies_depends_on_id_fkey"
  FOREIGN KEY ("depends_on_id") REFERENCES "care_tasks" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
