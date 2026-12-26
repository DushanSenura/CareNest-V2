/**
 * Unsent checklist ticks and short care notes, kept on the device while there is no connection.
 * The policy and its limits are in docs/security/offline-data.md.
 */

export const DRAFT_LIFE_MS = 24 * 60 * 60_000;
export const NOTE_LIMIT = 500;

export interface Draft {
  /** Also the idempotency key the server is given, so sending twice records once. */
  id: string;
  userId: string;
  path: string;
  body: unknown;
  createdAt: number;
  /** Why the server refused it, when it did. */
  problem?: string;
}

const ALLOWED = [
  /^\/care\/records$/,
  /^\/care\/task-items\/[0-9a-f-]{36}$/,
  /^\/daily-reports\/rounds\/residents\/[0-9a-f-]{36}\/records$/,
];

/** Says why something may not be kept on the device, or null when it may. */
export function refusal(path: string, body: unknown): string | null {
  if (!ALLOWED.some((pattern) => pattern.test(path))) return 'This cannot be saved while offline.';
  const { note, followUp, data } = (body ?? {}) as {
    note?: string | null;
    followUp?: string | null;
    data?: object;
  };
  // Measurements and other detail are not among what may be kept: a tick and a note only.
  if (data && Object.keys(data).length) {
    return 'Only a tick and a short note can be saved offline. Clear the other fields.';
  }
  if ((note?.length ?? 0) > NOTE_LIMIT || (followUp?.length ?? 0) > NOTE_LIMIT) {
    return `Offline notes can hold ${NOTE_LIMIT} characters.`;
  }
  return null;
}

/** Another person's drafts and old ones are never shown or sent. */
export const usable = (draft: Draft, userId: string, now = Date.now()) =>
  draft.userId === userId && now - draft.createdAt < DRAFT_LIFE_MS;

interface Sealed {
  id: string;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}

const DATABASE = 'carenest-offline';

function request<T>(of: IDBRequest<T>): Promise<T> {
  return new Promise((done, fail) => {
    of.onsuccess = () => done(of.result);
    of.onerror = () => fail(of.error ?? new Error('This device cannot keep drafts.'));
  });
}

async function store<T>(
  name: 'key' | 'drafts',
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const open = indexedDB.open(DATABASE, 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore('key');
    open.result.createObjectStore('drafts', { keyPath: 'id' });
  };
  const database = await request(open);
  try {
    return await request(work(database.transaction(name, mode).objectStore(name)));
  } finally {
    database.close();
  }
}

/** A key the browser will use but never hand out. */
async function deviceKey(): Promise<CryptoKey> {
  const held = await store<CryptoKey | undefined>('key', 'readonly', (keys) => keys.get('device'));
  if (held) return held;
  const made = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  await store('key', 'readwrite', (keys) => keys.put(made, 'device'));
  return made;
}

export async function keepDraft(draft: Draft): Promise<void> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await deviceKey(),
    new TextEncoder().encode(JSON.stringify(draft)),
  );
  await store('drafts', 'readwrite', (drafts) => drafts.put({ id: draft.id, iv, data }));
}

export async function removeDraft(id: string): Promise<void> {
  await store('drafts', 'readwrite', (drafts) => drafts.delete(id));
}

/** This person's drafts, oldest first. Anything expired, foreign or unreadable is deleted. */
export async function draftsOf(userId: string): Promise<Draft[]> {
  const sealed = await store<Sealed[]>('drafts', 'readonly', (drafts) => drafts.getAll());
  const found: Draft[] = [];
  for (const entry of sealed) {
    let draft: Draft | null = null;
    try {
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: entry.iv },
        await deviceKey(),
        entry.data,
      );
      draft = JSON.parse(new TextDecoder().decode(plain)) as Draft;
    } catch {
      draft = null;
    }
    if (draft && usable(draft, userId)) found.push(draft);
    else await removeDraft(entry.id);
  }
  return found.sort((a, b) => a.createdAt - b.createdAt);
}

/** Removes the drafts and the key, at sign-out or when the organization turns the feature off. */
export async function wipeDrafts(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  await request(indexedDB.deleteDatabase(DATABASE));
}
