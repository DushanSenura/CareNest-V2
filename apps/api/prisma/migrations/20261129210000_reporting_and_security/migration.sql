-- CreateEnum
CREATE TYPE "report_format" AS ENUM ('CSV', 'XLSX', 'PDF');

-- CreateEnum
CREATE TYPE "report_schedule" AS ENUM ('NONE', 'DAILY', 'WEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "report_run_status" AS ENUM ('SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "access_review_status" AS ENUM ('OPEN', 'COMPLETED');

-- CreateEnum
CREATE TYPE "access_decision" AS ENUM ('PENDING', 'KEEP', 'REVOKE');

-- CreateEnum
CREATE TYPE "backup_status" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateTable
CREATE TABLE "saved_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "report_key" VARCHAR(60) NOT NULL,
    "days" INTEGER NOT NULL,
    "format" "report_format" NOT NULL,
    "schedule" "report_schedule" NOT NULL,
    "next_run_at" TIMESTAMPTZ(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "saved_report_id" UUID NOT NULL,
    "status" "report_run_status" NOT NULL,
    "ran_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "row_count" INTEGER,
    "file_name" VARCHAR(160),
    "storage_key" VARCHAR(200),
    "error" VARCHAR(200),

    CONSTRAINT "report_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID,
    "title" VARCHAR(160) NOT NULL,
    "due_on" DATE NOT NULL,
    "status" "access_review_status" NOT NULL DEFAULT 'OPEN',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_by_id" UUID,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "access_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_review_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "review_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "role_key" VARCHAR(32) NOT NULL,
    "place" VARCHAR(200) NOT NULL,
    "last_login_at" TIMESTAMPTZ(3),
    "decision" "access_decision" NOT NULL DEFAULT 'PENDING',
    "note" VARCHAR(500),
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),

    CONSTRAINT "access_review_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_acknowledgements" (
    "audit_id" UUID NOT NULL,
    "note" VARCHAR(500) NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_acknowledgements_pkey" PRIMARY KEY ("audit_id")
);

-- CreateTable
CREATE TABLE "backup_jobs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "status" "backup_status" NOT NULL DEFAULT 'RUNNING',
    "file_name" VARCHAR(160) NOT NULL,
    "size_bytes" BIGINT,
    "sha256" CHAR(64),
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),
    "verified_at" TIMESTAMPTZ(3),
    "verify_result" VARCHAR(200),
    "error" VARCHAR(300),

    CONSTRAINT "backup_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_reports_user_id_idx" ON "saved_reports"("user_id");

-- CreateIndex
CREATE INDEX "saved_reports_active_next_run_at_idx" ON "saved_reports"("active", "next_run_at");

-- CreateIndex
CREATE UNIQUE INDEX "report_runs_storage_key_key" ON "report_runs"("storage_key");

-- CreateIndex
CREATE INDEX "report_runs_saved_report_id_ran_at_idx" ON "report_runs"("saved_report_id", "ran_at");

-- CreateIndex
CREATE INDEX "access_reviews_organization_id_status_idx" ON "access_reviews"("organization_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "access_review_items_review_id_assignment_id_key" ON "access_review_items"("review_id", "assignment_id");

-- CreateIndex
CREATE INDEX "backup_jobs_started_at_idx" ON "backup_jobs"("started_at");

-- AddForeignKey
ALTER TABLE "report_runs" ADD CONSTRAINT "report_runs_saved_report_id_fkey" FOREIGN KEY ("saved_report_id") REFERENCES "saved_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_review_items" ADD CONSTRAINT "access_review_items_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "access_reviews"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules Prisma cannot express.

ALTER TABLE "saved_reports" ADD CONSTRAINT "saved_reports_days_check"
  CHECK ("days" BETWEEN 1 AND 366);
ALTER TABLE "access_review_items" ADD CONSTRAINT "access_review_items_own_check"
  CHECK ("decided_by_id" IS NULL OR "decided_by_id" <> "user_id");

-- A recorded decision stands. A later review can decide differently.
CREATE FUNCTION "protect_access_decision"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."decision" <> 'PENDING' THEN
    RAISE EXCEPTION 'A recorded access decision cannot change';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "access_review_items_fixed" BEFORE UPDATE ON "access_review_items"
  FOR EACH ROW EXECUTE FUNCTION "protect_access_decision"();

CREATE TRIGGER "access_reviews_keep" BEFORE DELETE ON "access_reviews"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "access_review_items_keep" BEFORE DELETE ON "access_review_items"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "report_runs_append_only" BEFORE UPDATE OR DELETE ON "report_runs"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "security_acknowledgements_append_only" BEFORE UPDATE OR DELETE ON "security_acknowledgements"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
