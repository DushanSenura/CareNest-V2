-- CreateEnum
CREATE TYPE "charge_category" AS ENUM ('ADMISSION', 'ACCOMMODATION', 'RESIDENCE', 'CARE', 'MEDICATION', 'THERAPY', 'MEAL', 'TRANSPORT', 'OTHER');

-- CreateEnum
CREATE TYPE "invoice_status" AS ENUM ('DRAFT', 'ISSUED', 'VOID');

-- CreateEnum
CREATE TYPE "adjustment_kind" AS ENUM ('CREDIT', 'DEBIT', 'WRITE_OFF');

-- CreateEnum
CREATE TYPE "approval_status" AS ENUM ('PROPOSED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "payment_method" AS ENUM ('CASH', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'ONLINE', 'OTHER');

-- CreateEnum
CREATE TYPE "payment_status" AS ENUM ('RECORDED', 'REVERSED');

-- CreateEnum
CREATE TYPE "refund_status" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'PAID');

-- CreateEnum
CREATE TYPE "payable_status" AS ENUM ('RECORDED', 'APPROVED', 'VOID');

-- CreateEnum
CREATE TYPE "expense_category" AS ENUM ('UTILITIES', 'FOOD', 'MEDICAL_SUPPLIES', 'MAINTENANCE', 'TRANSPORT', 'OFFICE', 'PROFESSIONAL', 'OTHER');

-- CreateEnum
CREATE TYPE "expense_status" AS ENUM ('RECORDED', 'APPROVED', 'REJECTED', 'PAID');

-- CreateEnum
CREATE TYPE "ledger_account" AS ENUM ('CASH', 'RECEIVABLE', 'REVENUE', 'BAD_DEBT', 'PAYABLE', 'EXPENSE', 'PAYROLL_EXPENSE', 'PAYROLL_DEDUCTIONS');

-- CreateEnum
CREATE TYPE "journal_kind" AS ENUM ('INVOICE', 'INVOICE_VOID', 'ADJUSTMENT', 'PAYMENT', 'PAYMENT_REVERSAL', 'REFUND', 'SUPPLIER_INVOICE', 'SUPPLIER_INVOICE_VOID', 'SUPPLIER_PAYMENT', 'EXPENSE', 'PAYROLL');

-- CreateEnum
CREATE TYPE "transaction_status" AS ENUM ('INITIATED', 'SUCCEEDED', 'FAILED');

-- CreateTable
CREATE TABLE "service_charges" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "category" "charge_category" NOT NULL,
    "unit_amount" DECIMAL(14,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "service_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "billing_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_plan_lines" (
    "plan_id" UUID NOT NULL,
    "charge_id" UUID NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "billing_plan_lines_pkey" PRIMARY KEY ("plan_id","charge_id")
);

