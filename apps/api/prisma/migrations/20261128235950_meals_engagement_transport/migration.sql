-- CreateEnum
CREATE TYPE "appetite" AS ENUM ('GOOD', 'FAIR', 'POOR');

-- CreateEnum
CREATE TYPE "nutrition_risk" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "food_texture" AS ENUM ('REGULAR', 'SOFT', 'MINCED', 'PUREED', 'LIQUID');

-- CreateEnum
CREATE TYPE "fluid_thickness" AS ENUM ('THIN', 'SLIGHTLY_THICK', 'MILDLY_THICK', 'MODERATELY_THICK', 'EXTREMELY_THICK');

-- CreateEnum
CREATE TYPE "diet_type" AS ENUM ('DIABETIC', 'LOW_SALT', 'LOW_FAT', 'HIGH_PROTEIN', 'HIGH_ENERGY', 'VEGETARIAN', 'VEGAN', 'HALAL');

-- CreateEnum
CREATE TYPE "diet_plan_status" AS ENUM ('DRAFT', 'ACTIVE', 'SUPERSEDED', 'ENDED');

-- CreateEnum
CREATE TYPE "meal_period" AS ENUM ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK');

-- CreateEnum
CREATE TYPE "menu_status" AS ENUM ('DRAFT', 'APPROVED');

