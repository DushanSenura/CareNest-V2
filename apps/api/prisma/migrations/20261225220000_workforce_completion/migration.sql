-- Staff contact details, photographs and how employment ended; leave types an organization can
-- configure; an evening shift; professional registration; appointment reminders.
-- Existing leave records keep their values: the column changes from a fixed list to text.

ALTER TYPE "shift_kind" ADD VALUE IF NOT EXISTS 'EVENING' AFTER 'AFTERNOON';
ALTER TYPE "credential_kind" ADD VALUE IF NOT EXISTS 'REGISTRATION';

CREATE TYPE "separation_type" AS ENUM ('RESIGNATION', 'TERMINATION', 'END_OF_CONTRACT', 'RETIREMENT', 'OTHER');
ALTER TABLE "employees"
  ADD COLUMN "separation_type" "separation_type",
  ADD COLUMN "phone" VARCHAR(32),
  ADD COLUMN "address" VARCHAR(500),
  ADD COLUMN "photo_key" VARCHAR(200),
  ADD COLUMN "photo_type" VARCHAR(40);

ALTER TABLE "leave_requests" ALTER COLUMN "type" TYPE VARCHAR(40) USING "type"::text;
ALTER TABLE "leave_balances" ALTER COLUMN "type" TYPE VARCHAR(40) USING "type"::text;
DROP TYPE "leave_type";

CREATE TABLE "leave_types" (
  "organization_id" UUID NOT NULL,
  "code" VARCHAR(40) NOT NULL,
  "default_days" DECIMAL(5,1),
  "categories" TEXT[],
  "paid" BOOLEAN NOT NULL DEFAULT true,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "updated_by_id" UUID NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "leave_types_pkey" PRIMARY KEY ("organization_id", "code"),
  CONSTRAINT "leave_types_days_check" CHECK ("default_days" IS NULL OR ("default_days" >= 0 AND "default_days" <= 366))
);

ALTER TABLE "appointments" ADD COLUMN "reminded_at" TIMESTAMPTZ(3);
