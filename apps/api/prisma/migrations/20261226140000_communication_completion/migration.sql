-- CreateEnum
CREATE TYPE "alert_kind" AS ENUM ('CARE_TASK_OVERDUE', 'DAILY_CHECK_MISSED', 'MEDICATION_OVERDUE', 'VITAL_ABNORMAL', 'CLINICAL_ESCALATION', 'INCIDENT', 'EMERGENCY', 'APPOINTMENT_UPCOMING', 'CERTIFICATION_EXPIRY', 'LOW_STOCK', 'MEDICATION_EXPIRY', 'MAINTENANCE_DUE', 'INVOICE_OVERDUE');

-- AlterEnum
ALTER TYPE "notification_category" ADD VALUE 'ALERT';

-- AlterTable
ALTER TABLE "family_links" ADD COLUMN     "expires_on" DATE;

-- CreateTable
CREATE TABLE "alert_rules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "kind" "alert_kind" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "threshold" INTEGER NOT NULL DEFAULT 0,
    "escalate_after_minutes" INTEGER,
    "updated_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "alert_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "resident_id" UUID,
    "kind" "alert_kind" NOT NULL,
    "source_id" VARCHAR(120) NOT NULL,
    "detail" VARCHAR(200) NOT NULL,
    "path" VARCHAR(200) NOT NULL,
    "raised_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_by_id" UUID,
    "acknowledged_at" TIMESTAMPTZ(3),
    "escalated_at" TIMESTAMPTZ(3),
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "alert_rules_organization_id_kind_key" ON "alert_rules"("organization_id", "kind");

-- CreateIndex
CREATE INDEX "alerts_organization_id_facility_id_resolved_at_raised_at_idx" ON "alerts"("organization_id", "facility_id", "resolved_at", "raised_at");

-- CreateIndex
CREATE INDEX "alerts_organization_id_kind_source_id_idx" ON "alerts"("organization_id", "kind", "source_id");

-- AddForeignKey
ALTER TABLE "alert_rules" ADD CONSTRAINT "alert_rules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express.

-- One open alert for each record.
CREATE UNIQUE INDEX "alerts_open_once_key" ON "alerts" ("organization_id", "kind", "source_id")
  WHERE "resolved_at" IS NULL;
ALTER TABLE "alert_rules" ADD CONSTRAINT "alert_rules_check"
  CHECK ("threshold" >= 0 AND ("escalate_after_minutes" IS NULL OR "escalate_after_minutes" > 0));
CREATE TRIGGER "alerts_keep" BEFORE DELETE ON "alerts"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
