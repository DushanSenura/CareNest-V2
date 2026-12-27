ALTER TABLE "record_documents" ADD COLUMN "supplier_invoice_id" UUID;
CREATE INDEX "record_documents_supplier_invoice_id_idx" ON "record_documents"("supplier_invoice_id");
ALTER TABLE "record_documents" ADD CONSTRAINT "record_documents_supplier_invoice_id_fkey"
  FOREIGN KEY ("supplier_invoice_id") REFERENCES "supplier_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A document belongs to exactly one record. Existing rows already do.
ALTER TABLE "record_documents" DROP CONSTRAINT IF EXISTS "record_documents_owner_check";
ALTER TABLE "record_documents" ADD CONSTRAINT "record_documents_owner_check"
  CHECK (num_nonnulls("supplier_id", "asset_id", "expense_id", "supplier_invoice_id") = 1);
