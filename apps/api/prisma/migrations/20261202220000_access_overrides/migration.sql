-- Access overrides: widening or narrowing what a role, or one person, may do within an organization.
CREATE TYPE "access_override_subject" AS ENUM ('ROLE', 'USER');
CREATE TYPE "access_override_effect" AS ENUM ('GRANT', 'REVOKE');

CREATE TABLE "access_overrides" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "subject" "access_override_subject" NOT NULL,
  "role_key" VARCHAR(32),
  "user_id" UUID,
  "permission_key" VARCHAR(64) NOT NULL,
  "effect" "access_override_effect" NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "access_overrides_pkey" PRIMARY KEY ("id"),
  -- A role override names a role and no user; a user override names a user and no role.
  CONSTRAINT "access_overrides_subject_check" CHECK (
    ("subject" = 'ROLE' AND "role_key" IS NOT NULL AND "user_id" IS NULL)
    OR ("subject" = 'USER' AND "user_id" IS NOT NULL AND "role_key" IS NULL)
  ),
  CONSTRAINT "access_overrides_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "access_overrides_role_key_fkey"
    FOREIGN KEY ("role_key") REFERENCES "roles"("key") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "access_overrides_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "access_overrides_permission_key_fkey"
    FOREIGN KEY ("permission_key") REFERENCES "permissions"("key") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "access_overrides_subject_key"
  ON "access_overrides"("organization_id", "subject", "role_key", "user_id", "permission_key")
  NULLS NOT DISTINCT;
CREATE INDEX "access_overrides_organization_id_subject_role_key_idx"
  ON "access_overrides"("organization_id", "subject", "role_key");
CREATE INDEX "access_overrides_user_id_idx" ON "access_overrides"("user_id");
