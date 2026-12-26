-- CreateEnum
CREATE TYPE "facility_kind" AS ENUM ('RESIDENTIAL_CARE', 'NURSING_HOME', 'ASSISTED_LIVING', 'MEMORY_CARE', 'REHABILITATION', 'DAY_CARE');

-- AlterTable
ALTER TABLE "facilities" ADD COLUMN     "kind" "facility_kind";

-- CreateTable
CREATE TABLE "organization_settings" (
    "organization_id" UUID NOT NULL,
    "display_name" VARCHAR(120),
    "logo_key" VARCHAR(200),
    "logo_type" VARCHAR(40),
    "default_timezone" VARCHAR(64),
    "offline_care" BOOLEAN NOT NULL DEFAULT false,
    "care_plan_second_review" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "organization_settings_pkey" PRIMARY KEY ("organization_id")
);

-- AddForeignKey
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
