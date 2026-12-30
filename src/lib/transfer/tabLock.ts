const LOCK_STORAGE_KEY = 'beathop_active_transfer_lock';
const LOCK_CHANNEL_NAME = 'beathop_transfer_lock_channel';
const LOCK_TTL_MS = 15_000;
const HEARTBEAT_MS = 5_000;

export interface TransferLockHandle {
  acquired: true;
  ownerId: string;
  release: () => void;
}

export interface TransferLockDenied {
  acquired: false;
  existingOwnerId?: string;
}

export type TransferLockResult = TransferLockHandle | TransferLockDenied;

interface StoredLockLease {
  ownerId: string;
  expiresAt: number;
}

const inProcessOwners = new Set<string>();

function createOwnerId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readLease(): StoredLockLease | null {
  try {
    const raw = window.localStorage.getItem(LOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredLockLease;
    if (!parsed || typeof parsed.ownerId !== 'string' || typeof parsed.expiresAt !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeLease(lease: StoredLockLease): void {
  try {
    window.localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(lease));
  } catch {
    // localStorage unavailable; fall back to in-process lock set
  }
}

function clearLeaseIfOwned(ownerId: string): void {
  try {
    const current = readLease();
    if (current && current.ownerId === ownerId) {
      window.localStorage.removeItem(LOCK_STORAGE_KEY);
    }
  } catch {
    // ignore cleanup error
  }
}

export function __clearAllTransferLocksForTest(): void {
  inProcessOwners.clear();
  try {
    window.localStorage.removeItem(LOCK_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Guarantees only one browser tab (or concurrent runner) executes transfer writes at a time.
 * Combines Web Locks API (when available) with a localStorage TTL lease + BroadcastChannel heartbeat.
 */
export async function acquireTransferLock(customOwnerId?: string): Promise<TransferLockResult> {
  const ownerId = customOwnerId ?? createOwnerId();
  const now = Date.now();

  // Check in-process active writers first
  if (inProcessOwners.size > 0) {
    return { acquired: false, existingOwnerId: Array.from(inProcessOwners)[0] };
  }

  // Check cross-tab lease in localStorage
  const existing = readLease();
  if (existing && existing.expiresAt > now && existing.ownerId !== ownerId) {
    return { acquired: false, existingOwnerId: existing.ownerId };
  }

  let webLockRelease: (() => void) | null = null;
  if (
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    const acquiredWebLock = await new Promise<boolean>((resolve) => {
      void navigator.locks.request(
        'beathop-transfer-writer',
        { ifAvailable: true },
        (lock) => {
          if (!lock) {
            resolve(false);
            return;
          }
          resolve(true);
          return new Promise<void>((holdResolve) => {
            webLockRelease = holdResolve;
          });
        }
      );
    });
    if (!acquiredWebLock) {
      return { acquired: false };
    }
  }

  inProcessOwners.add(ownerId);
  writeLease({ ownerId, expiresAt: now + LOCK_TTL_MS });

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(LOCK_CHANNEL_NAME);
      channel.postMessage({ type: 'lock_acquired', ownerId });
    }
  } catch {
    channel = null;
  }

  const heartbeat = setInterval(() => {
    if (inProcessOwners.has(ownerId)) {
      writeLease({ ownerId, expiresAt: Date.now() + LOCK_TTL_MS });
    }
  }, HEARTBEAT_MS);

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    clearInterval(heartbeat);
    inProcessOwners.delete(ownerId);
    clearLeaseIfOwned(ownerId);
    if (channel) {
      try {
        channel.postMessage({ type: 'lock_released', ownerId });
        channel.close();
      } catch {
        // ignore
      }
    }
    if (webLockRelease) {
      webLockRelease();
      webLockRelease = null;
    }
  };

  return { acquired: true, ownerId, release };
}
