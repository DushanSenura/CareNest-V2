-- Support tickets and their replies. Additive only.

ALTER TYPE "notification_category" ADD VALUE 'SUPPORT';

CREATE TYPE "support_category" AS ENUM ('ACCOUNT', 'ACCESS', 'TECHNICAL', 'BILLING', 'TRAINING', 'OTHER');
CREATE TYPE "support_priority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');
CREATE TYPE "support_status" AS ENUM ('OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED');
CREATE TYPE "support_entry_kind" AS ENUM ('REPLY', 'NOTE', 'CHANGE', 'ESCALATION');

CREATE TABLE "support_tickets" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "number" SERIAL NOT NULL,
  "organization_id" UUID,
  "facility_id" UUID,
  "user_id" UUID NOT NULL,
  "category" "support_category" NOT NULL,
  "priority" "support_priority" NOT NULL DEFAULT 'NORMAL',
  "status" "support_status" NOT NULL DEFAULT 'OPEN',
  "subject" VARCHAR(160) NOT NULL,
  "description" VARCHAR(4000) NOT NULL,
  "assignee_id" UUID,
  "escalated_at" TIMESTAMPTZ(3),
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "support_tickets_number_key" ON "support_tickets" ("number");
CREATE INDEX "support_tickets_user_id_created_at_idx" ON "support_tickets" ("user_id", "created_at");
CREATE INDEX "support_tickets_organization_id_status_created_at_idx"
  ON "support_tickets" ("organization_id", "status", "created_at");
CREATE INDEX "support_tickets_escalated_at_idx" ON "support_tickets" ("escalated_at");

CREATE TABLE "support_ticket_entries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "ticket_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "kind" "support_entry_kind" NOT NULL,
  "message" VARCHAR(4000) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "support_ticket_entries_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "support_ticket_entries_ticket_id_created_at_idx"
  ON "support_ticket_entries" ("ticket_id", "created_at");

ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "support_ticket_entries" ADD CONSTRAINT "support_ticket_entries_ticket_id_fkey"
  FOREIGN KEY ("ticket_id") REFERENCES "support_tickets" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
