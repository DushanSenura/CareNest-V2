-- AddForeignKey
ALTER TABLE "security_acknowledgements" ADD CONSTRAINT "security_acknowledgements_audit_id_fkey" FOREIGN KEY ("audit_id") REFERENCES "audit_logs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

