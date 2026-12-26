import { BACKUPS_ALWAYS_KEPT } from '@carenest/validation';

export interface BackupRecord {
  id: string;
  fileName: string;
  startedAt: Date;
  verifiedAt: Date | null;
}

/**
 * The files the policy allows to be removed. Nothing goes unless a number of days is set and there
 * are enough verified backups; the newest verified ones are never among them.
 */
export function prunable(jobs: BackupRecord[], keepDays: number, now = new Date()): string[] {
  if (!keepDays) return [];
  const verified = jobs
    .filter((job) => job.verifiedAt)
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
    .slice(0, BACKUPS_ALWAYS_KEPT);
  if (verified.length < BACKUPS_ALWAYS_KEPT) return [];
  const kept = new Set(verified.map((job) => job.id));
  const oldest = now.getTime() - keepDays * 86_400_000;
  return jobs
    .filter((job) => !kept.has(job.id) && job.startedAt.getTime() < oldest)
    .map((job) => job.fileName);
}
