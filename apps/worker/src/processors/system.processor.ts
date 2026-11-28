import { SYSTEM_JOBS, WORKER_HEARTBEAT } from '@carenest/constants';

export interface HeartbeatStore {
  set(key: string, value: string, mode: 'EX', seconds: number): Promise<unknown>;
}

export function createSystemProcessor(store: HeartbeatStore, now: () => Date = () => new Date()) {
  return async function processSystemJob(job: { name: string }): Promise<void> {
    if (job.name !== SYSTEM_JOBS.heartbeat) {
      // Failing keeps unexpected jobs visible instead of silently completing them.
      throw new Error(`Unknown system job: ${job.name}`);
    }
    await store.set(WORKER_HEARTBEAT.key, now().toISOString(), 'EX', WORKER_HEARTBEAT.ttlSeconds);
  };
}
