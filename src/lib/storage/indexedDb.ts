import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { TransferCheckpoint } from '../../types/spotify';

const DB_NAME = 'beathop_db';
const DB_VERSION = 1;
const STORE_NAME = 'checkpoints';
export const CHECKPOINT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

interface BeatHopDbSchema extends DBSchema {
  checkpoints: {
    key: string;
    value: TransferCheckpoint;
    indexes: {
      'by-updated': number;
      'by-expires': number;
    };
  };
}

export class CheckpointPersistenceError extends Error {
  readonly causeError?: unknown;

  constructor(message: string, causeError?: unknown) {
    super(message);
    this.name = 'CheckpointPersistenceError';
    this.causeError = causeError;
  }
}

let dbPromise: Promise<IDBPDatabase<BeatHopDbSchema>> | null = null;
let forceFailWritesForTest = false;

export function __setForceFailIndexedDbForTest(shouldFail: boolean): void {
  forceFailWritesForTest = shouldFail;
}

export async function __resetDbConnectionForTest(): Promise<void> {
  if (dbPromise) {
    try {
      const db = await dbPromise;
      db.close();
    } catch {
      // ignore close errors in test cleanup
    }
    dbPromise = null;
  }
}

async function getDb(): Promise<IDBPDatabase<BeatHopDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<BeatHopDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'jobId' });
          store.createIndex('by-updated', 'updatedAt');
          store.createIndex('by-expires', 'expiresAt');
        }
      },
    });
  }
  return dbPromise;
}

export async function purgeExpiredCheckpoints(now = Date.now()): Promise<number> {
  try {
    const db = await getDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const all = await tx.store.getAll();
    let removed = 0;
    for (const item of all) {
      if (item.expiresAt <= now) {
        await tx.store.delete(item.jobId);
        removed += 1;
      }
    }
    await tx.done;
    return removed;
  } catch {
    return 0;
  }
}

/**
 * Persists a sanitized checkpoint (never contains OAuth tokens).
 * Throws CheckpointPersistenceError on failure so the engine fails closed before sending writes.
 */
export async function saveCheckpoint(checkpoint: TransferCheckpoint): Promise<void> {
  if (forceFailWritesForTest) {
    throw new CheckpointPersistenceError(
      'Unable to persist transfer checkpoint to browser IndexedDB. Pausing before writing to Spotify.'
    );
  }
  try {
    const db = await getDb();
    const now = Date.now();
    const sanitized: TransferCheckpoint = {
      ...checkpoint,
      updatedAt: now,
      expiresAt: checkpoint.expiresAt || now + CHECKPOINT_TTL_MS,
    };
    await db.put(STORE_NAME, sanitized);
  } catch (err) {
    throw new CheckpointPersistenceError(
      'Unable to save transfer checkpoint to browser IndexedDB. Pausing before writing to Spotify.',
      err
    );
  }
}

export async function getCheckpoint(jobId: string): Promise<TransferCheckpoint | null> {
  await purgeExpiredCheckpoints();
  try {
    const db = await getDb();
    const record = await db.get(STORE_NAME, jobId);
    if (!record || record.expiresAt <= Date.now()) {
      return null;
    }
    return record;
  } catch {
    return null;
  }
}

export async function getLatestActiveCheckpoint(
  clientId?: string
): Promise<TransferCheckpoint | null> {
  await purgeExpiredCheckpoints();
  try {
    const db = await getDb();
    const all = await db.getAll(STORE_NAME);
    const active = all
      .filter(
        (cp) =>
          cp.expiresAt > Date.now() &&
          cp.status !== 'completed' &&
          (!clientId || cp.clientId === clientId)
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return active[0] ?? null;
  } catch {
    return null;
  }
}

export async function listRecentCheckpoints(limit = 5): Promise<TransferCheckpoint[]> {
  await purgeExpiredCheckpoints();
  try {
    const db = await getDb();
    const all = await db.getAll(STORE_NAME);
    return all
      .filter((cp) => cp.expiresAt > Date.now())
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, limit);
  } catch {
    return [];
  }
}

export async function deleteCheckpoint(jobId: string): Promise<void> {
  try {
    const db = await getDb();
    await db.delete(STORE_NAME, jobId);
  } catch {
    // ignore cleanup failures
  }
}

export async function clearAllCheckpoints(): Promise<void> {
  try {
    const db = await getDb();
    await db.clear(STORE_NAME);
  } catch {
    // ignore cleanup failures
  }
}
