CREATE TABLE "support_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "doctor" VARCHAR(160) NOT NULL,
    "diagnosis" VARCHAR(500) NOT NULL,
    "sections" JSONB NOT NULL,
    "review_on" DATE NOT NULL,
    "effective_from" DATE,
    "effective_until" DATE,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clinical_by_id" UUID,
    "clinical_at" TIMESTAMPTZ(3),
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "support_plans_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "support_plans_resident_id_number_key" ON "support_plans"("resident_id", "number");

ALTER TABLE "support_plans" ADD CONSTRAINT "support_plans_resident_id_fkey"
  FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
