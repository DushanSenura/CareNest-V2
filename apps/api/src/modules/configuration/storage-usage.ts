import type { PrismaService } from '../../infrastructure/database/prisma.service.js';

/** Bytes of uploaded files held for one organization, from the records that point at them. */
export async function storageUsed(prisma: PrismaService, organizationId: string): Promise<number> {
  const [row] = await prisma.$queryRaw<{ bytes: bigint }[]>`
    SELECT coalesce(sum(size_bytes), 0)::bigint AS bytes FROM (
      SELECT d.size_bytes FROM resident_documents d
        JOIN residents r ON r.id = d.resident_id WHERE r.organization_id = ${organizationId}::uuid
      UNION ALL
      SELECT d.size_bytes FROM employee_documents d
        JOIN employees e ON e.id = d.employee_id WHERE e.organization_id = ${organizationId}::uuid
      UNION ALL
      SELECT a.size_bytes FROM task_attachments a
        JOIN care_tasks t ON t.id = a.task_id WHERE t.organization_id = ${organizationId}::uuid
      UNION ALL
      SELECT m.size_bytes FROM messages m
        JOIN conversations c ON c.id = m.conversation_id
        WHERE c.organization_id = ${organizationId}::uuid
      UNION ALL
      SELECT size_bytes FROM record_documents WHERE organization_id = ${organizationId}::uuid
    ) files`;
  return Number(row?.bytes ?? 0);
}

/** The storage allowance of the current plan, in bytes; null when there is none. */
export async function storageLimit(
  prisma: PrismaService,
  organizationId: string,
): Promise<number | null> {
  const current = await prisma.organizationSubscription.findFirst({
    where: { organizationId, supersededAt: null, status: { not: 'CANCELLED' } },
    include: { plan: true },
  });
  const gigabytes = current?.plan.maxStorageGb;
  return gigabytes === null || gigabytes === undefined ? null : gigabytes * 1024 ** 3;
}
