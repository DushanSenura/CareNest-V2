-- CreateTable
CREATE TABLE "daily_entry_drafts" (
    "report_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "category" "daily_category" NOT NULL,
    "value" JSONB NOT NULL,
    "saved_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "daily_entry_drafts_pkey" PRIMARY KEY ("report_id","user_id","category")
);

-- AddForeignKey
ALTER TABLE "daily_entry_drafts" ADD CONSTRAINT "daily_entry_drafts_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "daily_resident_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

