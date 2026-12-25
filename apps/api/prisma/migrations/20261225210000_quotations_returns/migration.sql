-- Purchase quotations and supplier returns. Additive only.

CREATE TABLE "purchase_quotations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "request_id" UUID NOT NULL,
  "supplier_id" UUID NOT NULL,
  "supplier_reference" VARCHAR(60) NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "valid_until" DATE,
  "note" VARCHAR(1000),
  "recorded_by_id" UUID NOT NULL,
  "chosen_by_id" UUID,
  "chosen_at" TIMESTAMPTZ(3),
  "chosen_reason" VARCHAR(500),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "purchase_quotations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchase_quotations_amount_check" CHECK ("amount" > 0)
);
CREATE UNIQUE INDEX "purchase_quotations_request_id_supplier_id_supplier_referen_key"
  ON "purchase_quotations" ("request_id", "supplier_id", "supplier_reference");
ALTER TABLE "purchase_quotations" ADD CONSTRAINT "purchase_quotations_request_id_fkey"
  FOREIGN KEY ("request_id") REFERENCES "purchase_requests" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_quotations" ADD CONSTRAINT "purchase_quotations_supplier_id_fkey"
  FOREIGN KEY ("supplier_id") REFERENCES "suppliers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "supplier_returns" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "order_id" UUID NOT NULL,
  "reference" VARCHAR(24) NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "supplier_reference" VARCHAR(60),
  "returned_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "supplier_returns_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "supplier_returns_order_id_idx" ON "supplier_returns" ("order_id");
ALTER TABLE "supplier_returns" ADD CONSTRAINT "supplier_returns_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "purchase_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "supplier_return_lines" (
  "return_id" UUID NOT NULL,
  "movement_id" UUID NOT NULL,
  "quantity" DECIMAL(14,2) NOT NULL,
  CONSTRAINT "supplier_return_lines_pkey" PRIMARY KEY ("return_id", "movement_id"),
  CONSTRAINT "supplier_return_lines_quantity_check" CHECK ("quantity" > 0)
);
CREATE INDEX "supplier_return_lines_movement_id_idx" ON "supplier_return_lines" ("movement_id");
ALTER TABLE "supplier_return_lines" ADD CONSTRAINT "supplier_return_lines_return_id_fkey"
  FOREIGN KEY ("return_id") REFERENCES "supplier_returns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_return_lines" ADD CONSTRAINT "supplier_return_lines_movement_id_fkey"
  FOREIGN KEY ("movement_id") REFERENCES "inventory_movements" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
