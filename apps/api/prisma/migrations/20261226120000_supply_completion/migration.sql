-- Phase 15: the rest of inventory, procurement, assets and maintenance. Additive only.
-- AlterEnum
-- multiple migrations, each migration adding only one value to


ALTER TYPE "inventory_movement_kind" ADD VALUE 'DAMAGED';
ALTER TYPE "inventory_movement_kind" ADD VALUE 'EXPIRED';

-- AlterTable
ALTER TABLE "assets" ADD COLUMN     "assigned_to" VARCHAR(160),
ADD COLUMN     "disposal_method" VARCHAR(24);

-- AlterTable
ALTER TABLE "maintenance_requests" ADD COLUMN     "area" VARCHAR(160),
ADD COLUMN     "bed_id" UUID;

-- AlterTable
ALTER TABLE "suppliers" ADD COLUMN     "categories" VARCHAR(60)[] DEFAULT ARRAY[]::VARCHAR(60)[];

-- AlterTable
ALTER TABLE "work_orders" ADD COLUMN     "area" VARCHAR(160),
ADD COLUMN     "bed_id" UUID,
ADD COLUMN     "vehicle_id" UUID;

-- CreateTable
CREATE TABLE "supplier_products" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "supplier_id" UUID NOT NULL,
    "item_id" UUID,
    "name" VARCHAR(200) NOT NULL,
    "supplier_code" VARCHAR(60),
    "unit_price" DECIMAL(14,2),
    "currency" CHAR(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_contracts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "supplier_id" UUID NOT NULL,
    "reference" VARCHAR(60) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "note" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "record_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "supplier_id" UUID,
    "asset_id" UUID,
    "title" VARCHAR(160) NOT NULL,
    "file_name" VARCHAR(200) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "storage_key" VARCHAR(200) NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),
    "archived_reason" VARCHAR(500),

    CONSTRAINT "record_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supplier_products_supplier_id_idx" ON "supplier_products"("supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_contracts_supplier_id_reference_key" ON "supplier_contracts"("supplier_id", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "record_documents_storage_key_key" ON "record_documents"("storage_key");

-- CreateIndex
CREATE INDEX "record_documents_supplier_id_idx" ON "record_documents"("supplier_id");

-- CreateIndex
CREATE INDEX "record_documents_asset_id_idx" ON "record_documents"("asset_id");

-- AddForeignKey
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_bed_id_fkey" FOREIGN KEY ("bed_id") REFERENCES "beds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_bed_id_fkey" FOREIGN KEY ("bed_id") REFERENCES "beds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_products" ADD CONSTRAINT "supplier_products_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_products" ADD CONSTRAINT "supplier_products_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_contracts" ADD CONSTRAINT "supplier_contracts_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_documents" ADD CONSTRAINT "record_documents_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_documents" ADD CONSTRAINT "record_documents_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A document belongs to a supplier or to an asset, never both.
ALTER TABLE "record_documents" ADD CONSTRAINT "record_documents_owner_check" CHECK (num_nonnulls("supplier_id", "asset_id") = 1);
