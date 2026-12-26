-- Phase 13: the rest of nutrition and kitchen. Additive only; no existing row is changed.
ALTER TYPE "meal_period" ADD VALUE IF NOT EXISTS 'MORNING_SNACK' BEFORE 'LUNCH';
ALTER TYPE "meal_period" ADD VALUE IF NOT EXISTS 'AFTERNOON_SNACK' BEFORE 'DINNER';

CREATE TYPE "nutrition_entry_kind" AS ENUM ('FOOD', 'FLUID', 'OBSERVATION');

ALTER TABLE "diet_plans"
  ADD COLUMN "intolerances" VARCHAR(120)[] DEFAULT ARRAY[]::VARCHAR(120)[],
  ADD COLUMN "cultural_requirements" VARCHAR(1000),
  ADD COLUMN "feeding_assistance" VARCHAR(40),
  ADD COLUMN "calorie_target" INTEGER,
  ADD COLUMN "protein_target_g" INTEGER,
  ADD COLUMN "nutrient_targets" VARCHAR(1000);

ALTER TABLE "meal_orders" ADD COLUMN "refused" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "nutrition_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "kind" "nutrition_entry_kind" NOT NULL,
    "occurred_on" DATE NOT NULL,
    "occurred_time" VARCHAR(5) NOT NULL,
    "detail" VARCHAR(1000) NOT NULL,
    "fluid_ml" INTEGER,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "nutrition_entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "diet_plan_templates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "texture" "food_texture" NOT NULL,
    "fluids" "fluid_thickness" NOT NULL,
    "diet_types" "diet_type"[],
    "instructions" VARCHAR(2000),
    "goals" VARCHAR(2000),
    "fluid_target_ml" INTEGER,
    "calorie_target" INTEGER,
    "protein_target_g" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "diet_plan_templates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "meal_times" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "facility_id" UUID NOT NULL,
    "period" "meal_period" NOT NULL,
    "prepare_by" VARCHAR(5) NOT NULL,
    "serve_at" VARCHAR(5) NOT NULL,
    CONSTRAINT "meal_times_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "nutrition_entries_resident_id_occurred_on_idx" ON "nutrition_entries"("resident_id", "occurred_on");
CREATE UNIQUE INDEX "diet_plan_templates_organization_id_name_key" ON "diet_plan_templates"("organization_id", "name");
CREATE UNIQUE INDEX "meal_times_facility_id_period_key" ON "meal_times"("facility_id", "period");

ALTER TABLE "nutrition_entries" ADD CONSTRAINT "nutrition_entries_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "diet_plan_templates" ADD CONSTRAINT "diet_plan_templates_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "meal_times" ADD CONSTRAINT "meal_times_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "nutrition_entries" ADD CONSTRAINT "nutrition_entries_fluid_check" CHECK ("fluid_ml" IS NULL OR "fluid_ml" BETWEEN 0 AND 3000);

CREATE TRIGGER "nutrition_entries_append_only" BEFORE UPDATE OR DELETE ON "nutrition_entries"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
