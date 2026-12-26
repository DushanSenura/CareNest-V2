/**
 * Backup and restore check, run on the server by an operator or a system scheduler. The
 * application only reads the results.
 *
 *   backup.js                         back up the database
 *   backup.js verify                  restore the newest backup into a temporary database
 *   backup.js decrypt <file> <out>    decrypt a backup, for a real restore
 *   backup.js objects                 copy stored files that have not been copied yet, and check
 *   backup.js objects-restore         upload copied files that storage no longer holds
 *   backup.js schedule                run backup, verify and objects whenever the platform's
 *                                     backup policy says they are due; never returns
 *
 * With BACKUP_ENCRYPTION_KEY set, everything written is encrypted; production requires it.
 * BACKUP_MODE=compose (default) uses the PostgreSQL tools in the Compose database container;
 * `direct` uses tools installed beside this script. BACKUP_DIR changes where files are written.
 *
 * Nothing here writes to or removes the live database, and no stored file is overwritten or
 * deleted: the restore check creates its own database and drops only that one. Old database
 * backups are removed only when the policy sets a number of days to keep them, and never below
 * a minimum of verified ones.
 */
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { PassThrough, type Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { buffer } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { HeadObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { backupPolicyDefaults } from '@carenest/validation';
import type { Env } from '../config/env.js';
import { sha256 } from '../common/security/crypto.js';
import { PrismaService } from '../infrastructure/database/prisma.service.js';
import { StorageService } from '../infrastructure/storage/storage.service.js';
import { decrypted, digest, encryptor } from './backup-crypto.js';
import { prunable } from './backup-retention.js';
import { withApplication } from './context.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
/** Read once the environment file has been loaded. */
let folder = '';
let key: string | null = null;
let direct = false;

function configure(): void {
  const configured = process.env.BACKUP_DIR;
  folder = !configured
    ? join(root, 'infrastructure', 'backups')
    : isAbsolute(configured)
      ? configured
      : resolve(root, configured);
  key = process.env.BACKUP_ENCRYPTION_KEY || null;
  direct = process.env.BACKUP_MODE === 'direct';
}

/** Only databases this script created may ever be dropped. */
const TEMPORARY = /^carenest_verify_\d{14}$/;

type Tool = 'dump' | 'create' | 'restore' | 'count' | 'drop';
const COUNT = `SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'`;

/** The command for one database operation. Names are passed as arguments, never as shell text. */
function command(env: Env, tool: Tool, database = '') {
  if (!direct) {
    const script: Record<Tool, string> = {
      dump: 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"',
      create: 'createdb -U "$POSTGRES_USER" "$1"',
      restore: 'pg_restore -U "$POSTGRES_USER" --no-owner --exit-on-error -d "$1"',
      count: `psql -U "$POSTGRES_USER" -d "$1" -tAc "${COUNT}"`,
      drop: 'dropdb -U "$POSTGRES_USER" "$1"',
    };
    const args = ['compose', 'exec', '-T', 'postgres', 'sh', '-c', script[tool], 'sh', database];
    return { file: 'docker', args, env: process.env };
  }
  const url = new URL(env.DATABASE_URL);
  const connection = {
    ...process.env,
    PGHOST: url.hostname,
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    // `createdb` and `dropdb` connect here while acting on another database.
    PGDATABASE: url.pathname.slice(1),
  };
  const spec: Record<Tool, [string, string[]]> = {
    dump: ['pg_dump', ['-Fc']],
    create: ['createdb', [database]],
    restore: ['pg_restore', ['--no-owner', '--exit-on-error', '-d', database]],
    count: ['psql', ['-d', database, '-tAc', COUNT]],
    drop: ['dropdb', [database]],
  };
  const [file, args] = spec[tool];
  return { file, args, env: connection };
}

/** Runs a database tool, streaming into or out of it, and fails if the tool does. */
async function run(
  env: Env,
  tool: Tool,
  database = '',
  io: { input?: Readable; output?: NodeJS.WritableStream[] } = {},
): Promise<string> {
  const { file, args, env: environment } = command(env, tool, database);
  const child = spawn(file, args, { cwd: root, env: environment, stdio: ['pipe', 'pipe', 'pipe'] });
  let errors = '';
  let printed = '';
  child.stderr.on('data', (chunk: Buffer) => {
    errors = (errors + chunk.toString()).slice(-2000);
  });
  const finished = new Promise<number>((done, fail) => {
    child.on('error', fail);
    child.on('close', (code) => done(code ?? 1));
  });
  const sink = new Writable({
    write: (chunk: Buffer, _encoding, done) => {
      if (printed.length < 1000) printed += chunk.toString();
      done();
    },
  });
  const chain = io.output ?? [sink];
  const output = pipeline([child.stdout, ...chain] as [Readable, ...NodeJS.WritableStream[]]);
  if (io.input) await pipeline(io.input, child.stdin);
  else child.stdin.end();
  const [code] = await Promise.all([finished, output]);
  if (code !== 0) throw new Error(errors.split('\n').filter(Boolean).at(-1) ?? 'Command failed');
  return printed.trim();
}

const timestamp = () => new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const reason = (error: unknown) => (error instanceof Error ? error.message : 'Unknown error');
const say = (message: string) => process.stdout.write(`${message}\n`);
const sealed = (path: string) => createWriteStream(path, { mode: 0o600 });
const through = () => (key ? encryptor(key) : new PassThrough());

/** The plain content of a file this script wrote. */
async function content(path: string): Promise<Readable> {
  if (!path.endsWith('.enc')) return createReadStream(path);
  if (!key) throw new Error('BACKUP_ENCRYPTION_KEY is needed to read this file');
  return decrypted(path, key);
}

async function backup(env: Env, prisma: PrismaService): Promise<void> {
  await mkdir(folder, { recursive: true });
  const fileName = `carenest-${timestamp()}.dump${key ? '.enc' : ''}`;
  const path = join(folder, fileName);
  const job = await prisma.backupJob.create({ data: { fileName } });
  try {
    await run(env, 'dump', '', { output: [through(), sealed(path)] });
    const { size } = await stat(path);
    if (!size) throw new Error('The backup is empty');
    await prisma.backupJob.update({
      where: { id: job.id },
      data: {
        status: 'SUCCEEDED',
        sizeBytes: BigInt(size),
        sha256: await digest(createReadStream(path)),
        finishedAt: new Date(),
      },
    });
    say(`Backup written: ${fileName} (${size} bytes${key ? ', encrypted' : ', NOT encrypted'})`);
  } catch (error) {
    // A partial file must never be mistaken for a backup.
    await rm(path, { force: true });
    await prisma.backupJob.update({
      where: { id: job.id },
      data: { status: 'FAILED', error: reason(error).slice(0, 300), finishedAt: new Date() },
    });
    throw error;
  }
}

async function verify(env: Env, prisma: PrismaService): Promise<void> {
  const job = await prisma.backupJob.findFirst({
    where: { status: 'SUCCEEDED' },
    orderBy: { startedAt: 'desc' },
  });
  if (!job) throw new Error('There is no successful backup to verify. Run a backup first.');
  const path = join(folder, job.fileName);
  const temporary = `carenest_verify_${timestamp()}`;
  if (!TEMPORARY.test(temporary)) throw new Error('Unexpected temporary database name');
  let created = false;
  try {
    if ((await digest(createReadStream(path))) !== job.sha256) {
      throw new Error('The file does not match its recorded checksum');
    }
    await run(env, 'create', temporary);
    created = true;
    await run(env, 'restore', temporary, { input: await content(path) });
    const tables = Number(await run(env, 'count', temporary));
    if (!(tables > 0)) throw new Error('The restored database has no tables');
    const result = `Restored ${tables} tables into a temporary database`;
    await prisma.backupJob.update({
      where: { id: job.id },
      data: { verifiedAt: new Date(), verifyResult: result },
    });
    say(`${job.fileName}: ${result}.`);
  } catch (error) {
    await prisma.backupJob.update({
      where: { id: job.id },
      data: { verifiedAt: null, verifyResult: `Failed: ${reason(error)}`.slice(0, 200) },
    });
    throw error;
  } finally {
    if (created) await run(env, 'drop', temporary);
  }
}

interface Copied {
  key: string;
  sha256: string;
  contentType: string;
}

const objectsFolder = () => join(folder, 'objects');
const manifestPath = () => join(objectsFolder(), 'manifest.json');

async function manifest(): Promise<Record<string, Copied>> {
  try {
    return JSON.parse(await readFile(manifestPath(), 'utf8')) as Record<string, Copied>;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
}

async function storedKeys(storage: StorageService): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const page = await storage.client.send(
      new ListObjectsV2Command({ Bucket: storage.bucket, ContinuationToken: token }),
    );
    keys.push(...(page.Contents ?? []).flatMap((item) => (item.Key ? [item.Key] : [])));
    token = page.NextContinuationToken;
  } while (token);
  return keys;
}

/** Stored files never change under one key, so only new ones need copying. */
async function objects(storage: StorageService): Promise<void> {
  await mkdir(objectsFolder(), { recursive: true });
  const copied = await manifest();
  const known = new Set(Object.values(copied).map((entry) => entry.key));
  const keys = await storedKeys(storage);
  let added = 0;
  for (const objectKey of keys.filter((item) => !known.has(item))) {
    const body = await buffer(await storage.get(objectKey));
    const fileName = `${sha256(objectKey)}.obj${key ? '.enc' : ''}`;
    await pipeline([body].values(), through(), sealed(join(objectsFolder(), fileName)));
    const head = await storage.client.send(
      new HeadObjectCommand({ Bucket: storage.bucket, Key: objectKey }),
    );
    copied[fileName] = {
      key: objectKey,
      sha256: await digest(await content(join(objectsFolder(), fileName))),
      contentType: head.ContentType ?? 'application/octet-stream',
    };
    added += 1;
  }
  const next = `${manifestPath()}.new`;
  await writeFile(next, JSON.stringify(copied, null, 2), { mode: 0o600 });
  await rename(next, manifestPath());
  // Every copy is read back, so damage is found while the original still exists.
  for (const [fileName, entry] of Object.entries(copied)) {
    if ((await digest(await content(join(objectsFolder(), fileName)))) !== entry.sha256) {
      throw new Error(`The copy ${fileName} is damaged`);
    }
  }
  say(`Stored files: ${keys.length} in storage, ${added} newly copied, copies checked.`);
}

async function restoreObjects(storage: StorageService): Promise<void> {
  const copied = await manifest();
  const present = new Set(await storedKeys(storage));
  let restored = 0;
  for (const [fileName, entry] of Object.entries(copied)) {
    if (present.has(entry.key)) continue;
    const body = await buffer(await content(join(objectsFolder(), fileName)));
    await storage.put(entry.key, body, entry.contentType);
    restored += 1;
  }
  say(`Restored ${restored} missing files; existing files were left alone.`);
}

async function prune(prisma: PrismaService, keepDays: number): Promise<void> {
  const jobs = await prisma.backupJob.findMany({
    select: { id: true, fileName: true, startedAt: true, verifiedAt: true },
  });
  for (const fileName of prunable(jobs, keepDays))
    await rm(join(folder, fileName), { force: true });
}

const PAUSE_MS = 15 * 60_000;

async function schedule(env: Env, prisma: PrismaService, storage: StorageService): Promise<void> {
  for (;;) {
    const row = await prisma.platformSetting.findUnique({ where: { key: 'backup_policy' } });
    const policy = {
      ...backupPolicyDefaults,
      ...(row?.value as Partial<typeof backupPolicyDefaults> | undefined),
    };
    const last = await prisma.backupJob.findFirst({ orderBy: { startedAt: 'desc' } });
    // A failure is tried again at the next look rather than after a whole period.
    const due =
      !last ||
      last.status === 'FAILED' ||
      Date.now() - last.startedAt.getTime() >= policy.everyHours * 3_600_000;
    if (due) {
      for (const step of [
        () => backup(env, prisma),
        () => verify(env, prisma),
        () => objects(storage),
        () => prune(prisma, policy.keepDays),
      ]) {
        await step().catch((error: unknown) => say(`Backup step failed: ${reason(error)}`));
      }
    }
    await new Promise((done) => setTimeout(done, PAUSE_MS));
  }
}

const [task = 'backup', ...rest] = process.argv.slice(2);

await withApplication(async (app, env) => {
  configure();
  if (task === 'decrypt') {
    const [from, to] = rest;
    if (!from || !to) throw new Error('Use: backup.js decrypt <file> <out>');
    // Refuses to replace a file; a failed authentication removes what was written.
    try {
      await pipeline(
        await content(resolve(folder, from)),
        createWriteStream(resolve(to), { flags: 'wx', mode: 0o600 }),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST')
        await rm(resolve(to), { force: true });
      throw error;
    }
    say(`Decrypted to ${resolve(to)}. Delete it once the restore is done.`);
    return;
  }
  if (env.NODE_ENV === 'production' && !key) {
    throw new Error('Set BACKUP_ENCRYPTION_KEY: production backups must be encrypted.');
  }
  const prisma = app.get(PrismaService);
  const storage = app.get(StorageService, { strict: false });
  const tasks: Record<string, () => Promise<void>> = {
    backup: () => backup(env, prisma),
    verify: () => verify(env, prisma),
    objects: () => objects(storage),
    'objects-restore': () => restoreObjects(storage),
    schedule: () => schedule(env, prisma, storage),
  };
  if (!Object.hasOwn(tasks, task)) throw new Error(`Unknown task: ${task}`);
  await tasks[task]!();
});