-- CreateTable
CREATE TABLE "billing_profiles" (
    "resident_id" UUID NOT NULL,
    "plan_id" UUID,
    "currency" CHAR(3) NOT NULL,
    "payer_name" VARCHAR(160) NOT NULL,
    "payer_email" VARCHAR(254),
    "payer_address" VARCHAR(300),
    "charge_room" BOOLEAN NOT NULL DEFAULT false,
    "discount_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "discount_note" VARCHAR(300),
    "due_days" INTEGER NOT NULL DEFAULT 14,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "billing_profiles_pkey" PRIMARY KEY ("resident_id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "number" VARCHAR(24),
    "status" "invoice_status" NOT NULL DEFAULT 'DRAFT',
    "currency" CHAR(3) NOT NULL,
    "recurring_month" DATE,
    "payer_name" VARCHAR(160) NOT NULL,
    "payer_address" VARCHAR(300),
    "note" VARCHAR(1000),
    "issued_on" DATE,
    "due_on" DATE,
    "due_days" INTEGER NOT NULL DEFAULT 14,
    "total" DECIMAL(14,2) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "issued_by_id" UUID,
    "voided_by_id" UUID,
    "void_reason" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invoice_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" VARCHAR(200) NOT NULL,
    "category" "charge_category" NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL,
    "unit_amount" DECIMAL(14,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_adjustments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invoice_id" UUID NOT NULL,
    "kind" "adjustment_kind" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "status" "approval_status" NOT NULL DEFAULT 'PROPOSED',
    "proposed_by_id" UUID NOT NULL,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "receipt_number" VARCHAR(24) NOT NULL,
    "method" "payment_method" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "received_on" DATE NOT NULL,
    "reference" VARCHAR(80),
    "payer_name" VARCHAR(160) NOT NULL,
    "note" VARCHAR(500),
    "status" "payment_status" NOT NULL DEFAULT 'RECORDED',
    "recorded_by_id" UUID,
    "reversed_by_id" UUID,
    "reversed_at" TIMESTAMPTZ(3),
    "reversal_reason" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "payment_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reason" VARCHAR(500),
    "user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "payment_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "status" "refund_status" NOT NULL DEFAULT 'REQUESTED',
    "requested_by_id" UUID NOT NULL,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "method" "payment_method",
    "reference" VARCHAR(80),
    "paid_by_id" UUID,
    "paid_on" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_invoices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "order_id" UUID,
    "number" VARCHAR(60) NOT NULL,
    "invoiced_on" DATE NOT NULL,
    "due_on" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "note" VARCHAR(500),
    "status" "payable_status" NOT NULL DEFAULT 'RECORDED',
    "recorded_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "approval_note" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invoice_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "method" "payment_method" NOT NULL,
    "reference" VARCHAR(80),
    "paid_on" DATE NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "reference" VARCHAR(24) NOT NULL,
    "category" "expense_category" NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "payee" VARCHAR(160) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "spent_on" DATE NOT NULL,
    "status" "expense_status" NOT NULL DEFAULT 'RECORDED',
    "recorded_by_id" UUID NOT NULL,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" VARCHAR(500),
    "method" "payment_method",
    "payment_ref" VARCHAR(80),
    "paid_by_id" UUID,
    "paid_on" DATE,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID,
    "kind" "journal_kind" NOT NULL,
    "source_id" UUID NOT NULL,
    "occurred_on" DATE NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "memo" VARCHAR(200) NOT NULL,
    "user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "journal_id" UUID NOT NULL,
    "account" "ledger_account" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "journal_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "reference" VARCHAR(80) NOT NULL,
    "statement_date" DATE NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "statement_amount" DECIMAL(14,2) NOT NULL,
    "matched_amount" DECIMAL(14,2) NOT NULL,
    "note" VARCHAR(500),
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reconciliations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_items" (
    "journal_id" UUID NOT NULL,
    "reconciliation_id" UUID NOT NULL,

    CONSTRAINT "reconciliation_items_pkey" PRIMARY KEY ("journal_id")
);

-- CreateTable
CREATE TABLE "payment_transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "provider" VARCHAR(32) NOT NULL,
    "provider_reference" VARCHAR(120) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "transaction_status" NOT NULL DEFAULT 'INITIATED',
    "payment_id" UUID,
    "failure_reason" VARCHAR(300),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "payment_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_events" (
    "provider" VARCHAR(32) NOT NULL,
    "event_id" VARCHAR(120) NOT NULL,
    "outcome" VARCHAR(60) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("provider","event_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "service_charges_organization_id_code_key" ON "service_charges"("organization_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "billing_plans_organization_id_name_key" ON "billing_plans"("organization_id", "name");

-- CreateIndex
CREATE INDEX "invoices_facility_id_status_due_on_idx" ON "invoices"("facility_id", "status", "due_on");

-- CreateIndex
CREATE INDEX "invoices_resident_id_idx" ON "invoices"("resident_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_organization_id_number_key" ON "invoices"("organization_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_lines_invoice_id_position_key" ON "invoice_lines"("invoice_id", "position");

-- CreateIndex
CREATE INDEX "financial_adjustments_invoice_id_idx" ON "financial_adjustments"("invoice_id");

-- CreateIndex
CREATE INDEX "payments_facility_id_received_on_idx" ON "payments"("facility_id", "received_on");

-- CreateIndex
CREATE INDEX "payments_resident_id_idx" ON "payments"("resident_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_organization_id_receipt_number_key" ON "payments"("organization_id", "receipt_number");

-- CreateIndex
CREATE INDEX "payment_allocations_payment_id_idx" ON "payment_allocations"("payment_id");

-- CreateIndex
CREATE INDEX "payment_allocations_invoice_id_idx" ON "payment_allocations"("invoice_id");

-- CreateIndex
CREATE INDEX "refunds_payment_id_idx" ON "refunds"("payment_id");

-- CreateIndex
CREATE INDEX "supplier_invoices_facility_id_status_due_on_idx" ON "supplier_invoices"("facility_id", "status", "due_on");

-- CreateIndex
CREATE INDEX "supplier_payments_invoice_id_idx" ON "supplier_payments"("invoice_id");

-- CreateIndex
CREATE INDEX "expenses_facility_id_status_spent_on_idx" ON "expenses"("facility_id", "status", "spent_on");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_organization_id_reference_key" ON "expenses"("organization_id", "reference");

-- CreateIndex
CREATE INDEX "journals_organization_id_occurred_on_idx" ON "journals"("organization_id", "occurred_on");

-- CreateIndex
CREATE UNIQUE INDEX "journals_kind_source_id_key" ON "journals"("kind", "source_id");

-- CreateIndex
CREATE INDEX "journal_lines_journal_id_idx" ON "journal_lines"("journal_id");

-- CreateIndex
CREATE UNIQUE INDEX "reconciliations_organization_id_reference_key" ON "reconciliations"("organization_id", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "payment_transactions_payment_id_key" ON "payment_transactions"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_transactions_provider_provider_reference_key" ON "payment_transactions"("provider", "provider_reference");

-- AddForeignKey
ALTER TABLE "service_charges" ADD CONSTRAINT "service_charges_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_plans" ADD CONSTRAINT "billing_plans_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_plan_lines" ADD CONSTRAINT "billing_plan_lines_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "billing_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_plan_lines" ADD CONSTRAINT "billing_plan_lines_charge_id_fkey" FOREIGN KEY ("charge_id") REFERENCES "service_charges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_profiles" ADD CONSTRAINT "billing_profiles_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_profiles" ADD CONSTRAINT "billing_profiles_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "billing_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_adjustments" ADD CONSTRAINT "financial_adjustments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "supplier_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journals" ADD CONSTRAINT "journals_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reconciliation_items" ADD CONSTRAINT "reconciliation_items_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reconciliation_items" ADD CONSTRAINT "reconciliation_items_reconciliation_id_fkey" FOREIGN KEY ("reconciliation_id") REFERENCES "reconciliations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules Prisma cannot express.

ALTER TABLE "service_charges" ADD CONSTRAINT "service_charges_check" CHECK ("unit_amount" > 0);
ALTER TABLE "billing_plan_lines" ADD CONSTRAINT "billing_plan_lines_check" CHECK ("quantity" > 0);
ALTER TABLE "billing_profiles" ADD CONSTRAINT "billing_profiles_check"
  CHECK ("discount_percent" BETWEEN 0 AND 100 AND "due_days" BETWEEN 0 AND 365);
-- One live recurring invoice per resident and month.
CREATE UNIQUE INDEX "invoices_one_recurring_key" ON "invoices" ("resident_id", "recurring_month")
  WHERE "status" <> 'VOID' AND "recurring_month" IS NOT NULL;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_check" CHECK (
  "total" >= 0
  AND ("status" <> 'ISSUED' OR ("number" IS NOT NULL AND "issued_on" IS NOT NULL AND "due_on" IS NOT NULL))
);
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_check" CHECK ("quantity" > 0);
ALTER TABLE "financial_adjustments" ADD CONSTRAINT "financial_adjustments_check" CHECK (
  "amount" > 0 AND ("status" <> 'APPROVED' OR "decided_by_id" <> "proposed_by_id")
);
ALTER TABLE "payments" ADD CONSTRAINT "payments_check" CHECK ("amount" > 0);
-- The same bank, cheque, card or gateway reference is recorded once.
CREATE UNIQUE INDEX "payments_reference_once_key" ON "payments" ("organization_id", "method", "reference")
  WHERE "status" = 'RECORDED' AND "reference" IS NOT NULL;
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_check" CHECK ("amount" <> 0);
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_check" CHECK (
  "amount" > 0 AND ("status" NOT IN ('APPROVED', 'PAID') OR "decided_by_id" <> "requested_by_id")
);
CREATE UNIQUE INDEX "supplier_invoices_number_once_key"
  ON "supplier_invoices" ("supplier_id", "number") WHERE "status" <> 'VOID';
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_check" CHECK (
  "amount" > 0 AND ("approved_by_id" IS NULL OR "approved_by_id" <> "recorded_by_id")
);
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_check" CHECK ("amount" > 0);
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_check" CHECK (
  "amount" > 0 AND ("status" NOT IN ('APPROVED', 'PAID') OR "decided_by_id" <> "recorded_by_id")
);

-- An issued invoice keeps what it said. Only its voiding may change it.
CREATE FUNCTION "protect_issued_invoice"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" = 'VOID' THEN
    RAISE EXCEPTION 'A void invoice cannot change';
  END IF;
  IF OLD."status" = 'ISSUED' AND (
    NEW."status" = 'DRAFT'
    OR ROW(NEW."resident_id", NEW."facility_id", NEW."number", NEW."currency", NEW."total",
           NEW."issued_on", NEW."due_on", NEW."payer_name", NEW."recurring_month")
       IS DISTINCT FROM
       ROW(OLD."resident_id", OLD."facility_id", OLD."number", OLD."currency", OLD."total",
           OLD."issued_on", OLD."due_on", OLD."payer_name", OLD."recurring_month")
  ) THEN
    RAISE EXCEPTION 'An issued invoice cannot be rewritten';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "invoices_fixed" BEFORE UPDATE ON "invoices"
  FOR EACH ROW EXECUTE FUNCTION "protect_issued_invoice"();

CREATE FUNCTION "protect_invoice_lines"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target := OLD."invoice_id";
  ELSE
    target := NEW."invoice_id";
  END IF;
  IF (SELECT "status" FROM "invoices" WHERE "id" = target) <> 'DRAFT' THEN
    RAISE EXCEPTION 'Lines change only while the invoice is a draft';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "invoice_lines_draft_only" BEFORE INSERT OR UPDATE OR DELETE ON "invoice_lines"
  FOR EACH ROW EXECUTE FUNCTION "protect_invoice_lines"();

-- Money is never applied beyond what was received, nor beyond what is owed.
CREATE FUNCTION "check_allocation_limits"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  applied numeric;
  refunded numeric;
  owed numeric;
  paid numeric;
BEGIN
  SELECT COALESCE(SUM("amount"), 0) INTO applied
    FROM "payment_allocations" WHERE "payment_id" = NEW."payment_id";
  SELECT COALESCE(SUM("amount"), 0) INTO refunded
    FROM "refunds" WHERE "payment_id" = NEW."payment_id" AND "status" <> 'REJECTED';
  IF applied < 0 OR applied + refunded >
     (SELECT "amount" FROM "payments" WHERE "id" = NEW."payment_id") THEN
    RAISE EXCEPTION 'Allocations and refunds exceed the payment';
  END IF;
  IF TG_TABLE_NAME = 'payment_allocations' THEN
    SELECT i."total" + COALESCE((
             SELECT SUM(CASE WHEN a."kind" = 'DEBIT' THEN a."amount" ELSE -a."amount" END)
             FROM "financial_adjustments" a
             WHERE a."invoice_id" = i."id" AND a."status" = 'APPROVED'), 0)
      INTO owed FROM "invoices" i WHERE i."id" = NEW."invoice_id";
    SELECT COALESCE(SUM(x."amount"), 0) INTO paid
      FROM "payment_allocations" x JOIN "payments" p ON p."id" = x."payment_id"
      WHERE x."invoice_id" = NEW."invoice_id" AND p."status" = 'RECORDED';
    IF paid < 0 OR paid > owed THEN
      RAISE EXCEPTION 'Allocations exceed the invoice';
    END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER "payment_allocations_limits" AFTER INSERT ON "payment_allocations"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_allocation_limits"();
CREATE CONSTRAINT TRIGGER "refunds_limits" AFTER INSERT OR UPDATE ON "refunds"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_allocation_limits"();

-- Every journal entry balances.
CREATE FUNCTION "check_journal_balance"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target uuid;
BEGIN
  IF TG_TABLE_NAME = 'journals' THEN
    target := NEW."id";
  ELSE
    target := NEW."journal_id";
  END IF;
  IF (SELECT COUNT(*) < 2 OR SUM("amount") <> 0 FROM "journal_lines" WHERE "journal_id" = target) THEN
    RAISE EXCEPTION 'A journal entry must have lines that balance';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER "journals_balance" AFTER INSERT ON "journals"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_journal_balance"();
CREATE CONSTRAINT TRIGGER "journal_lines_balance" AFTER INSERT ON "journal_lines"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_journal_balance"();

CREATE TRIGGER "journals_append_only" BEFORE UPDATE OR DELETE ON "journals"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "journal_lines_append_only" BEFORE UPDATE OR DELETE ON "journal_lines"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "payment_allocations_append_only" BEFORE UPDATE OR DELETE ON "payment_allocations"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "supplier_payments_append_only" BEFORE UPDATE OR DELETE ON "supplier_payments"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "reconciliations_append_only" BEFORE UPDATE OR DELETE ON "reconciliations"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "reconciliation_items_append_only" BEFORE UPDATE OR DELETE ON "reconciliation_items"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "webhook_events_append_only" BEFORE UPDATE OR DELETE ON "webhook_events"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "invoices_keep" BEFORE DELETE ON "invoices"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "financial_adjustments_keep" BEFORE DELETE ON "financial_adjustments"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "payments_keep" BEFORE DELETE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "refunds_keep" BEFORE DELETE ON "refunds"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "supplier_invoices_keep" BEFORE DELETE ON "supplier_invoices"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "expenses_keep" BEFORE DELETE ON "expenses"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "payment_transactions_keep" BEFORE DELETE ON "payment_transactions"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
