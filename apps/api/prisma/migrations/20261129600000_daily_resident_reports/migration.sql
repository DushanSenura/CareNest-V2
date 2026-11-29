-- CreateEnum
CREATE TYPE "assistance_level" AS ENUM ('INDEPENDENT', 'SUPERVISED', 'PARTIAL', 'FULL', 'DECLINED', 'UNABLE', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "daily_report_status" AS ENUM ('DRAFT', 'FINALIZED', 'AMENDED');

-- CreateEnum
CREATE TYPE "daily_review_status" AS ENUM ('NOT_REVIEWED', 'REVIEW_REQUIRED', 'REVIEWED');

-- CreateEnum
CREATE TYPE "daily_category" AS ENUM ('VITALS', 'PERSONAL_CARE', 'NUTRITION', 'HYDRATION', 'ELIMINATION', 'MEDICATION', 'MOBILITY', 'SKIN', 'WELLBEING', 'SLEEP', 'SYMPTOMS', 'SAFETY', 'HANDOVER');

-- CreateEnum
CREATE TYPE "daily_shift" AS ENUM ('MORNING', 'AFTERNOON', 'EVENING', 'NIGHT');

-- CreateEnum
CREATE TYPE "daily_mark_status" AS ENUM ('DECLINED', 'NOT_APPLICABLE', 'REQUIRES_REVIEW');

-- CreateEnum
CREATE TYPE "daily_revision_type" AS ENUM ('INITIAL_FINALIZATION', 'ADMINISTRATIVE_AMENDMENT');

-- CreateEnum
CREATE TYPE "daily_request_status" AS ENUM ('OPEN', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "access_grant_status" AS ENUM ('PENDING', 'APPROVED', 'DENIED', 'REVOKED');

-- AlterTable
ALTER TABLE "care_records" ADD COLUMN     "assistance" "assistance_level";

-- CreateTable
CREATE TABLE "daily_resident_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference" VARCHAR(40) NOT NULL,
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "branch_id" UUID,
    "resident_id" UUID NOT NULL,
    "report_date" DATE NOT NULL,
    "timezone" VARCHAR(64) NOT NULL,
    "editable_until" TIMESTAMPTZ(3) NOT NULL,
    "status" "daily_report_status" NOT NULL DEFAULT 'DRAFT',
    "review_status" "daily_review_status" NOT NULL DEFAULT 'NOT_REVIEWED',
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "review_note" VARCHAR(1000),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "finalized_at" TIMESTAMPTZ(3),
    "current_revision" INTEGER NOT NULL DEFAULT 0,
    "completion_percent" INTEGER,
    "missed_count" INTEGER,
    "reminded_stage" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "daily_resident_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_report_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "report_id" UUID NOT NULL,
    "category" "daily_category" NOT NULL,
    "shift" "daily_shift" NOT NULL,
    "observed_at" TIMESTAMPTZ(3) NOT NULL,
    "data" JSONB NOT NULL,
    "note" VARCHAR(2000),
    "follow_up" VARCHAR(1000),
    "review_reason" VARCHAR(500),
    "corrects_id" UUID,
    "amendment_id" UUID,
    "recorded_by_id" UUID NOT NULL,
    "recorded_by_role" VARCHAR(32) NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_report_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_check_marks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "report_id" UUID NOT NULL,
    "check_key" VARCHAR(80) NOT NULL,
    "status" "daily_mark_status" NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_check_marks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_report_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "category" "daily_category" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "time" VARCHAR(5) NOT NULL,
    "weekdays" INTEGER[],
    "effective_from" DATE NOT NULL,
    "effective_until" DATE,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_report_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_report_revisions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "report_id" UUID NOT NULL,
    "revision_number" INTEGER NOT NULL,
    "type" "daily_revision_type" NOT NULL,
    "snapshot" JSONB NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_report_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_report_amendments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "report_id" UUID NOT NULL,
    "previous_revision" INTEGER NOT NULL,
    "new_revision" INTEGER NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "changes" JSONB NOT NULL,
    "amended_by_id" UUID NOT NULL,
    "amended_by_role" VARCHAR(32) NOT NULL,
    "amended_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_report_amendments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_correction_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "report_id" UUID NOT NULL,
    "category" "daily_category" NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "correction" VARCHAR(2000) NOT NULL,
    "status" "daily_request_status" NOT NULL DEFAULT 'OPEN',
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "resolution" VARCHAR(1000),
    "amendment_id" UUID,

    CONSTRAINT "daily_correction_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resident_access_grants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "status" "access_grant_status" NOT NULL DEFAULT 'PENDING',
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),

    CONSTRAINT "resident_access_grants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "daily_resident_reports_organization_id_report_date_idx" ON "daily_resident_reports"("organization_id", "report_date");

-- CreateIndex
CREATE INDEX "daily_resident_reports_facility_id_report_date_idx" ON "daily_resident_reports"("facility_id", "report_date");

-- CreateIndex
CREATE INDEX "daily_resident_reports_status_editable_until_idx" ON "daily_resident_reports"("status", "editable_until");

-- CreateIndex
CREATE UNIQUE INDEX "daily_resident_reports_resident_id_report_date_key" ON "daily_resident_reports"("resident_id", "report_date");

-- CreateIndex
CREATE UNIQUE INDEX "daily_resident_reports_organization_id_reference_key" ON "daily_resident_reports"("organization_id", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "daily_report_entries_corrects_id_key" ON "daily_report_entries"("corrects_id");

-- CreateIndex
CREATE INDEX "daily_report_entries_report_id_category_idx" ON "daily_report_entries"("report_id", "category");

-- CreateIndex
CREATE INDEX "daily_check_marks_report_id_idx" ON "daily_check_marks"("report_id");

-- CreateIndex
CREATE INDEX "daily_report_schedules_resident_id_idx" ON "daily_report_schedules"("resident_id");

-- CreateIndex
CREATE UNIQUE INDEX "daily_report_revisions_report_id_revision_number_key" ON "daily_report_revisions"("report_id", "revision_number");

-- CreateIndex
CREATE UNIQUE INDEX "daily_report_amendments_report_id_new_revision_key" ON "daily_report_amendments"("report_id", "new_revision");

-- CreateIndex
CREATE INDEX "daily_correction_requests_report_id_idx" ON "daily_correction_requests"("report_id");

-- CreateIndex
CREATE INDEX "daily_correction_requests_status_idx" ON "daily_correction_requests"("status");

-- CreateIndex
CREATE INDEX "resident_access_grants_organization_id_status_idx" ON "resident_access_grants"("organization_id", "status");

-- CreateIndex
CREATE INDEX "resident_access_grants_user_id_status_idx" ON "resident_access_grants"("user_id", "status");

-- AddForeignKey
ALTER TABLE "daily_resident_reports" ADD CONSTRAINT "daily_resident_reports_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_report_entries" ADD CONSTRAINT "daily_report_entries_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "daily_resident_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_report_entries" ADD CONSTRAINT "daily_report_entries_corrects_id_fkey" FOREIGN KEY ("corrects_id") REFERENCES "daily_report_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_check_marks" ADD CONSTRAINT "daily_check_marks_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "daily_resident_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_report_schedules" ADD CONSTRAINT "daily_report_schedules_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_report_revisions" ADD CONSTRAINT "daily_report_revisions_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "daily_resident_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_report_amendments" ADD CONSTRAINT "daily_report_amendments_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "daily_resident_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_correction_requests" ADD CONSTRAINT "daily_correction_requests_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "daily_resident_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resident_access_grants" ADD CONSTRAINT "resident_access_grants_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express.

ALTER TABLE "daily_resident_reports" ADD CONSTRAINT "daily_reports_state_check"
  CHECK (("status" = 'DRAFT') = ("finalized_at" IS NULL));

-- The day, its timezone and its deadline never move, and a locked report never reopens.
CREATE FUNCTION "protect_daily_report"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW."resident_id", NEW."report_date", NEW."timezone", NEW."editable_until",
         NEW."created_by_id", NEW."created_at")
     IS DISTINCT FROM
     ROW(OLD."resident_id", OLD."report_date", OLD."timezone", OLD."editable_until",
         OLD."created_by_id", OLD."created_at") THEN
    RAISE EXCEPTION 'The day and deadline of a report cannot change';
  END IF;
  IF OLD."status" <> 'DRAFT' AND NEW."status" = 'DRAFT' THEN
    RAISE EXCEPTION 'A finalized report cannot become a draft again';
  END IF;
  IF NEW."status" <> 'DRAFT' AND clock_timestamp() < NEW."editable_until" THEN
    RAISE EXCEPTION 'A report cannot be finalized before its day has ended';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "daily_reports_fixed" BEFORE UPDATE ON "daily_resident_reports"
  FOR EACH ROW EXECUTE FUNCTION "protect_daily_report"();
CREATE TRIGGER "daily_reports_keep" BEFORE DELETE ON "daily_resident_reports"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();

-- The deadline holds in the database as well: after it, only an amendment may add.
CREATE FUNCTION "check_daily_deadline"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE report RECORD;
BEGIN
  SELECT "status", "editable_until" INTO report
    FROM "daily_resident_reports" WHERE "id" = NEW."report_id" FOR SHARE;
  IF TG_TABLE_NAME = 'daily_report_entries' AND NEW."amendment_id" IS NOT NULL THEN
    IF report."status" = 'DRAFT' THEN
      RAISE EXCEPTION 'Only a finalized report is amended';
    END IF;
    RETURN NEW;
  END IF;
  IF report."status" <> 'DRAFT' OR clock_timestamp() >= report."editable_until" THEN
    RAISE EXCEPTION 'The report is locked';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "daily_entries_deadline" BEFORE INSERT ON "daily_report_entries"
  FOR EACH ROW EXECUTE FUNCTION "check_daily_deadline"();
CREATE TRIGGER "daily_marks_deadline" BEFORE INSERT ON "daily_check_marks"
  FOR EACH ROW EXECUTE FUNCTION "check_daily_deadline"();

CREATE TRIGGER "daily_entries_append_only" BEFORE UPDATE OR DELETE ON "daily_report_entries"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "daily_marks_append_only" BEFORE UPDATE OR DELETE ON "daily_check_marks"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "daily_revisions_append_only" BEFORE UPDATE OR DELETE ON "daily_report_revisions"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "daily_amendments_append_only" BEFORE UPDATE OR DELETE ON "daily_report_amendments"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "daily_requests_keep" BEFORE DELETE ON "daily_correction_requests"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "daily_schedules_keep" BEFORE DELETE ON "daily_report_schedules"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "access_grants_keep" BEFORE DELETE ON "resident_access_grants"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE UNIQUE INDEX "access_grants_one_pending_key"
  ON "resident_access_grants" ("user_id", "resident_id") WHERE "status" = 'PENDING';
ALTER TABLE "resident_access_grants" ADD CONSTRAINT "access_grants_second_person_check"
  CHECK ("decided_by_id" IS NULL OR "decided_by_id" <> "user_id");
