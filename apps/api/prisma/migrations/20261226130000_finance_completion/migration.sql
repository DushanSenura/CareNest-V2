-- CreateEnum
CREATE TYPE "billable_source" AS ENUM ('TRIP', 'THERAPY_SESSION', 'CONSULTATION');

-- CreateEnum
CREATE TYPE "platform_invoice_status" AS ENUM ('ISSUED', 'PAID', 'VOID');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "charge_category" ADD VALUE 'NURSING';
ALTER TYPE "charge_category" ADD VALUE 'CONSULTATION';

-- AlterTable
ALTER TABLE "financial_adjustments" ADD COLUMN     "number" VARCHAR(24);

-- AlterTable
ALTER TABLE "invoice_lines" ADD COLUMN     "tax_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "tax_name" VARCHAR(60),
ADD COLUMN     "tax_percent" DECIMAL(5,2);

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "approved_at" TIMESTAMPTZ(3),
ADD COLUMN     "approved_by_id" UUID,
ADD COLUMN     "edited_by_id" UUID,
ADD COLUMN     "tax_total" DECIMAL(14,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "record_documents" ADD COLUMN     "expense_id" UUID;

-- AlterTable
ALTER TABLE "service_charges" ADD COLUMN     "tax_rate_id" UUID;

-- CreateTable
CREATE TABLE "tax_rates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "percent" DECIMAL(5,2) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "tax_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_settings" (
    "organization_id" UUID NOT NULL,
    "invoice_approval" BOOLEAN NOT NULL DEFAULT false,
    "room_tax_rate_id" UUID,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "finance_settings_pkey" PRIMARY KEY ("organization_id")
);

-- CreateTable
CREATE TABLE "invoice_sources" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invoice_id" UUID NOT NULL,
    "source_type" "billable_source" NOT NULL,
    "source_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "released_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_reminders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invoice_id" UUID NOT NULL,
    "sent_to" VARCHAR(254) NOT NULL,
    "balance" DECIMAL(14,2) NOT NULL,
    "sent_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_contacts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "relationship" VARCHAR(60),
    "email" VARCHAR(254),
    "phone" VARCHAR(40),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(3),

    CONSTRAINT "billing_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_agreements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "terms" VARCHAR(4000) NOT NULL,
    "signed_by" VARCHAR(160) NOT NULL,
    "signed_on" DATE NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_reason" VARCHAR(300),

    CONSTRAINT "billing_agreements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_invoices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "number" VARCHAR(24) NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "platform_invoice_status" NOT NULL DEFAULT 'ISSUED',
    "issued_on" DATE NOT NULL,
    "due_on" DATE NOT NULL,
    "void_reason" VARCHAR(300),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invoice_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "method" "payment_method" NOT NULL,
    "reference" VARCHAR(120),
    "received_on" DATE NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversed_at" TIMESTAMPTZ(3),
    "reversed_reason" VARCHAR(300),

    CONSTRAINT "platform_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tax_rates_organization_id_code_key" ON "tax_rates"("organization_id", "code");

-- CreateIndex
CREATE INDEX "invoice_sources_invoice_id_idx" ON "invoice_sources"("invoice_id");

-- CreateIndex
CREATE INDEX "invoice_sources_source_type_source_id_idx" ON "invoice_sources"("source_type", "source_id");

-- CreateIndex
CREATE INDEX "invoice_reminders_invoice_id_idx" ON "invoice_reminders"("invoice_id");

-- CreateIndex
CREATE INDEX "billing_contacts_resident_id_idx" ON "billing_contacts"("resident_id");

-- CreateIndex
CREATE INDEX "billing_agreements_resident_id_idx" ON "billing_agreements"("resident_id");

-- CreateIndex
CREATE UNIQUE INDEX "platform_invoices_organization_id_number_key" ON "platform_invoices"("organization_id", "number");

-- CreateIndex
CREATE INDEX "platform_payments_invoice_id_idx" ON "platform_payments"("invoice_id");

