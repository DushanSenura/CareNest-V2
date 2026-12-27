CREATE TYPE "feature_state" AS ENUM ('ON', 'OPT_IN', 'OFF');

CREATE TABLE "feature_flags" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "feature" VARCHAR(40) NOT NULL,
    "target" VARCHAR(36) NOT NULL,
    "organization_id" UUID,
    "facility_id" UUID,
    "state" "feature_state" NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "feature_flags_feature_target_key" ON "feature_flags"("feature", "target");
CREATE INDEX "feature_flags_organization_id_idx" ON "feature_flags"("organization_id");
CREATE INDEX "feature_flags_facility_id_idx" ON "feature_flags"("facility_id");

ALTER TABLE "feature_flags" ADD CONSTRAINT "feature_flags_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "feature_flags" ADD CONSTRAINT "feature_flags_facility_id_fkey"
  FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "subscription_plans" ADD COLUMN "excluded_features" VARCHAR(40)[] DEFAULT ARRAY[]::VARCHAR(40)[];
