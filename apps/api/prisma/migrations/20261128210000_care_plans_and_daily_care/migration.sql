-- CreateEnum
CREATE TYPE "support_level" AS ENUM ('INDEPENDENT', 'SOME_HELP', 'FULL_HELP');

-- CreateEnum
CREATE TYPE "assessment_kind" AS ENUM ('INITIAL', 'PERIODIC', 'CHANGE_IN_CONDITION');

-- CreateEnum
CREATE TYPE "care_plan_status" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'ACTIVE', 'SUPERSEDED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "progress_rating" AS ENUM ('ON_TRACK', 'AT_RISK', 'NOT_PROGRESSING', 'ACHIEVED');

-- CreateEnum
CREATE TYPE "care_category" AS ENUM ('HYGIENE', 'BATHING_GROOMING', 'TOILETING', 'MOBILITY', 'MEALS', 'HYDRATION', 'SLEEP', 'WELLBEING', 'ACTIVITY', 'OTHER');

-- CreateEnum
CREATE TYPE "care_priority" AS ENUM ('ROUTINE', 'IMPORTANT', 'CRITICAL');

-- CreateEnum
CREATE TYPE "review_outcome" AS ENUM ('CONTINUE', 'REVISE', 'COMPLETE');

-- CreateEnum
CREATE TYPE "care_outcome" AS ENUM ('DONE', 'PARTLY_DONE', 'REFUSED', 'NOT_DONE');

-- CreateEnum
CREATE TYPE "observation_category" AS ENUM ('GENERAL', 'MOOD', 'SKIN', 'APPETITE', 'SLEEP', 'MOBILITY', 'DISCOMFORT');

-- CreateEnum
CREATE TYPE "task_status" AS ENUM ('OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "task_recurrence" AS ENUM ('NONE', 'DAILY', 'WEEKLY');

-- CreateEnum
CREATE TYPE "shift_period" AS ENUM ('MORNING', 'AFTERNOON', 'NIGHT');

-- CreateTable
CREATE TABLE "care_assessments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "kind" "assessment_kind" NOT NULL,
    "assessed_on" DATE NOT NULL,
    "mobility" "support_level" NOT NULL,
    "personal_care" "support_level" NOT NULL,
    "continence" "support_level" NOT NULL,
    "eating" "support_level" NOT NULL,
    "summary" VARCHAR(4000) NOT NULL,
    "recommendations" VARCHAR(4000),
    "next_due_on" DATE,
    "assessed_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "care_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "status" "care_plan_status" NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL,
    "starts_on" DATE NOT NULL,
    "review_on" DATE NOT NULL,
    "instructions" VARCHAR(4000),
    "preferences" VARCHAR(2000),
    "activated_on" DATE,
    "ended_on" DATE,
    "return_note" VARCHAR(1000),
    "created_by_id" UUID NOT NULL,
    "submitted_by_id" UUID,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "care_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_goals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "plan_id" UUID NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "target_on" DATE,
    "position" INTEGER NOT NULL,

    CONSTRAINT "care_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_goal_progress" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "goal_id" UUID NOT NULL,
    "rating" "progress_rating" NOT NULL,
    "note" VARCHAR(1000) NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "care_goal_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_activities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "plan_id" UUID NOT NULL,
    "category" "care_category" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "instructions" VARCHAR(1000),
    "priority" "care_priority" NOT NULL DEFAULT 'ROUTINE',
    "times" VARCHAR(5)[],
    "weekdays" INTEGER[],
    "position" INTEGER NOT NULL,

    CONSTRAINT "care_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_plan_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "plan_id" UUID NOT NULL,
    "outcome" "review_outcome" NOT NULL,
    "notes" VARCHAR(4000) NOT NULL,
    "next_review_on" DATE,
    "reviewed_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "care_plan_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_templates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(400),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "care_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_template_activities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "template_id" UUID NOT NULL,
    "category" "care_category" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "instructions" VARCHAR(1000),
    "priority" "care_priority" NOT NULL DEFAULT 'ROUTINE',
    "times" VARCHAR(5)[],
    "weekdays" INTEGER[],
    "position" INTEGER NOT NULL,

    CONSTRAINT "care_template_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "activity_id" UUID,
    "care_date" DATE NOT NULL,
    "due_time" VARCHAR(5),
    "category" "care_category" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "outcome" "care_outcome" NOT NULL,
    "note" VARCHAR(2000),
    "amount" INTEGER,
    "follow_up" VARCHAR(1000),
    "corrects_id" UUID,
    "recorded_by_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "care_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_observations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "category" "observation_category" NOT NULL,
    "note" VARCHAR(2000) NOT NULL,
    "concern" BOOLEAN NOT NULL DEFAULT false,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "care_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_tasks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "resident_id" UUID,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(2000),
    "priority" "care_priority" NOT NULL DEFAULT 'ROUTINE',
    "due_on" DATE NOT NULL,
    "due_time" VARCHAR(5),
    "recurrence" "task_recurrence" NOT NULL DEFAULT 'NONE',
    "assignee_id" UUID,
    "status" "task_status" NOT NULL DEFAULT 'OPEN',
    "outcome_note" VARCHAR(1000),
    "completed_by_id" UUID,
    "completed_at" TIMESTAMPTZ(3),
    "previous_id" UUID,
    "created_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "care_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "handovers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "shift_date" DATE NOT NULL,
    "period" "shift_period" NOT NULL,
    "summary" VARCHAR(4000) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "handovers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "handover_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "handover_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "note" VARCHAR(1000) NOT NULL,
    "attention" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "handover_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "handover_acknowledgements" (
    "handover_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "handover_acknowledgements_pkey" PRIMARY KEY ("handover_id","user_id")
);

