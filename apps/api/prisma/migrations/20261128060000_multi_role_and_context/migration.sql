-- DropIndex
DROP INDEX "user_roles_user_id_key";

-- AlterTable
ALTER TABLE "user_roles" ADD COLUMN     "is_primary" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "user_sessions" ADD COLUMN     "assignment_id" UUID,
ADD COLUMN     "context_branch_id" UUID,
ADD COLUMN     "context_facility_id" UUID;

-- CreateIndex
CREATE INDEX "user_roles_user_id_idx" ON "user_roles"("user_id");

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "user_roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Preserve existing accounts: their only role becomes the primary one.
UPDATE "user_roles" SET "is_primary" = true;

-- Exactly one primary role per user.
CREATE UNIQUE INDEX "user_roles_one_primary_key" ON "user_roles" ("user_id") WHERE "is_primary";

-- The same role cannot be held twice in the same place.
CREATE UNIQUE INDEX "user_roles_grant_key" ON "user_roles"
  ("user_id", "role_key", "organization_id", "facility_id", "branch_id") NULLS NOT DISTINCT;