-- CreateEnum
CREATE TYPE "meal_order_status" AS ENUM ('ORDERED', 'PREPARED', 'DELIVERED', 'MISSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "kitchen_movement_kind" AS ENUM ('RECEIVED', 'USED', 'WASTED', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "safety_check_kind" AS ENUM ('TEMPERATURE', 'CLEANING', 'HYGIENE', 'DELIVERY', 'OTHER');

-- CreateEnum
CREATE TYPE "check_frequency" AS ENUM ('DAILY', 'WEEKLY');

-- CreateEnum
CREATE TYPE "activity_category" AS ENUM ('GROUP_EXERCISE', 'RECREATION', 'SOCIAL', 'CELEBRATION', 'OUTING', 'INDIVIDUAL', 'OTHER');

-- CreateEnum
CREATE TYPE "activity_status" AS ENUM ('PLANNED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "participation_status" AS ENUM ('ENROLLED', 'ATTENDED', 'DECLINED', 'ABSENT', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "engagement" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "visit_status" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "vehicle_status" AS ENUM ('AVAILABLE', 'OUT_OF_SERVICE', 'RETIRED');

-- CreateEnum
CREATE TYPE "vehicle_log_kind" AS ENUM ('FUEL', 'SERVICE', 'EXPENSE');

-- CreateEnum
CREATE TYPE "trip_status" AS ENUM ('REQUESTED', 'APPROVED', 'SCHEDULED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "nutrition_assessments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "assessed_on" DATE NOT NULL,
    "weight_kg" DECIMAL(12,2),
    "height_cm" DECIMAL(12,2),
    "appetite" "appetite" NOT NULL,
    "risk" "nutrition_risk" NOT NULL,
    "swallowing" VARCHAR(1000),
    "findings" VARCHAR(4000) NOT NULL,
    "goals" VARCHAR(2000),
    "next_due_on" DATE,
    "assessed_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nutrition_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diet_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "status" "diet_plan_status" NOT NULL DEFAULT 'DRAFT',
    "texture" "food_texture" NOT NULL,
    "fluids" "fluid_thickness" NOT NULL,
    "diet_types" "diet_type"[],
    "avoid" VARCHAR(120)[],
    "preferences" VARCHAR(2000),
    "instructions" VARCHAR(2000),
    "goals" VARCHAR(2000),
    "fluid_target_ml" INTEGER,
    "starts_on" DATE NOT NULL,
    "review_on" DATE NOT NULL,
    "author_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    "end_note" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "diet_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diet_plan_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "plan_id" UUID NOT NULL,
    "note" VARCHAR(2000) NOT NULL,
    "next_review_on" DATE NOT NULL,
    "reviewed_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diet_plan_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingredients" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "unit" VARCHAR(30) NOT NULL,
    "allergens" VARCHAR(120)[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(1000),
    "instructions" VARCHAR(4000),
    "portions" INTEGER NOT NULL,
    "textures" "food_texture"[],
    "diet_types" "diet_type"[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "recipes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_ingredients" (
    "recipe_id" UUID NOT NULL,
    "ingredient_id" UUID NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "recipe_ingredients_pkey" PRIMARY KEY ("recipe_id","ingredient_id")
);

-- CreateTable
CREATE TABLE "menus" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "menu_date" DATE NOT NULL,
    "status" "menu_status" NOT NULL DEFAULT 'DRAFT',
    "edited_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "menus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "menu_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "menu_id" UUID NOT NULL,
    "period" "meal_period" NOT NULL,
    "recipe_id" UUID NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "menu_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "meal_date" DATE NOT NULL,
    "period" "meal_period" NOT NULL,
    "recipe_id" UUID NOT NULL,
    "status" "meal_order_status" NOT NULL DEFAULT 'ORDERED',
    "texture" "food_texture",
    "warnings" VARCHAR(300)[],
    "reviewed_by_id" UUID,
    "review_note" VARCHAR(1000),
    "note" VARCHAR(500),
    "prepared_by_id" UUID,
    "prepared_at" TIMESTAMPTZ(3),
    "served_by_id" UUID,
    "served_at" TIMESTAMPTZ(3),
    "intake_percent" INTEGER,
    "fluid_ml" INTEGER,
    "missed_reason" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meal_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kitchen_stock" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "ingredient_id" UUID NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "reorder_level" DECIMAL(12,2),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "kitchen_stock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kitchen_movements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "stock_id" UUID NOT NULL,
    "kind" "kitchen_movement_kind" NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "balance_after" DECIMAL(12,2) NOT NULL,
    "expires_on" DATE,
    "reason" VARCHAR(500),
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kitchen_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_waste" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "waste_date" DATE NOT NULL,
    "period" "meal_period",
    "description" VARCHAR(300) NOT NULL,
    "kilograms" DECIMAL(12,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_waste_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kitchen_check_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "kind" "safety_check_kind" NOT NULL,
    "frequency" "check_frequency" NOT NULL,
    "minimum" DECIMAL(12,2),
    "maximum" DECIMAL(12,2),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "kitchen_check_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "safety_checks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "schedule_id" UUID,
    "kind" "safety_check_kind" NOT NULL,
    "subject" VARCHAR(160) NOT NULL,
    "reading" DECIMAL(12,2),
    "passed" BOOLEAN NOT NULL,
    "action" VARCHAR(1000),
    "checked_by_id" UUID NOT NULL,
    "checked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "safety_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "title" VARCHAR(160) NOT NULL,
    "category" "activity_category" NOT NULL,
    "description" VARCHAR(2000),
    "activity_date" DATE NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "end_time" VARCHAR(5) NOT NULL,
    "location" VARCHAR(160),
    "capacity" INTEGER,
    "resources" VARCHAR(1000),
    "leader_id" UUID,
    "status" "activity_status" NOT NULL DEFAULT 'PLANNED',
    "outcome" VARCHAR(2000),
    "created_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_participants" (
    "activity_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "status" "participation_status" NOT NULL DEFAULT 'ENROLLED',
    "engagement" "engagement",
    "feedback" VARCHAR(1000),
    "enjoyment" INTEGER,
    "recorded_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "activity_participants_pkey" PRIMARY KEY ("activity_id","resident_id")
);

-- CreateTable
CREATE TABLE "activity_profiles" (
    "resident_id" UUID NOT NULL,
    "interests" VARCHAR(2000),
    "declines" "activity_category"[],
    "consent_note" VARCHAR(1000),
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "activity_profiles_pkey" PRIMARY KEY ("resident_id")
);

-- CreateTable
CREATE TABLE "activity_restrictions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "categories" "activity_category"[],
    "reason" VARCHAR(1000) NOT NULL,
    "approved_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lifted_by_id" UUID,
    "lifted_at" TIMESTAMPTZ(3),
    "lifted_note" VARCHAR(1000),

    CONSTRAINT "activity_restrictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visitors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "phone" VARCHAR(32),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visitors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visitor_restrictions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "visitor_id" UUID NOT NULL,
    "resident_id" UUID,
    "reason" VARCHAR(1000) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lifted_by_id" UUID,
    "lifted_at" TIMESTAMPTZ(3),
    "lifted_note" VARCHAR(1000),

    CONSTRAINT "visitor_restrictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visits" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "visitor_id" UUID NOT NULL,
    "relationship" VARCHAR(60),
    "purpose" VARCHAR(300) NOT NULL,
    "visit_date" DATE NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "end_time" VARCHAR(5) NOT NULL,
    "party_size" INTEGER NOT NULL DEFAULT 1,
    "status" "visit_status" NOT NULL DEFAULT 'REQUESTED',
    "hours_override" VARCHAR(500),
    "pass_number" VARCHAR(24),
    "decided_by_id" UUID,
    "decision_note" VARCHAR(500),
    "checked_in_at" TIMESTAMPTZ(3),
    "checked_out_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "call_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "caller_name" VARCHAR(160) NOT NULL,
    "caller_phone" VARCHAR(32),
    "subject" VARCHAR(300) NOT NULL,
    "for_name" VARCHAR(160),
    "note" VARCHAR(1000),
    "follow_up_needed" BOOLEAN NOT NULL DEFAULT false,
    "followed_up_by_id" UUID,
    "followed_up_at" TIMESTAMPTZ(3),
    "recorded_by_id" UUID NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "call_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deliveries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "recipient" VARCHAR(160) NOT NULL,
    "resident_id" UUID,
    "description" VARCHAR(300) NOT NULL,
    "carrier" VARCHAR(160),
    "received_by_id" UUID NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "handed_to" VARCHAR(160),
    "handed_by_id" UUID,
    "handed_at" TIMESTAMPTZ(3),

    CONSTRAINT "deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "registration" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "seats" INTEGER NOT NULL,
    "wheelchair_spaces" INTEGER NOT NULL DEFAULT 0,
    "status" "vehicle_status" NOT NULL DEFAULT 'AVAILABLE',
    "service_due_on" DATE,
    "insurance_expires_on" DATE,
    "permit_expires_on" DATE,
    "note" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "vehicle_id" UUID NOT NULL,
    "trip_id" UUID,
    "kind" "vehicle_log_kind" NOT NULL,
    "logged_on" DATE NOT NULL,
    "litres" DECIMAL(12,2),
    "cost" DECIMAL(12,2),
    "odometer" INTEGER,
    "note" VARCHAR(500) NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drivers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "user_id" UUID,
    "phone" VARCHAR(32),
    "licence_class" VARCHAR(40),
    "licence_expires_on" DATE NOT NULL,
    "qualifications" VARCHAR(500),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "drivers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trips" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "reference" VARCHAR(24) NOT NULL,
    "resident_id" UUID,
    "appointment_id" UUID,
    "purpose" VARCHAR(300) NOT NULL,
    "pickup" VARCHAR(200) NOT NULL,
    "destination" VARCHAR(200) NOT NULL,
    "trip_date" DATE NOT NULL,
    "depart_time" VARCHAR(5) NOT NULL,
    "return_time" VARCHAR(5) NOT NULL,
    "passengers" INTEGER NOT NULL DEFAULT 1,
    "wheelchair_required" BOOLEAN NOT NULL DEFAULT false,
    "status" "trip_status" NOT NULL DEFAULT 'REQUESTED',
    "vehicle_id" UUID,
    "driver_id" UUID,
    "notes" VARCHAR(1000),
    "outcome" VARCHAR(1000),
    "odometer_start" INTEGER,
    "odometer_end" INTEGER,
    "requested_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "trip_id" UUID NOT NULL,
    "status" "trip_status" NOT NULL,
    "note" VARCHAR(1000),
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trip_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "nutrition_assessments_resident_id_assessed_on_idx" ON "nutrition_assessments"("resident_id", "assessed_on");

-- CreateIndex
CREATE INDEX "diet_plans_resident_id_status_idx" ON "diet_plans"("resident_id", "status");

-- CreateIndex
CREATE INDEX "diet_plan_reviews_plan_id_idx" ON "diet_plan_reviews"("plan_id");

-- CreateIndex
CREATE UNIQUE INDEX "ingredients_organization_id_name_key" ON "ingredients"("organization_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "recipes_organization_id_name_key" ON "recipes"("organization_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "menus_facility_id_menu_date_key" ON "menus"("facility_id", "menu_date");

-- CreateIndex
CREATE UNIQUE INDEX "menu_items_menu_id_period_recipe_id_key" ON "menu_items"("menu_id", "period", "recipe_id");

-- CreateIndex
CREATE INDEX "meal_orders_facility_id_meal_date_period_idx" ON "meal_orders"("facility_id", "meal_date", "period");

-- CreateIndex
CREATE INDEX "meal_orders_resident_id_meal_date_idx" ON "meal_orders"("resident_id", "meal_date");

-- CreateIndex
CREATE UNIQUE INDEX "kitchen_stock_facility_id_ingredient_id_key" ON "kitchen_stock"("facility_id", "ingredient_id");

-- CreateIndex
CREATE INDEX "kitchen_movements_stock_id_created_at_idx" ON "kitchen_movements"("stock_id", "created_at");

-- CreateIndex
CREATE INDEX "food_waste_facility_id_waste_date_idx" ON "food_waste"("facility_id", "waste_date");

-- CreateIndex
CREATE UNIQUE INDEX "kitchen_check_schedules_facility_id_name_key" ON "kitchen_check_schedules"("facility_id", "name");

-- CreateIndex
CREATE INDEX "safety_checks_facility_id_checked_at_idx" ON "safety_checks"("facility_id", "checked_at");

-- CreateIndex
CREATE INDEX "activities_facility_id_activity_date_idx" ON "activities"("facility_id", "activity_date");

-- CreateIndex
CREATE INDEX "activity_participants_resident_id_idx" ON "activity_participants"("resident_id");

-- CreateIndex
CREATE INDEX "activity_restrictions_resident_id_lifted_at_idx" ON "activity_restrictions"("resident_id", "lifted_at");

-- CreateIndex
CREATE INDEX "visitors_organization_id_name_idx" ON "visitors"("organization_id", "name");

-- CreateIndex
CREATE INDEX "visitor_restrictions_visitor_id_lifted_at_idx" ON "visitor_restrictions"("visitor_id", "lifted_at");

-- CreateIndex
CREATE INDEX "visits_facility_id_visit_date_idx" ON "visits"("facility_id", "visit_date");

-- CreateIndex
CREATE INDEX "visits_resident_id_visit_date_idx" ON "visits"("resident_id", "visit_date");

-- CreateIndex
CREATE INDEX "call_logs_facility_id_received_at_idx" ON "call_logs"("facility_id", "received_at");

-- CreateIndex
CREATE INDEX "deliveries_facility_id_received_at_idx" ON "deliveries"("facility_id", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_organization_id_registration_key" ON "vehicles"("organization_id", "registration");

-- CreateIndex
CREATE INDEX "vehicle_logs_vehicle_id_logged_on_idx" ON "vehicle_logs"("vehicle_id", "logged_on");

-- CreateIndex
CREATE INDEX "drivers_facility_id_active_idx" ON "drivers"("facility_id", "active");

-- CreateIndex
CREATE INDEX "trips_facility_id_trip_date_status_idx" ON "trips"("facility_id", "trip_date", "status");

-- CreateIndex
CREATE UNIQUE INDEX "trips_organization_id_reference_key" ON "trips"("organization_id", "reference");

-- CreateIndex
CREATE INDEX "trip_events_trip_id_created_at_idx" ON "trip_events"("trip_id", "created_at");

-- AddForeignKey
ALTER TABLE "nutrition_assessments" ADD CONSTRAINT "nutrition_assessments_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_plans" ADD CONSTRAINT "diet_plans_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_plan_reviews" ADD CONSTRAINT "diet_plan_reviews_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "diet_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menus" ADD CONSTRAINT "menus_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_menu_id_fkey" FOREIGN KEY ("menu_id") REFERENCES "menus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_orders" ADD CONSTRAINT "meal_orders_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_orders" ADD CONSTRAINT "meal_orders_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_orders" ADD CONSTRAINT "meal_orders_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kitchen_stock" ADD CONSTRAINT "kitchen_stock_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kitchen_stock" ADD CONSTRAINT "kitchen_stock_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kitchen_movements" ADD CONSTRAINT "kitchen_movements_stock_id_fkey" FOREIGN KEY ("stock_id") REFERENCES "kitchen_stock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_waste" ADD CONSTRAINT "food_waste_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kitchen_check_schedules" ADD CONSTRAINT "kitchen_check_schedules_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_checks" ADD CONSTRAINT "safety_checks_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_checks" ADD CONSTRAINT "safety_checks_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "kitchen_check_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_participants" ADD CONSTRAINT "activity_participants_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "activities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_participants" ADD CONSTRAINT "activity_participants_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_profiles" ADD CONSTRAINT "activity_profiles_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_restrictions" ADD CONSTRAINT "activity_restrictions_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visitors" ADD CONSTRAINT "visitors_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visitor_restrictions" ADD CONSTRAINT "visitor_restrictions_visitor_id_fkey" FOREIGN KEY ("visitor_id") REFERENCES "visitors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visitor_restrictions" ADD CONSTRAINT "visitor_restrictions_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_visitor_id_fkey" FOREIGN KEY ("visitor_id") REFERENCES "visitors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_logs" ADD CONSTRAINT "call_logs_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_logs" ADD CONSTRAINT "vehicle_logs_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_logs" ADD CONSTRAINT "vehicle_logs_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_events" ADD CONSTRAINT "trip_events_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express.

-- Diets: one plan in force and one in preparation; a plan that has applied is not rewritten.
CREATE UNIQUE INDEX "diet_plans_one_active_key" ON "diet_plans" ("resident_id") WHERE "status" = 'ACTIVE';
CREATE UNIQUE INDEX "diet_plans_one_draft_key" ON "diet_plans" ("resident_id") WHERE "status" = 'DRAFT';
CREATE TRIGGER "diet_plans_fixed" BEFORE UPDATE ON "diet_plans"
  FOR EACH ROW WHEN (
    OLD."status" <> 'DRAFT' AND
    (OLD."resident_id", OLD."texture", OLD."fluids", OLD."diet_types", OLD."avoid", OLD."preferences", OLD."instructions", OLD."goals", OLD."fluid_target_ml", OLD."starts_on", OLD."author_id", OLD."approved_by_id")
    IS DISTINCT FROM
    (NEW."resident_id", NEW."texture", NEW."fluids", NEW."diet_types", NEW."avoid", NEW."preferences", NEW."instructions", NEW."goals", NEW."fluid_target_ml", NEW."starts_on", NEW."author_id", NEW."approved_by_id")
  ) EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "diet_plans_keep" BEFORE DELETE ON "diet_plans"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();

-- Meals: one live order per resident, day and meal.
CREATE UNIQUE INDEX "meal_orders_one_per_meal_key"
  ON "meal_orders" ("resident_id", "meal_date", "period") WHERE "status" <> 'CANCELLED';
ALTER TABLE "meal_orders" ADD CONSTRAINT "meal_orders_amounts_check" CHECK (
  ("intake_percent" IS NULL OR "intake_percent" BETWEEN 0 AND 100)
  AND ("fluid_ml" IS NULL OR "fluid_ml" BETWEEN 0 AND 3000)
);
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_portions_check" CHECK ("portions" > 0);
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_quantity_check" CHECK ("quantity" > 0);
ALTER TABLE "food_waste" ADD CONSTRAINT "food_waste_check" CHECK ("kilograms" > 0);

-- Kitchen stock never goes negative and equals the sum of its movements.
ALTER TABLE "kitchen_stock" ADD CONSTRAINT "kitchen_stock_check"
  CHECK ("quantity" >= 0 AND ("reorder_level" IS NULL OR "reorder_level" >= 0));
ALTER TABLE "kitchen_movements" ADD CONSTRAINT "kitchen_movements_check"
  CHECK ("quantity" <> 0 AND "balance_after" >= 0);
CREATE FUNCTION "check_kitchen_ledger"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target uuid;
BEGIN
  IF TG_TABLE_NAME = 'kitchen_movements' THEN
    target := NEW."stock_id";
  ELSE
    target := NEW."id";
  END IF;
  IF EXISTS (
    SELECT 1 FROM "kitchen_stock" s
    WHERE s."id" = target AND s."quantity" <>
      COALESCE((SELECT SUM(m."quantity") FROM "kitchen_movements" m WHERE m."stock_id" = s."id"), 0)
  ) THEN
    RAISE EXCEPTION 'Kitchen stock % does not match its movements', target USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER "kitchen_stock_ledger" AFTER INSERT OR UPDATE ON "kitchen_stock"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_kitchen_ledger"();
CREATE CONSTRAINT TRIGGER "kitchen_movements_ledger" AFTER INSERT ON "kitchen_movements"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_kitchen_ledger"();

-- Activities, visits and vehicles.
ALTER TABLE "activities" ADD CONSTRAINT "activities_check"
  CHECK ("end_time" > "start_time" AND ("capacity" IS NULL OR "capacity" > 0));
ALTER TABLE "activity_participants" ADD CONSTRAINT "activity_participants_check"
  CHECK ("enjoyment" IS NULL OR "enjoyment" BETWEEN 1 AND 5);
ALTER TABLE "visits" ADD CONSTRAINT "visits_check" CHECK (
  "end_time" > "start_time" AND "party_size" BETWEEN 1 AND 20
  AND ("checked_out_at" IS NULL OR "checked_out_at" >= "checked_in_at")
);
CREATE UNIQUE INDEX "visits_pass_key" ON "visits" ("organization_id", "pass_number") WHERE "pass_number" IS NOT NULL;
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_check" CHECK ("seats" > 0 AND "wheelchair_spaces" >= 0);
ALTER TABLE "trips" ADD CONSTRAINT "trips_check" CHECK (
  "return_time" > "depart_time" AND "passengers" > 0
  AND ("odometer_end" IS NULL OR "odometer_start" IS NULL OR "odometer_end" >= "odometer_start")
);

-- A vehicle or driver serves one assigned trip at a time.
CREATE FUNCTION "trip_span"("day" date, "depart" text, "back" text) RETURNS tsrange
LANGUAGE sql IMMUTABLE AS $$
  SELECT tsrange(
    "day" + make_interval(hours => split_part("depart", ':', 1)::int, mins => split_part("depart", ':', 2)::int),
    "day" + make_interval(hours => split_part("back", ':', 1)::int, mins => split_part("back", ':', 2)::int)
  )
$$;
ALTER TABLE "trips" ADD CONSTRAINT "trips_vehicle_no_overlap"
  EXCLUDE USING gist ("vehicle_id" WITH =, "trip_span"("trip_date", "depart_time", "return_time") WITH &&)
  WHERE ("status" IN ('ASSIGNED', 'IN_PROGRESS') AND "vehicle_id" IS NOT NULL);
ALTER TABLE "trips" ADD CONSTRAINT "trips_driver_no_overlap"
  EXCLUDE USING gist ("driver_id" WITH =, "trip_span"("trip_date", "depart_time", "return_time") WITH &&)
  WHERE ("status" IN ('ASSIGNED', 'IN_PROGRESS') AND "driver_id" IS NOT NULL);

-- History is only ever added to.
CREATE TRIGGER "nutrition_assessments_append_only" BEFORE UPDATE OR DELETE ON "nutrition_assessments"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "diet_plan_reviews_append_only" BEFORE UPDATE OR DELETE ON "diet_plan_reviews"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "kitchen_movements_append_only" BEFORE UPDATE OR DELETE ON "kitchen_movements"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "food_waste_append_only" BEFORE UPDATE OR DELETE ON "food_waste"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "safety_checks_append_only" BEFORE UPDATE OR DELETE ON "safety_checks"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "vehicle_logs_append_only" BEFORE UPDATE OR DELETE ON "vehicle_logs"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "trip_events_append_only" BEFORE UPDATE OR DELETE ON "trip_events"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "activity_restrictions_keep" BEFORE DELETE ON "activity_restrictions"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "visitor_restrictions_keep" BEFORE DELETE ON "visitor_restrictions"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "visits_keep" BEFORE DELETE ON "visits"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "trips_keep" BEFORE DELETE ON "trips"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