-- CreateIndex
CREATE INDEX "care_assessments_resident_id_assessed_on_idx" ON "care_assessments"("resident_id", "assessed_on");

-- CreateIndex
CREATE INDEX "care_plans_status_review_on_idx" ON "care_plans"("status", "review_on");

-- CreateIndex
CREATE UNIQUE INDEX "care_plans_resident_id_revision_key" ON "care_plans"("resident_id", "revision");

-- CreateIndex
CREATE INDEX "care_goals_plan_id_idx" ON "care_goals"("plan_id");

-- CreateIndex
CREATE INDEX "care_goal_progress_goal_id_created_at_idx" ON "care_goal_progress"("goal_id", "created_at");

-- CreateIndex
CREATE INDEX "care_activities_plan_id_idx" ON "care_activities"("plan_id");

-- CreateIndex
CREATE INDEX "care_plan_reviews_plan_id_created_at_idx" ON "care_plan_reviews"("plan_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "care_templates_organization_id_name_key" ON "care_templates"("organization_id", "name");

-- CreateIndex
CREATE INDEX "care_template_activities_template_id_idx" ON "care_template_activities"("template_id");

-- CreateIndex
CREATE UNIQUE INDEX "care_records_corrects_id_key" ON "care_records"("corrects_id");

-- CreateIndex
CREATE INDEX "care_records_resident_id_care_date_idx" ON "care_records"("resident_id", "care_date");

-- CreateIndex
CREATE INDEX "care_records_activity_id_care_date_idx" ON "care_records"("activity_id", "care_date");

-- CreateIndex
CREATE INDEX "care_observations_resident_id_created_at_idx" ON "care_observations"("resident_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "care_tasks_previous_id_key" ON "care_tasks"("previous_id");

-- CreateIndex
CREATE INDEX "care_tasks_organization_id_facility_id_status_due_on_idx" ON "care_tasks"("organization_id", "facility_id", "status", "due_on");

-- CreateIndex
CREATE INDEX "care_tasks_assignee_id_status_idx" ON "care_tasks"("assignee_id", "status");

-- CreateIndex
CREATE INDEX "handovers_organization_id_facility_id_shift_date_idx" ON "handovers"("organization_id", "facility_id", "shift_date");

-- CreateIndex
CREATE INDEX "handover_items_handover_id_idx" ON "handover_items"("handover_id");

-- CreateIndex
CREATE INDEX "handover_items_resident_id_idx" ON "handover_items"("resident_id");

-- AddForeignKey
ALTER TABLE "care_assessments" ADD CONSTRAINT "care_assessments_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_plans" ADD CONSTRAINT "care_plans_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_goals" ADD CONSTRAINT "care_goals_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "care_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_goal_progress" ADD CONSTRAINT "care_goal_progress_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "care_goals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_activities" ADD CONSTRAINT "care_activities_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "care_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_plan_reviews" ADD CONSTRAINT "care_plan_reviews_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "care_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_template_activities" ADD CONSTRAINT "care_template_activities_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "care_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_records" ADD CONSTRAINT "care_records_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_records" ADD CONSTRAINT "care_records_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "care_activities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_records" ADD CONSTRAINT "care_records_corrects_id_fkey" FOREIGN KEY ("corrects_id") REFERENCES "care_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_observations" ADD CONSTRAINT "care_observations_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_tasks" ADD CONSTRAINT "care_tasks_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_handover_id_fkey" FOREIGN KEY ("handover_id") REFERENCES "handovers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_acknowledgements" ADD CONSTRAINT "handover_acknowledgements_handover_id_fkey" FOREIGN KEY ("handover_id") REFERENCES "handovers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express.

-- A resident has at most one plan in force and one plan being prepared.
CREATE UNIQUE INDEX "care_plans_one_active_key"
  ON "care_plans" ("resident_id") WHERE "status" = 'ACTIVE';
CREATE UNIQUE INDEX "care_plans_one_open_key"
  ON "care_plans" ("resident_id") WHERE "status" IN ('DRAFT', 'PENDING_REVIEW');

ALTER TABLE "care_records" ADD CONSTRAINT "care_records_amount_check"
  CHECK ("amount" IS NULL OR "amount" BETWEEN 0 AND 10000);

-- One original record per scheduled slot; later changes are corrections of it.
CREATE UNIQUE INDEX "care_records_slot_key"
  ON "care_records" ("activity_id", "care_date", "due_time")
  WHERE "corrects_id" IS NULL AND "activity_id" IS NOT NULL;

CREATE TRIGGER "care_records_append_only"
  BEFORE UPDATE OR DELETE ON "care_records"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "care_assessments_append_only"
  BEFORE UPDATE OR DELETE ON "care_assessments"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "care_observations_append_only"
  BEFORE UPDATE OR DELETE ON "care_observations"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "care_goal_progress_append_only"
  BEFORE UPDATE OR DELETE ON "care_goal_progress"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "care_plan_reviews_append_only"
  BEFORE UPDATE OR DELETE ON "care_plan_reviews"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "handovers_append_only"
  BEFORE UPDATE OR DELETE ON "handovers"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "handover_items_append_only"
  BEFORE UPDATE OR DELETE ON "handover_items"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
