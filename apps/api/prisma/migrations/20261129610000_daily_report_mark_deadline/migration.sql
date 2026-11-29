-- Check marks have no amendment column: it must be read only for entries.
CREATE OR REPLACE FUNCTION "check_daily_deadline"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE report RECORD;
BEGIN
  SELECT "status", "editable_until" INTO report
    FROM "daily_resident_reports" WHERE "id" = NEW."report_id" FOR SHARE;
  IF TG_TABLE_NAME = 'daily_report_entries' THEN
    IF NEW."amendment_id" IS NOT NULL THEN
      IF report."status" = 'DRAFT' THEN
        RAISE EXCEPTION 'Only a finalized report is amended';
      END IF;
      RETURN NEW;
    END IF;
  END IF;
  IF report."status" <> 'DRAFT' OR clock_timestamp() >= report."editable_until" THEN
    RAISE EXCEPTION 'The report is locked';
  END IF;
  RETURN NEW;
END $$;
