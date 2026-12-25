-- Second-person approval of privileged role grants.
CREATE TYPE "role_approval_kind" AS ENUM ('CREATE_ACCOUNT', 'ADD_ROLE', 'REPLACE_ROLE');
CREATE TYPE "role_approval_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

CREATE TABLE "role_approvals" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "kind" "role_approval_kind" NOT NULL,
  "status" "role_approval_status" NOT NULL DEFAULT 'PENDING',
  "role_key" VARCHAR(32) NOT NULL,
  "organization_id" UUID,
  "facility_id" UUID,
  "branch_id" UUID,
  "user_id" UUID,
  "email" VARCHAR(254) NOT NULL,
  "first_name" VARCHAR(80) NOT NULL,
  "last_name" VARCHAR(80) NOT NULL,
  "phone" VARCHAR(32),
  "user_version" INTEGER,
  "requested_by_id" UUID NOT NULL,
  "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decided_by_id" UUID,
  "decided_at" TIMESTAMPTZ(3),
  "decision_note" VARCHAR(500),
  CONSTRAINT "role_approvals_pkey" PRIMARY KEY ("id"),
  -- Nobody approves what they asked for, or a role for themselves.
  CONSTRAINT "role_approvals_second_person_check" CHECK (
    "status" <> 'APPROVED'
    OR ("decided_by_id" IS NOT NULL AND "decided_by_id" <> "requested_by_id"
        AND ("kind" = 'CREATE_ACCOUNT' OR "decided_by_id" <> "user_id"))
  )
);

CREATE INDEX "role_approvals_status_organization_id_idx"
  ON "role_approvals"("status", "organization_id");

-- One open request for the same person and role.
CREATE UNIQUE INDEX "role_approvals_pending_key"
  ON "role_approvals"(lower("email"), "role_key") WHERE "status" = 'PENDING';
