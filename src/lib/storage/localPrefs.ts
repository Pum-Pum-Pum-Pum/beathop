import { clearAllAuthSessions } from './sessionStorage';
import { clearAllCheckpoints } from './indexedDb';

const CLIENT_ID_KEY = 'beathop_spotify_client_id';
const SETUP_COMPLETED_STEPS_KEY = 'beathop_setup_steps';

export const EXAMPLE_CLIENT_ID = '3a9f2c1b7e8d40563a9f2c1b7e8d4056';
export const CLIENT_ID_REGEX = /^[0-9a-f]{32}$/i;

function safeLocalStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export interface ClientIdValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
  isExampleId?: boolean;
}

export function validateClientId(rawInput: string): ClientIdValidationResult {
  const normalized = rawInput.trim();
  if (!normalized) {
    return {
      valid: false,
      normalized,
      error:
        'Paste your Spotify Client ID to continue. It is a 32-character code using letters a–f and numbers 0–9.',
    };
  }
  if (normalized.toLowerCase() === EXAMPLE_CLIENT_ID) {
    return {
      valid: false,
      normalized,
      isExampleId: true,
      error:
        'That is BeatHop’s example placeholder ID. Copy the real Client ID from your Spotify Developer Dashboard app settings.',
    };
  }
  if (!CLIENT_ID_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error:
        'A Spotify Client ID must be exactly 32 hexadecimal characters (letters a–f and digits 0–9). Do not paste the Client Secret or a URL.',
    };
  }
  return { valid: true, normalized: normalized.toLowerCase() };
}

export function getSavedClientId(): string {
  const store = safeLocalStorage();
  if (!store) return '';
  const value = store.getItem(CLIENT_ID_KEY) ?? '';
  return validateClientId(value).valid ? value.toLowerCase() : '';
}

export function saveClientId(clientId: string): void {
  const store = safeLocalStorage();
  if (!store) return;
  store.setItem(CLIENT_ID_KEY, clientId.trim().toLowerCase());
}

export function clearSavedClientId(): void {
  const store = safeLocalStorage();
  if (!store) return;
  store.removeItem(CLIENT_ID_KEY);
}

export function getSetupCompletedSteps(): number[] {
  const store = safeLocalStorage();
  if (!store) return [];
  try {
    const raw = store.getItem(SETUP_COMPLETED_STEPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is number => typeof v === 'number') : [];
  } catch {
    return [];
  }
}

export function saveSetupCompletedSteps(steps: number[]): void {
  const store = safeLocalStorage();
  if (!store) return;
  store.setItem(SETUP_COMPLETED_STEPS_KEY, JSON.stringify(Array.from(new Set(steps))));
}

export function isRealDataExportEnabled(): boolean {
  return import.meta.env.VITE_ENABLE_DATA_EXPORT === 'true';
}

export async function clearAllLocalData(): Promise<void> {
  clearAllAuthSessions();
  clearSavedClientId();
  const store = safeLocalStorage();
  if (store) {
    store.removeItem(SETUP_COMPLETED_STEPS_KEY);
  }
  await clearAllCheckpoints();
}
