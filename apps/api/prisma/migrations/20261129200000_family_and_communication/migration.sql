-- CreateEnum
CREATE TYPE "family_basis" AS ENUM ('RESIDENT_CONSENT', 'LEGAL_AUTHORITY');

-- CreateEnum
CREATE TYPE "family_scope" AS ENUM ('WELLBEING', 'CARE', 'HEALTH', 'ACTIVITIES', 'PHOTOS', 'APPOINTMENTS', 'VISITS', 'BILLING', 'DOCUMENTS');

-- CreateEnum
CREATE TYPE "family_link_status" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateEnum
CREATE TYPE "family_update_kind" AS ENUM ('WELLBEING', 'CARE', 'HEALTH', 'ACTIVITIES', 'PHOTOS');

-- CreateEnum
CREATE TYPE "family_update_status" AS ENUM ('DRAFT', 'PUBLISHED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "family_request_kind" AS ENUM ('ENQUIRY', 'FEEDBACK', 'SERVICE_REQUEST', 'COMPLAINT');

-- CreateEnum
CREATE TYPE "family_request_status" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED');

-- CreateEnum
CREATE TYPE "conversation_kind" AS ENUM ('DIRECT', 'GROUP', 'DEPARTMENT', 'FAMILY');

-- CreateEnum
CREATE TYPE "announcement_status" AS ENUM ('PUBLISHED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "notification_category" AS ENUM ('MESSAGE', 'ANNOUNCEMENT', 'FAMILY_UPDATE', 'DOCUMENT', 'VISIT', 'REQUEST', 'REPORT');

-- CreateEnum
CREATE TYPE "delivery_status" AS ENUM ('QUEUED', 'SENT', 'FAILED');

-- AlterTable
ALTER TABLE "visitors" ADD COLUMN     "user_id" UUID;

-- CreateTable
CREATE TABLE "family_links" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "relationship" VARCHAR(60) NOT NULL,
    "basis" "family_basis" NOT NULL,
    "basis_note" VARCHAR(400),
    "scopes" "family_scope"[],
    "status" "family_link_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_by_id" UUID,
    "revoked_at" TIMESTAMPTZ(3),
    "revoke_reason" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "family_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_updates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resident_id" UUID NOT NULL,
    "kind" "family_update_kind" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "body" VARCHAR(4000) NOT NULL,
    "document_id" UUID,
    "status" "family_update_status" NOT NULL DEFAULT 'DRAFT',
    "author_id" UUID NOT NULL,
    "published_by_id" UUID,
    "published_at" TIMESTAMPTZ(3),
    "withdrawn_by_id" UUID,
    "withdrawn_note" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_shares" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "document_id" UUID NOT NULL,
    "shared_by_id" UUID NOT NULL,
    "shared_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_by_id" UUID,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "document_shares_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "resident_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "family_request_kind" NOT NULL,
    "subject" VARCHAR(160) NOT NULL,
    "message" VARCHAR(4000) NOT NULL,
    "status" "family_request_status" NOT NULL DEFAULT 'OPEN',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "family_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_request_replies" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "request_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "message" VARCHAR(4000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_request_replies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "kind" "conversation_kind" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "resident_id" UUID,
    "department_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_message_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_members" (
    "conversation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMPTZ(3),
    "last_read_at" TIMESTAMPTZ(3),

    CONSTRAINT "conversation_members_pkey" PRIMARY KEY ("conversation_id","user_id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conversation_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "body" VARCHAR(4000) NOT NULL,
    "file_name" VARCHAR(160),
    "mime_type" VARCHAR(80),
    "size_bytes" INTEGER,
    "storage_key" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID,
    "facility_id" UUID,
    "branch_id" UUID,
    "department_id" UUID,
    "roles" VARCHAR(32)[],
    "title" VARCHAR(160) NOT NULL,
    "body" VARCHAR(4000) NOT NULL,
    "publish_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "requires_ack" BOOLEAN NOT NULL DEFAULT false,
    "status" "announcement_status" NOT NULL DEFAULT 'PUBLISHED',
    "created_by_id" UUID NOT NULL,
    "notified_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcement_receipts" (
    "announcement_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "read_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_at" TIMESTAMPTZ(3),

    CONSTRAINT "announcement_receipts_pkey" PRIMARY KEY ("announcement_id","user_id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "category" "notification_category" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "path" VARCHAR(200) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMPTZ(3),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "user_id" UUID NOT NULL,
    "category" "notification_category" NOT NULL,
    "email" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("user_id","category")
);

-- CreateTable
CREATE TABLE "notification_deliveries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "notification_id" UUID NOT NULL,
    "channel" VARCHAR(16) NOT NULL,
    "status" "delivery_status" NOT NULL DEFAULT 'QUEUED',
    "error" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "family_links_user_id_status_idx" ON "family_links"("user_id", "status");

-- CreateIndex
CREATE INDEX "family_links_resident_id_status_idx" ON "family_links"("resident_id", "status");

-- CreateIndex
CREATE INDEX "family_updates_resident_id_status_published_at_idx" ON "family_updates"("resident_id", "status", "published_at");

-- CreateIndex
CREATE INDEX "document_shares_document_id_idx" ON "document_shares"("document_id");

-- CreateIndex
CREATE INDEX "family_requests_resident_id_created_at_idx" ON "family_requests"("resident_id", "created_at");

-- CreateIndex
CREATE INDEX "family_requests_user_id_created_at_idx" ON "family_requests"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "family_request_replies_request_id_created_at_idx" ON "family_request_replies"("request_id", "created_at");

-- CreateIndex
CREATE INDEX "conversations_organization_id_last_message_at_idx" ON "conversations"("organization_id", "last_message_at");

-- CreateIndex
CREATE INDEX "conversation_members_user_id_idx" ON "conversation_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "messages_storage_key_key" ON "messages"("storage_key");

-- CreateIndex
CREATE INDEX "messages_conversation_id_created_at_idx" ON "messages"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "announcements_organization_id_publish_at_idx" ON "announcements"("organization_id", "publish_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "notification_deliveries_notification_id_idx" ON "notification_deliveries"("notification_id");

-- AddForeignKey
ALTER TABLE "family_links" ADD CONSTRAINT "family_links_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_links" ADD CONSTRAINT "family_links_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_updates" ADD CONSTRAINT "family_updates_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_updates" ADD CONSTRAINT "family_updates_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "resident_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_shares" ADD CONSTRAINT "document_shares_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "resident_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_requests" ADD CONSTRAINT "family_requests_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_request_replies" ADD CONSTRAINT "family_request_replies_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "family_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_resident_id_fkey" FOREIGN KEY ("resident_id") REFERENCES "residents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_receipts" ADD CONSTRAINT "announcement_receipts_announcement_id_fkey" FOREIGN KEY ("announcement_id") REFERENCES "announcements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules Prisma cannot express.

CREATE UNIQUE INDEX "family_links_one_active_key" ON "family_links" ("user_id", "resident_id")
  WHERE "status" = 'ACTIVE';
ALTER TABLE "family_links" ADD CONSTRAINT "family_links_authority_check"
  CHECK ("basis" <> 'LEGAL_AUTHORITY' OR "basis_note" IS NOT NULL);
CREATE UNIQUE INDEX "document_shares_one_active_key" ON "document_shares" ("document_id")
  WHERE "revoked_at" IS NULL;
ALTER TABLE "family_updates" ADD CONSTRAINT "family_updates_second_person_check"
  CHECK ("published_by_id" IS NULL OR "published_by_id" <> "author_id");

-- What a family was shown cannot be rewritten afterwards.
CREATE FUNCTION "protect_family_update"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" <> 'DRAFT' AND (
    NEW."status" = 'DRAFT'
    OR ROW(NEW."resident_id", NEW."kind", NEW."title", NEW."body", NEW."document_id",
           NEW."published_by_id", NEW."published_at")
       IS DISTINCT FROM
       ROW(OLD."resident_id", OLD."kind", OLD."title", OLD."body", OLD."document_id",
           OLD."published_by_id", OLD."published_at")
  ) THEN
    RAISE EXCEPTION 'A published family update cannot be rewritten';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "family_updates_fixed" BEFORE UPDATE ON "family_updates"
  FOR EACH ROW EXECUTE FUNCTION "protect_family_update"();

CREATE TRIGGER "family_links_keep" BEFORE DELETE ON "family_links"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "family_updates_keep" BEFORE DELETE ON "family_updates"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "document_shares_keep" BEFORE DELETE ON "document_shares"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "family_requests_keep" BEFORE DELETE ON "family_requests"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "family_request_replies_append_only" BEFORE UPDATE OR DELETE ON "family_request_replies"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "messages_append_only" BEFORE UPDATE OR DELETE ON "messages"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
CREATE TRIGGER "announcements_keep" BEFORE DELETE ON "announcements"
  FOR EACH ROW EXECUTE FUNCTION "reject_history_change"();
