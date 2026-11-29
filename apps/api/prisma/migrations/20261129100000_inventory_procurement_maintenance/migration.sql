-- CreateEnum
CREATE TYPE "location_kind" AS ENUM ('WAREHOUSE', 'STORE');

-- CreateEnum
CREATE TYPE "inventory_movement_kind" AS ENUM ('OPENING', 'RECEIVED', 'ISSUED', 'RETURNED', 'TRANSFER_OUT', 'TRANSFER_IN', 'ADJUSTMENT', 'COUNT', 'SUPPLIER_RETURN');

-- CreateEnum
CREATE TYPE "stock_count_status" AS ENUM ('OPEN', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "purchase_request_status" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED', 'ORDERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "purchase_order_status" AS ENUM ('DRAFT', 'APPROVED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "asset_category" AS ENUM ('MEDICAL_EQUIPMENT', 'MOBILITY', 'FURNITURE', 'APPLIANCE', 'IT', 'BUILDING_SYSTEM', 'SAFETY', 'OTHER');

-- CreateEnum
CREATE TYPE "asset_condition" AS ENUM ('GOOD', 'FAIR', 'POOR', 'OUT_OF_ORDER');

-- CreateEnum
CREATE TYPE "maintenance_priority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "maintenance_request_status" AS ENUM ('OPEN', 'ACCEPTED', 'DECLINED', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "work_order_kind" AS ENUM ('REPAIR', 'PREVENTIVE', 'INSPECTION', 'SERVICE');

-- CreateEnum
CREATE TYPE "work_order_status" AS ENUM ('OPEN', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'VERIFIED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "check_result" AS ENUM ('PASS', 'FAIL', 'NOT_APPLICABLE');

-- CreateTable
CREATE TABLE "inventory_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "sku" VARCHAR(40) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "category" VARCHAR(80) NOT NULL,
    "unit" VARCHAR(30) NOT NULL,
    "barcode" VARCHAR(64),
    "purchase_unit" VARCHAR(30),
    "units_per_purchase" DECIMAL(12,2) NOT NULL DEFAULT 1,
    "tracks_expiry" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_locations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "kind" "location_kind" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "stock_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reorder_levels" (
    "item_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "level" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "reorder_levels_pkey" PRIMARY KEY ("item_id","facility_id")
);

-- CreateTable
CREATE TABLE "stock_lots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "item_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "batch_number" VARCHAR(60) NOT NULL DEFAULT '',
    "expires_on" DATE,
    "quantity" DECIMAL(14,2) NOT NULL,
    "unit_cost" DECIMAL(14,4) NOT NULL,

    CONSTRAINT "stock_lots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "lot_id" UUID NOT NULL,
    "kind" "inventory_movement_kind" NOT NULL,
    "quantity" DECIMAL(14,2) NOT NULL,
    "balance_after" DECIMAL(14,2) NOT NULL,
    "unit_cost" DECIMAL(14,4) NOT NULL,
    "reason" VARCHAR(500),
    "reference" VARCHAR(60),
    "goods_receipt_id" UUID,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_counts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "location_id" UUID NOT NULL,
    "status" "stock_count_status" NOT NULL DEFAULT 'OPEN',
    "note" VARCHAR(500),
    "started_by_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "stock_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_count_lines" (
    "count_id" UUID NOT NULL,
    "lot_id" UUID NOT NULL,
    "expected" DECIMAL(14,2) NOT NULL,
    "counted" DECIMAL(14,2),

    CONSTRAINT "stock_count_lines_pkey" PRIMARY KEY ("count_id","lot_id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "contact_name" VARCHAR(120),
    "email" VARCHAR(254),
    "phone" VARCHAR(32),
    "address" VARCHAR(300),
    "note" VARCHAR(1000),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "reference" VARCHAR(24) NOT NULL,
    "justification" VARCHAR(1000) NOT NULL,
    "needed_by" DATE,
    "status" "purchase_request_status" NOT NULL DEFAULT 'SUBMITTED',
    "requested_by_id" UUID NOT NULL,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_request_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "request_id" UUID NOT NULL,
    "item_id" UUID,
    "description" VARCHAR(200) NOT NULL,
    "quantity" DECIMAL(14,2) NOT NULL,
    "estimated_cost" DECIMAL(14,2),

    CONSTRAINT "purchase_request_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "reference" VARCHAR(24) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "request_id" UUID,
    "currency" CHAR(3) NOT NULL,
    "expected_on" DATE,
    "note" VARCHAR(1000),
    "status" "purchase_order_status" NOT NULL DEFAULT 'DRAFT',
    "created_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "close_reason" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "item_id" UUID,
    "description" VARCHAR(200) NOT NULL,
    "quantity" DECIMAL(14,2) NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "received" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "purchase_order_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_receipts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "reference" VARCHAR(24) NOT NULL,
    "delivery_note" VARCHAR(60) NOT NULL,
    "received_by_id" UUID NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "goods_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_receipt_lines" (
    "receipt_id" UUID NOT NULL,
    "order_line_id" UUID NOT NULL,
    "quantity" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "goods_receipt_lines_pkey" PRIMARY KEY ("receipt_id","order_line_id")
);

-- CreateTable
CREATE TABLE "assets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "tag" VARCHAR(40) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "category" "asset_category" NOT NULL,
    "serial_number" VARCHAR(80),
    "room_id" UUID,
    "location" VARCHAR(160),
    "supplier_id" UUID,
    "purchased_on" DATE,
    "purchase_cost" DECIMAL(14,2),
    "currency" CHAR(3),
    "warranty_expires_on" DATE,
    "condition" "asset_condition" NOT NULL DEFAULT 'GOOD',
    "retired_on" DATE,
    "note" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "kind" VARCHAR(24) NOT NULL,
    "note" VARCHAR(1000) NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "reference" VARCHAR(24) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "priority" "maintenance_priority" NOT NULL,
    "room_id" UUID,
    "asset_id" UUID,
    "status" "maintenance_request_status" NOT NULL DEFAULT 'OPEN',
    "requested_by_id" UUID NOT NULL,
    "decision_note" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contractors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "trade" VARCHAR(80) NOT NULL,
    "phone" VARCHAR(32),
    "email" VARCHAR(254),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "contractors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "kind" "work_order_kind" NOT NULL,
    "room_id" UUID,
    "asset_id" UUID,
    "every_days" INTEGER NOT NULL,
    "next_due_on" DATE NOT NULL,
    "checklist" VARCHAR(200)[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "maintenance_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "reference" VARCHAR(24) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "kind" "work_order_kind" NOT NULL,
    "priority" "maintenance_priority" NOT NULL,
    "request_id" UUID,
    "schedule_id" UUID,
    "room_id" UUID,
    "asset_id" UUID,
    "assignee_id" UUID,
    "contractor_id" UUID,
    "due_on" DATE NOT NULL,
    "takes_room_out" BOOLEAN NOT NULL DEFAULT false,
    "status" "work_order_status" NOT NULL DEFAULT 'OPEN',
    "outcome" VARCHAR(2000),
    "completed_by_id" UUID,
    "completed_at" TIMESTAMPTZ(3),
    "verified_by_id" UUID,
    "verified_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_checks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "label" VARCHAR(200) NOT NULL,
    "result" "check_result",
    "note" VARCHAR(500),

    CONSTRAINT "work_order_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_costs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "description" VARCHAR(200) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_order_costs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "status" "work_order_status" NOT NULL,
    "note" VARCHAR(2000),
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_order_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_organization_id_sku_key" ON "inventory_items"("organization_id", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_organization_id_barcode_key" ON "inventory_items"("organization_id", "barcode");

-- CreateIndex
CREATE UNIQUE INDEX "stock_locations_facility_id_name_key" ON "stock_locations"("facility_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "stock_lots_item_id_location_id_batch_number_key" ON "stock_lots"("item_id", "location_id", "batch_number");

-- CreateIndex
CREATE INDEX "inventory_movements_lot_id_created_at_idx" ON "inventory_movements"("lot_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_counts_location_id_status_idx" ON "stock_counts"("location_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_organization_id_name_key" ON "suppliers"("organization_id", "name");

-- CreateIndex
CREATE INDEX "purchase_requests_facility_id_status_idx" ON "purchase_requests"("facility_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_requests_organization_id_reference_key" ON "purchase_requests"("organization_id", "reference");

-- CreateIndex
CREATE INDEX "purchase_request_lines_request_id_idx" ON "purchase_request_lines"("request_id");

-- CreateIndex
CREATE INDEX "purchase_orders_facility_id_status_idx" ON "purchase_orders"("facility_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_organization_id_reference_key" ON "purchase_orders"("organization_id", "reference");

-- CreateIndex
CREATE INDEX "purchase_order_lines_order_id_idx" ON "purchase_order_lines"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "goods_receipts_order_id_delivery_note_key" ON "goods_receipts"("order_id", "delivery_note");

-- CreateIndex
CREATE INDEX "assets_facility_id_retired_on_idx" ON "assets"("facility_id", "retired_on");

-- CreateIndex
CREATE UNIQUE INDEX "assets_organization_id_tag_key" ON "assets"("organization_id", "tag");

-- CreateIndex
CREATE INDEX "asset_events_asset_id_created_at_idx" ON "asset_events"("asset_id", "created_at");

-- CreateIndex
CREATE INDEX "maintenance_requests_facility_id_status_idx" ON "maintenance_requests"("facility_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_requests_organization_id_reference_key" ON "maintenance_requests"("organization_id", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "contractors_organization_id_name_key" ON "contractors"("organization_id", "name");

-- CreateIndex
CREATE INDEX "maintenance_schedules_facility_id_active_next_due_on_idx" ON "maintenance_schedules"("facility_id", "active", "next_due_on");

-- CreateIndex
CREATE INDEX "work_orders_facility_id_status_due_on_idx" ON "work_orders"("facility_id", "status", "due_on");

-- CreateIndex
CREATE UNIQUE INDEX "work_orders_organization_id_reference_key" ON "work_orders"("organization_id", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "work_order_checks_order_id_position_key" ON "work_order_checks"("order_id", "position");

-- CreateIndex
CREATE INDEX "work_order_costs_order_id_idx" ON "work_order_costs"("order_id");

-- CreateIndex
CREATE INDEX "work_order_events_order_id_created_at_idx" ON "work_order_events"("order_id", "created_at");

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_locations" ADD CONSTRAINT "stock_locations_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reorder_levels" ADD CONSTRAINT "reorder_levels_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reorder_levels" ADD CONSTRAINT "reorder_levels_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_lots" ADD CONSTRAINT "stock_lots_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_lots" ADD CONSTRAINT "stock_lots_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "stock_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "stock_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_goods_receipt_id_fkey" FOREIGN KEY ("goods_receipt_id") REFERENCES "goods_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "stock_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_lines" ADD CONSTRAINT "stock_count_lines_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "stock_counts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_lines" ADD CONSTRAINT "stock_count_lines_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "stock_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_request_lines" ADD CONSTRAINT "purchase_request_lines_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "purchase_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "purchase_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "goods_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "purchase_order_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_events" ADD CONSTRAINT "asset_events_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contractors" ADD CONSTRAINT "contractors_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_organization_id_facility_id_fkey" FOREIGN KEY ("organization_id", "facility_id") REFERENCES "facilities"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "maintenance_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "maintenance_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_contractor_id_fkey" FOREIGN KEY ("contractor_id") REFERENCES "contractors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_checks" ADD CONSTRAINT "work_order_checks_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "work_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_costs" ADD CONSTRAINT "work_order_costs_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "work_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_events" ADD CONSTRAINT "work_order_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "work_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules Prisma cannot express.

ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_conversion_check"
  CHECK ("units_per_purchase" > 0);
ALTER TABLE "reorder_levels" ADD CONSTRAINT "reorder_levels_check" CHECK ("level" >= 0);
ALTER TABLE "stock_lots" ADD CONSTRAINT "stock_lots_check"
  CHECK ("quantity" >= 0 AND "unit_cost" >= 0);
ALTER TABLE "stock_count_lines" ADD CONSTRAINT "stock_count_lines_check"
  CHECK ("counted" IS NULL OR "counted" >= 0);
CREATE UNIQUE INDEX "stock_counts_one_open_key" ON "stock_counts" ("location_id")
  WHERE "status" = 'OPEN';

-- Each stock balance equals the sum of its movements when the transaction commits.
CREATE FUNCTION "check_inventory_ledger"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target uuid;
BEGIN
  IF TG_TABLE_NAME = 'stock_lots' THEN
    target := NEW."id";
  ELSE
    target := NEW."lot_id";
  END IF;
  IF (SELECT "quantity" FROM "stock_lots" WHERE "id" = target)
     <> (SELECT COALESCE(SUM("quantity"), 0) FROM "inventory_movements" WHERE "lot_id" = target) THEN
    RAISE EXCEPTION 'Inventory balance does not match its movements';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER "stock_lots_ledger" AFTER INSERT OR UPDATE ON "stock_lots"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_inventory_ledger"();
CREATE CONSTRAINT TRIGGER "inventory_movements_ledger" AFTER INSERT ON "inventory_movements"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_inventory_ledger"();

ALTER TABLE "purchase_request_lines" ADD CONSTRAINT "purchase_request_lines_check"
  CHECK ("quantity" > 0);
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_second_person_check"
  CHECK ("status" <> 'APPROVED' OR "decided_by_id" <> "requested_by_id");
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_second_person_check"
  CHECK ("approved_by_id" IS NULL OR "approved_by_id" <> "created_by_id");
-- A request is turned into at most one live order.
CREATE UNIQUE INDEX "purchase_orders_one_per_request_key" ON "purchase_orders" ("request_id")
  WHERE "status" <> 'CANCELLED';
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_check"
  CHECK ("quantity" > 0 AND "unit_price" >= 0 AND "received" >= 0 AND "received" <= "quantity");
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_check"
  CHECK ("quantity" > 0);

ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_check"
  CHECK ("every_days" BETWEEN 1 AND 3660);
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_verifier_check"
  CHECK ("verified_by_id" IS NULL OR "verified_by_id" <> "completed_by_id");
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_room_check"
  CHECK (NOT "takes_room_out" OR "room_id" IS NOT NULL);
ALTER TABLE "work_order_costs" ADD CONSTRAINT "work_order_costs_check" CHECK ("amount" > 0);

CREATE TRIGGER "inventory_movements_append_only" BEFORE UPDATE OR DELETE ON "inventory_movements"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "goods_receipts_append_only" BEFORE UPDATE OR DELETE ON "goods_receipts"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "goods_receipt_lines_append_only" BEFORE UPDATE OR DELETE ON "goods_receipt_lines"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "asset_events_append_only" BEFORE UPDATE OR DELETE ON "asset_events"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "work_order_costs_append_only" BEFORE UPDATE OR DELETE ON "work_order_costs"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "work_order_events_append_only" BEFORE UPDATE OR DELETE ON "work_order_events"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "purchase_requests_keep" BEFORE DELETE ON "purchase_requests"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "purchase_orders_keep" BEFORE DELETE ON "purchase_orders"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "assets_keep" BEFORE DELETE ON "assets"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "work_orders_keep" BEFORE DELETE ON "work_orders"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "maintenance_requests_keep" BEFORE DELETE ON "maintenance_requests"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
