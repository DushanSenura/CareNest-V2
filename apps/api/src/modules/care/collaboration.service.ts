/** Checklists, comments, attachments and history of a task. */
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { TaskDetail } from '@carenest/types';
import type { TaskCheckInput, TaskChecklistInput, TaskCommentInput } from '@carenest/validation';
import { randomUUID } from 'node:crypto';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { TaskEventKind } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { inspectFile } from '../documents/files.js';
import { namesOf } from '../residents/records.js';
import { CareAccess, rule } from './common.js';
import { holdsBack, TeamworkService } from './teamwork.service.js';

const LIMIT = 30;

@Injectable()
export class TaskCollaborationService {
  private readonly logger = new Logger(TaskCollaborationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly tasks: TeamworkService,
    private readonly storage: StorageService,
  ) {}

  async detail(actor: Principal, id: string): Promise<TaskDetail> {
    const task = await this.tasks.task(actor, id);
    const [checklist, comments, attachments, history] = await this.prisma.$transaction([
      this.prisma.taskChecklistItem.findMany({
        where: { taskId: id },
        orderBy: { position: 'asc' },
      }),
      this.prisma.taskComment.findMany({ where: { taskId: id }, orderBy: { createdAt: 'asc' } }),
      this.prisma.taskAttachment.findMany({
        where: { taskId: id },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.taskEvent.findMany({ where: { taskId: id }, orderBy: { createdAt: 'asc' } }),
    ]);
    const names = await namesOf(this.prisma, [
      ...checklist.flatMap((item) => (item.doneById ? [item.doneById] : [])),
      ...comments.map((item) => item.userId),
      ...attachments.map((item) => item.uploadedById),
      ...history.map((item) => item.userId),
    ]);
    const waits = await this.prisma.taskDependency.findMany({
      where: { taskId: id },
      select: { dependsOn: true },
      orderBy: { dependsOn: { dueOn: 'asc' } },
    });
    return {
      task,
      dependencies: waits.map(({ dependsOn }) => ({
        id: dependsOn.id,
        title: dependsOn.title,
        status: dependsOn.status,
        blocking: holdsBack(dependsOn),
      })),
      checklist: checklist.map((item) => ({
        id: item.id,
        label: item.label,
        done: item.doneAt ? { by: names(item.doneById!), at: item.doneAt.toISOString() } : null,
      })),
      comments: comments.map((item) => ({
        id: item.id,
        body: item.body,
        by: names(item.userId),
        at: item.createdAt.toISOString(),
      })),
      attachments: attachments.map((item) => ({
        id: item.id,
        fileName: item.fileName,
        sizeBytes: item.sizeBytes,
        by: names(item.uploadedById),
        at: item.createdAt.toISOString(),
      })),
      history: history.map((item) => ({
        id: item.id,
        kind: item.kind,
        detail: item.detail,
        by: names(item.userId),
        at: item.createdAt.toISOString(),
      })),
    };
  }

  async addItem(actor: Principal, id: string, input: TaskChecklistInput, meta: RequestMeta) {
    const task = await this.openTask(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const count = await tx.taskChecklistItem.count({ where: { taskId: id } });
      if (count >= LIMIT) throw rule('CHECKLIST_FULL', `A checklist holds ${LIMIT} items.`);
      await tx.taskChecklistItem.create({
        data: { taskId: id, label: input.label, position: count },
      });
      await this.log(tx, actor, task, 'CHECKLIST_CHANGED', 'Item added', meta);
    });
    return this.detail(actor, id);
  }

  async check(actor: Principal, itemId: string, { done }: TaskCheckInput, meta: RequestMeta) {
    const item = await this.prisma.taskChecklistItem.findUnique({ where: { id: itemId } });
    if (!item) throw new NotFoundException('Checklist item not found.');
    const task = await this.openTask(actor, item.taskId);
    // Already as asked: keep who did it and when, so a late or repeated send changes nothing.
    if (!!item.doneAt === done) return this.detail(actor, item.taskId);
    await this.prisma.$transaction(async (tx) => {
      await tx.taskChecklistItem.update({
        where: { id: itemId },
        data: done
          ? { doneAt: new Date(), doneById: actor.userId }
          : { doneAt: null, doneById: null },
      });
      await this.log(
        tx,
        actor,
        task,
        'CHECKLIST_CHANGED',
        `Item ${done ? 'completed' : 'reopened'}`,
        meta,
      );
    });
    return this.detail(actor, item.taskId);
  }

  async comment(actor: Principal, id: string, input: TaskCommentInput, meta: RequestMeta) {
    const task = await this.tasks.task(actor, id);
    const row = await this.tasks.place(id);
    await this.prisma.$transaction(async (tx) => {
      await tx.taskComment.create({
        data: { taskId: task.id, body: input.body, userId: actor.userId },
      });
      await this.log(tx, actor, row, 'COMMENTED', null, meta);
    });
    return this.detail(actor, id);
  }

  async attach(
    actor: Principal,
    id: string,
    file: { originalname: string; buffer: Buffer },
    meta: RequestMeta,
  ) {
    const task = await this.openTask(actor, id);
    if ((await this.prisma.taskAttachment.count({ where: { taskId: id } })) >= 10) {
      throw rule('TOO_MANY_FILES', 'A task holds 10 files.');
    }
    const { mimeType, fileName } = inspectFile(file.buffer, file.originalname);
    await this.storage.assertClean(file.buffer);
    const storageKey = `tasks/${task.organizationId}/${randomUUID()}`;
    await this.storage.put(storageKey, file.buffer, mimeType).catch((error: unknown) => {
      this.logger.error({ err: error }, 'Task attachment storage failed');
      throw new ServiceUnavailableException('Files cannot be stored right now.');
    });
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.taskAttachment.create({
          data: {
            taskId: id,
            fileName,
            mimeType,
            sizeBytes: file.buffer.length,
            storageKey,
            uploadedById: actor.userId,
          },
        });
        await this.log(tx, actor, task, 'ATTACHED', fileName.slice(0, 300), meta);
      });
    } catch (error) {
      await this.storage.remove(storageKey).catch(() => undefined);
      throw error;
    }
    return this.detail(actor, id);
  }

  async download(actor: Principal, attachmentId: string) {
    const file = await this.prisma.taskAttachment.findUnique({ where: { id: attachmentId } });
    if (!file) throw new NotFoundException('File not found.');
    // Reading the task decides whether its files may be read.
    await this.tasks.task(actor, file.taskId);
    return { ...file, stream: await this.storage.get(file.storageKey) };
  }

  private async openTask(actor: Principal, id: string) {
    await this.tasks.task(actor, id);
    const row = await this.tasks.place(id);
    if (row.status === 'DONE' || row.status === 'CANCELLED') {
      throw new ConflictException({ code: 'TASK_CLOSED', message: 'This task is closed.' });
    }
    return row;
  }

  private async log(
    tx: Prisma.TransactionClient,
    actor: Principal,
    task: { id: string; organizationId: string; facilityId: string },
    kind: TaskEventKind,
    detail: string | null,
    meta: RequestMeta,
  ) {
    await tx.taskEvent.create({
      data: { taskId: task.id, kind, detail, userId: actor.userId },
    });
    await this.access.record(actor, 'task.collaboration', 'task', task.id, task, meta, tx, {
      kind,
    });
  }
}