-- CreateIndex
CREATE INDEX "record_documents_expense_id_idx" ON "record_documents"("expense_id");

-- AddForeignKey
ALTER TABLE "service_charges" ADD CONSTRAINT "service_charges_tax_rate_id_fkey" FOREIGN KEY ("tax_rate_id") REFERENCES "tax_rates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_documents" ADD CONSTRAINT "record_documents_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_settings" ADD CONSTRAINT "finance_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_sources" ADD CONSTRAINT "invoice_sources_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_reminders" ADD CONSTRAINT "invoice_reminders_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_contacts" ADD CONSTRAINT "billing_contacts_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_agreements" ADD CONSTRAINT "billing_agreements_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_invoices" ADD CONSTRAINT "platform_invoices_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_invoices" ADD CONSTRAINT "platform_invoices_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_payments" ADD CONSTRAINT "platform_payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "platform_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TYPE "ledger_account" ADD VALUE 'TAX_PAYABLE';

ALTER TABLE "finance_settings" ADD CONSTRAINT "finance_settings_room_tax_rate_id_fkey" FOREIGN KEY ("room_tax_rate_id") REFERENCES "tax_rates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules Prisma cannot express.

ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_check" CHECK ("percent" > 0 AND "percent" <= 100);
ALTER TABLE "record_documents" DROP CONSTRAINT "record_documents_owner_check";
ALTER TABLE "record_documents" ADD CONSTRAINT "record_documents_owner_check"
  CHECK (num_nonnulls("supplier_id", "asset_id", "expense_id") = 1);
-- A source record is on one live invoice at a time.
CREATE UNIQUE INDEX "invoice_sources_once_key" ON "invoice_sources" ("source_type", "source_id")
  WHERE "released_at" IS NULL;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_approval_check"
  CHECK ("approved_by_id" IS NULL
    OR ("approved_by_id" <> "created_by_id" AND "approved_by_id" IS DISTINCT FROM "edited_by_id"));
ALTER TABLE "billing_agreements" ADD CONSTRAINT "billing_agreements_check"
  CHECK ("ends_on" IS NULL OR "ends_on" >= "starts_on");
ALTER TABLE "platform_invoices" ADD CONSTRAINT "platform_invoices_check"
  CHECK ("amount" > 0 AND "period_end" >= "period_start" AND "due_on" >= "issued_on");
CREATE UNIQUE INDEX "platform_invoices_one_per_period_key"
  ON "platform_invoices" ("organization_id", "period_start") WHERE "status" <> 'VOID';
ALTER TABLE "platform_payments" ADD CONSTRAINT "platform_payments_check" CHECK ("amount" > 0);
CREATE TRIGGER "platform_invoices_keep" BEFORE DELETE ON "platform_invoices"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "platform_payments_keep" BEFORE DELETE ON "platform_payments"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "invoice_sources_keep" BEFORE DELETE ON "invoice_sources"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "invoice_reminders_keep" BEFORE DELETE ON "invoice_reminders"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();

-- An issued invoice also keeps its tax and who approved it.
CREATE OR REPLACE FUNCTION "protect_issued_invoice"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" = 'VOID' THEN
    RAISE EXCEPTION 'A void invoice cannot change';
  END IF;
  IF OLD."status" = 'ISSUED' AND (
    NEW."status" = 'DRAFT'
    OR ROW(NEW."resident_id", NEW."facility_id", NEW."number", NEW."currency", NEW."total",
           NEW."tax_total", NEW."approved_by_id", NEW."issued_on", NEW."due_on",
           NEW."payer_name", NEW."recurring_month")
       IS DISTINCT FROM
       ROW(OLD."resident_id", OLD."facility_id", OLD."number", OLD."currency", OLD."total",
           OLD."tax_total", OLD."approved_by_id", OLD."issued_on", OLD."due_on",
           OLD."payer_name", OLD."recurring_month")
  ) THEN
    RAISE EXCEPTION 'An issued invoice cannot be rewritten';
  END IF;
  RETURN NEW;
END $$;
