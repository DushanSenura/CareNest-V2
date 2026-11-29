ALTER TABLE "invoices" ADD COLUMN "balance" DECIMAL(14,2) NOT NULL DEFAULT 0;

-- The stored balance of an issued invoice matches its adjustments and applied money.
CREATE FUNCTION "check_invoice_balance"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target uuid;
  wrong boolean;
BEGIN
  IF TG_TABLE_NAME = 'invoices' THEN
    target := NEW."id";
  ELSE
    target := NEW."invoice_id";
  END IF;
  SELECT i."status" = 'ISSUED' AND (i."balance" < 0 OR i."balance" <>
      i."total"
      + COALESCE((SELECT SUM(CASE WHEN a."kind" = 'DEBIT' THEN a."amount" ELSE -a."amount" END)
                  FROM "financial_adjustments" a
                  WHERE a."invoice_id" = i."id" AND a."status" = 'APPROVED'), 0)
      - COALESCE((SELECT SUM(x."amount") FROM "payment_allocations" x
                  JOIN "payments" p ON p."id" = x."payment_id"
                  WHERE x."invoice_id" = i."id" AND p."status" = 'RECORDED'), 0))
    INTO wrong FROM "invoices" i WHERE i."id" = target;
  IF wrong THEN
    RAISE EXCEPTION 'The invoice balance does not match its records';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER "invoices_balance" AFTER INSERT OR UPDATE ON "invoices"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_invoice_balance"();
CREATE CONSTRAINT TRIGGER "payment_allocations_balance" AFTER INSERT ON "payment_allocations"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_invoice_balance"();
CREATE CONSTRAINT TRIGGER "financial_adjustments_balance" AFTER INSERT OR UPDATE ON "financial_adjustments"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_invoice_balance"();
