import type {
  AccountRole,
  AuthSession,
  BeatHopBackupData,
  PendingAuthState,
} from '../../types/spotify';
import {
  validateBackupJsonText,
  type RecomputedBackupSummary,
} from '../backup/backupValidator';

const AUTH_SESSION_KEYS: Record<AccountRole, string> = {
  source: 'beathop_auth_source',
  destination: 'beathop_auth_destination',
};

const PENDING_AUTH_KEY = 'beathop_pkce_pending_state';
const WORKSPACE_MODE_KEY = 'beathop_workspace_mode';
const SESSION_BACKUP_KEY = 'beathop_restore_backup_session';
const VERIFIED_CLIENT_ID_KEY = 'beathop_verified_client_id';
const MAX_SESSION_BACKUP_BYTES = 3 * 1024 * 1024; // 3 MB safe sessionStorage ceiling

export type PersistedWorkspaceMode = 'transfer' | 'restore';

export interface RestoredSessionBackup {
  data: BeatHopBackupData | null;
  summary: RecomputedBackupSummary | null;
  fileName: string | null;
  reuploadNotice: string | null;
}

interface StoredSessionBackupRecord {
  fileName: string;
  tooLargeForSession: boolean;
  summary: RecomputedBackupSummary;
  jsonText?: string;
}

function safeSessionStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function getAuthSession(role: AccountRole): AuthSession | null {
  const store = safeSessionStorage();
  if (!store) return null;
  const raw = store.getItem(AUTH_SESSION_KEYS[role]);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AuthSession;
    if (
      !parsed ||
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.clientId !== 'string' ||
      !parsed.profile?.accountId
    ) {
      store.removeItem(AUTH_SESSION_KEYS[role]);
      return null;
    }
    return parsed;
  } catch {
    store.removeItem(AUTH_SESSION_KEYS[role]);
    return null;
  }
}

export function setAuthSession(session: AuthSession): void {
  const store = safeSessionStorage();
  if (!store) return;
  store.setItem(AUTH_SESSION_KEYS[session.role], JSON.stringify(session));
  // Mark this exact Client ID as live-verified with Spotify
  store.setItem(VERIFIED_CLIENT_ID_KEY, session.clientId);
}

export function clearAuthSession(role: AccountRole): void {
  const store = safeSessionStorage();
  if (!store) return;
  store.removeItem(AUTH_SESSION_KEYS[role]);
}

export function getVerifiedClientId(): string {
  const store = safeSessionStorage();
  if (!store) return '';
  return store.getItem(VERIFIED_CLIENT_ID_KEY) ?? '';
}

export function clearVerifiedClientId(): void {
  const store = safeSessionStorage();
  if (!store) return;
  store.removeItem(VERIFIED_CLIENT_ID_KEY);
}

export function getSavedWorkspaceMode(): PersistedWorkspaceMode {
  const store = safeSessionStorage();
  if (!store) return 'transfer';
  const raw = store.getItem(WORKSPACE_MODE_KEY);
  return raw === 'restore' ? 'restore' : 'transfer';
}

export function setSavedWorkspaceMode(mode: PersistedWorkspaceMode): void {
  const store = safeSessionStorage();
  if (!store) return;
  store.setItem(WORKSPACE_MODE_KEY, mode);
}

/**
 * Persists a validated minimal backup in sessionStorage so Restore mode survives
 * page refreshes and Spotify OAuth login redirects cleanly.
 * If the file exceeds safe sessionStorage limits, stores a lightweight re-upload reminder instead.
 */
export function saveSessionBackup(
  data: BeatHopBackupData,
  summary: RecomputedBackupSummary,
  fileName: string
): { persistedInline: boolean } {
  const store = safeSessionStorage();
  if (!store) return { persistedInline: false };

  const jsonText = JSON.stringify(data);
  const byteSize = new TextEncoder().encode(jsonText).byteLength;

  if (byteSize <= MAX_SESSION_BACKUP_BYTES) {
    try {
      const record: StoredSessionBackupRecord = {
        fileName,
        tooLargeForSession: false,
        summary,
        jsonText,
      };
      store.setItem(SESSION_BACKUP_KEY, JSON.stringify(record));
      return { persistedInline: true };
    } catch {
      // QuotaExceededError — fall through to lightweight metadata reminder
    }
  }

  try {
    const fallback: StoredSessionBackupRecord = {
      fileName,
      tooLargeForSession: true,
      summary,
    };
    store.setItem(SESSION_BACKUP_KEY, JSON.stringify(fallback));
  } catch {
    // ignore storage failures
  }
  return { persistedInline: false };
}

export function loadSessionBackup(): RestoredSessionBackup {
  const store = safeSessionStorage();
  if (!store) {
    return { data: null, summary: null, fileName: null, reuploadNotice: null };
  }
  const raw = store.getItem(SESSION_BACKUP_KEY);
  if (!raw) {
    return { data: null, summary: null, fileName: null, reuploadNotice: null };
  }
  try {
    const record = JSON.parse(raw) as StoredSessionBackupRecord;
    if (record.tooLargeForSession || !record.jsonText) {
      return {
        data: null,
        summary: record.summary ?? null,
        fileName: record.fileName ?? null,
        reuploadNotice: `Your previous backup file${record.fileName ? ` (“${record.fileName}”)` : ''} was too large to keep across page reloads. Re-select it to continue restoring.`,
      };
    }

    const validated = validateBackupJsonText(record.jsonText);
    if (!validated.ok) {
      store.removeItem(SESSION_BACKUP_KEY);
      return { data: null, summary: null, fileName: null, reuploadNotice: null };
    }

    return {
      data: validated.data,
      summary: validated.summary,
      fileName: record.fileName ?? null,
      reuploadNotice: null,
    };
  } catch {
    store.removeItem(SESSION_BACKUP_KEY);
    return { data: null, summary: null, fileName: null, reuploadNotice: null };
  }
}

export function clearSessionBackup(): void {
  const store = safeSessionStorage();
  if (!store) return;
  store.removeItem(SESSION_BACKUP_KEY);
}

export function clearAllAuthSessions(): void {
  clearAuthSession('source');
  clearAuthSession('destination');
  clearPendingAuthState();
  clearVerifiedClientId();
  clearSessionBackup();
  const store = safeSessionStorage();
  if (store) {
    store.removeItem(WORKSPACE_MODE_KEY);
  }
}

export function setPendingAuthState(pending: PendingAuthState): void {
  const store = safeSessionStorage();
  if (!store) {
    throw new Error('Browser sessionStorage is unavailable. Enable storage to sign in.');
  }
  store.setItem(PENDING_AUTH_KEY, JSON.stringify(pending));
}

export function peekPendingAuthState(): PendingAuthState | null {
  const store = safeSessionStorage();
  if (!store) return null;
  const raw = store.getItem(PENDING_AUTH_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PendingAuthState;
  } catch {
    store.removeItem(PENDING_AUTH_KEY);
    return null;
  }
}

/**
 * Atomically reads and deletes the one-use PKCE state so replays are impossible.
 */
export function takePendingAuthState(): PendingAuthState | null {
  const store = safeSessionStorage();
  if (!store) return null;
  const raw = store.getItem(PENDING_AUTH_KEY);
  store.removeItem(PENDING_AUTH_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PendingAuthState;
  } catch {
    return null;
  }
}

export function clearPendingAuthState(): void {
  const store = safeSessionStorage();
  if (!store) return;
  store.removeItem(PENDING_AUTH_KEY);
}
