-- CreateEnum
CREATE TYPE "cleaning_status" AS ENUM ('CLEAN', 'NEEDS_CLEANING', 'IN_PROGRESS');

-- CreateEnum
CREATE TYPE "room_feature" AS ENUM ('WHEELCHAIR_ACCESS', 'ENSUITE', 'CEILING_HOIST', 'NURSE_CALL', 'OXYGEN_POINT', 'WINDOW_VIEW');

-- CreateEnum
CREATE TYPE "bed_condition" AS ENUM ('IN_SERVICE', 'UNAVAILABLE', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "reservation_status" AS ENUM ('ACTIVE', 'FULFILLED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "inspection_outcome" AS ENUM ('PASSED', 'ISSUES_FOUND', 'FAILED');

-- CreateTable
CREATE TABLE "buildings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "status" "operational_status" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "buildings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "floors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "building_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "level" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "floors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_types" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(400),
    "monthly_rate" DECIMAL(12,2),
    "currency" CHAR(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "room_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rooms" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "floor_id" UUID NOT NULL,
    "room_type_id" UUID,
    "number" VARCHAR(24) NOT NULL,
    "features" "room_feature"[],
    "in_service" BOOLEAN NOT NULL DEFAULT true,
    "cleaning_status" "cleaning_status" NOT NULL DEFAULT 'CLEAN',
    "note" VARCHAR(400),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beds" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "room_id" UUID NOT NULL,
    "label" VARCHAR(24) NOT NULL,
    "condition" "bed_condition" NOT NULL DEFAULT 'IN_SERVICE',
    "condition_note" VARCHAR(400),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "beds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bed_allocations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bed_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "temporary" BOOLEAN NOT NULL DEFAULT false,
    "expected_end_on" DATE,
    "reason" VARCHAR(400),
    "end_reason" VARCHAR(400),
    "moved_from_id" UUID,
    "created_by_id" UUID NOT NULL,
    "ended_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bed_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bed_reservations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bed_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "status" "reservation_status" NOT NULL DEFAULT 'ACTIVE',
    "note" VARCHAR(400),
    "closed_reason" VARCHAR(400),
    "closed_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bed_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_inspections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "room_id" UUID NOT NULL,
    "inspected_on" DATE NOT NULL,
    "outcome" "inspection_outcome" NOT NULL,
    "notes" VARCHAR(2000),
    "inspected_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "room_inspections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "buildings_organization_id_facility_id_idx" ON "buildings"("organization_id", "facility_id");

-- CreateIndex
CREATE UNIQUE INDEX "buildings_facility_id_code_key" ON "buildings"("facility_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "floors_building_id_level_key" ON "floors"("building_id", "level");

-- CreateIndex
CREATE UNIQUE INDEX "room_types_organization_id_name_key" ON "room_types"("organization_id", "name");

-- CreateIndex
CREATE INDEX "rooms_organization_id_facility_id_branch_id_idx" ON "rooms"("organization_id", "facility_id", "branch_id");

-- CreateIndex
CREATE INDEX "rooms_floor_id_idx" ON "rooms"("floor_id");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_facility_id_number_key" ON "rooms"("facility_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "beds_room_id_label_key" ON "beds"("room_id", "label");

-- CreateIndex
CREATE UNIQUE INDEX "bed_allocations_moved_from_id_key" ON "bed_allocations"("moved_from_id");

-- CreateIndex
CREATE INDEX "bed_allocations_bed_id_starts_on_idx" ON "bed_allocations"("bed_id", "starts_on");

-- CreateIndex
CREATE INDEX "bed_allocations_resident_id_starts_on_idx" ON "bed_allocations"("resident_id", "starts_on");

-- CreateIndex
CREATE INDEX "bed_reservations_bed_id_status_idx" ON "bed_reservations"("bed_id", "status");

-- CreateIndex
CREATE INDEX "bed_reservations_resident_id_status_idx" ON "bed_reservations"("resident_id", "status");

-- CreateIndex
CREATE INDEX "room_inspections_room_id_inspected_on_idx" ON "room_inspections"("room_id", "inspected_on");

-- AddForeignKey
ALTER TABLE "buildings" ADD CONSTRAINT "buildings_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buildings" ADD CONSTRAINT "buildings_facility_id_branch_id_fkey" FOREIGN KEY ("facility_id", "branch_id") REFERENCES "branches"("facility_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "floors" ADD CONSTRAINT "floors_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_floor_id_fkey" FOREIGN KEY ("floor_id") REFERENCES "floors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_room_type_id_fkey" FOREIGN KEY ("room_type_id") REFERENCES "room_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beds" ADD CONSTRAINT "beds_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bed_allocations" ADD CONSTRAINT "bed_allocations_bed_id_fkey" FOREIGN KEY ("bed_id") REFERENCES "beds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bed_allocations" ADD CONSTRAINT "bed_allocations_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bed_reservations" ADD CONSTRAINT "bed_reservations_bed_id_fkey" FOREIGN KEY ("bed_id") REFERENCES "beds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bed_reservations" ADD CONSTRAINT "bed_reservations_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_inspections" ADD CONSTRAINT "room_inspections_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express. btree_gist lets an exclusion constraint combine equality on the bed
-- with overlap of date ranges.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "bed_allocations" ADD CONSTRAINT "bed_allocations_dates_check"
  CHECK ("ends_on" IS NULL OR "ends_on" >= "starts_on");

-- One bed, one occupant at a time; one resident, one bed at a time. The end day is free again.
CREATE UNIQUE INDEX "bed_allocations_open_bed_key"
  ON "bed_allocations" ("bed_id") WHERE "ends_on" IS NULL;
CREATE UNIQUE INDEX "bed_allocations_open_resident_key"
  ON "bed_allocations" ("resident_id") WHERE "ends_on" IS NULL;
ALTER TABLE "bed_allocations" ADD CONSTRAINT "bed_allocations_no_overlap_bed"
  EXCLUDE USING gist ("bed_id" WITH =, daterange("starts_on", "ends_on", '[)') WITH &&);
ALTER TABLE "bed_allocations" ADD CONSTRAINT "bed_allocations_no_overlap_resident"
  EXCLUDE USING gist ("resident_id" WITH =, daterange("starts_on", "ends_on", '[)') WITH &&);

ALTER TABLE "bed_reservations" ADD CONSTRAINT "bed_reservations_dates_check"
  CHECK ("ends_on" >= "starts_on");

-- Active reservations of one bed, or of one resident, never overlap.
ALTER TABLE "bed_reservations" ADD CONSTRAINT "bed_reservations_no_overlap_bed"
  EXCLUDE USING gist ("bed_id" WITH =, daterange("starts_on", "ends_on", '[]') WITH &&)
  WHERE ("status" = 'ACTIVE');
ALTER TABLE "bed_reservations" ADD CONSTRAINT "bed_reservations_no_overlap_resident"
  EXCLUDE USING gist ("resident_id" WITH =, daterange("starts_on", "ends_on", '[]') WITH &&)
  WHERE ("status" = 'ACTIVE');

CREATE TRIGGER "room_inspections_append_only"
  BEFORE UPDATE OR DELETE ON "room_inspections"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
