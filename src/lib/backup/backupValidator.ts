import type { BeatHopBackupData } from '../../types/spotify';
import {
  BeatHopBackupSchema,
  FORBIDDEN_SECRET_KEYS,
  MAX_BACKUP_FILE_BYTES,
} from './backupSchema';

export interface RecomputedBackupSummary {
  likedSongs: number;
  savedAlbums: number;
  followedArtists: number;
  savedShows: number;
  playlists: number;
  playlistItems: number;
}

export type BackupValidationResult =
  | {
      ok: true;
      data: BeatHopBackupData;
      summary: RecomputedBackupSummary;
    }
  | {
      ok: false;
      error: string;
    };

function containsForbiddenKeys(value: unknown, depth = 0): string | null {
  if (depth > 8 || !value || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = containsForbiddenKeys(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_SECRET_KEYS.has(k)) {
      return k;
    }
    const nested = containsForbiddenKeys(v, depth + 1);
    if (nested) return nested;
  }
  return null;
}

export function validateBackupJsonText(rawText: string): BackupValidationResult {
  const byteSize = new TextEncoder().encode(rawText).byteLength;
  if (byteSize > MAX_BACKUP_FILE_BYTES) {
    return {
      ok: false,
      error: `Backup file exceeds the ${Math.round(MAX_BACKUP_FILE_BYTES / (1024 * 1024))} MB safety limit.`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'Invalid JSON syntax. Please upload a valid BeatHop schemaVersion 1.0 file.',
    };
  }

  const forbiddenKey = containsForbiddenKeys(parsed);
  if (forbiddenKey) {
    return {
      ok: false,
      error: `Rejected file containing sensitive or unsupported credential key "${forbiddenKey}".`,
    };
  }

  const checked = BeatHopBackupSchema.safeParse(parsed);
  if (!checked.success) {
    const firstIssue = checked.error.issues[0];
    const path = firstIssue?.path?.join('.') || 'root';
    return {
      ok: false,
      error: `Invalid backup structure at "${path}": ${firstIssue?.message ?? 'schema validation failed'}.`,
    };
  }

  const data: BeatHopBackupData = checked.data;

  // Always recompute counts directly from validated arrays — never trust external counters
  const summary: RecomputedBackupSummary = {
    likedSongs: data.likedSongs.length,
    savedAlbums: data.savedAlbums.length,
    followedArtists: data.followedArtists.length,
    savedShows: data.savedShows.length,
    playlists: data.playlists.length,
    playlistItems: data.playlists.reduce((acc, p) => acc + p.uris.length, 0),
  };

  return { ok: true, data, summary };
}

/**
 * Generates a synthetic non-Spotify test fixture for schema validation and offline UI previews.
 */
export function createSyntheticBackupFixture(): BeatHopBackupData {
  return {
    schemaVersion: '1.0',
    exportedAt: '2026-12-29T00:00:00.000Z',
    synthetic: true,
    likedSongs: [
      'spotify:track:1111111111111111111111',
      'spotify:track:2222222222222222222222',
      'spotify:track:3333333333333333333333',
    ],
    savedAlbums: ['spotify:album:4444444444444444444444'],
    followedArtists: ['spotify:artist:5555555555555555555555'],
    savedShows: ['spotify:show:6666666666666666666666'],
    playlists: [
      {
        sourceId: 'synthetic-pl-1',
        name: 'Sample Focus Mix (Synthetic)',
        description: 'Synthetic test fixture playlist with duplicate track and episode.',
        isPublic: false,
        isCollaborative: false,
        uris: [
          'spotify:track:1111111111111111111111',
          'spotify:track:2222222222222222222222',
          'spotify:track:1111111111111111111111',
          'spotify:episode:7777777777777777777777',
        ],
      },
    ],
  };
}
