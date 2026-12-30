import type {
  BeatHopBackupData,
  FailedItemEntry,
  ScannedSourceLibrary,
  SkippedItemEntry,
  VerificationReport,
} from '../../types/spotify';
import { isRealDataExportEnabled } from '../storage/localPrefs';
import { buildSafeCsv, redactSensitiveStrings } from './csvSanitizer';

function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * Builds a minimal URI-only backup object (zero tokens, artwork URLs, or extraneous profile info).
 */
export function buildMinimalBackupObject(
  scanned: ScannedSourceLibrary,
  options: { synthetic?: boolean } = {}
): BeatHopBackupData {
  return {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    ...(options.synthetic ? { synthetic: true } : {}),
    likedSongs: scanned.likedSongs.map((t) => t.uri),
    savedAlbums: scanned.savedAlbums.map((a) => a.uri),
    followedArtists: scanned.followedArtists.map((a) => a.uri),
    savedShows: scanned.savedShows.map((s) => s.uri),
    playlists: scanned.playlists
      .filter((p) => p.isOwnedBySource && p.validUris.length > 0)
      .map((p) => ({
        sourceId: p.id,
        name: p.name,
        description: p.description,
        isPublic: false,
        isCollaborative: p.isCollaborative,
        uris: [...p.validUris],
      })),
  };
}

export function exportMinimalBackupJson(backup: BeatHopBackupData): void {
  if (!backup.synthetic && !isRealDataExportEnabled()) {
    throw new Error(
      'Real-data JSON export is disabled by default until Spotify Developer Terms export compliance is confirmed (VITE_ENABLE_DATA_EXPORT=false).'
    );
  }
  const dateStamp = new Date().toISOString().slice(0, 10);
  const prefix = backup.synthetic ? 'beathop-synthetic-fixture' : 'beathop-backup';
  triggerDownload(
    `${prefix}-${dateStamp}.json`,
    JSON.stringify(backup, null, 2),
    'application/json;charset=utf-8'
  );
}

export function buildSanitizedErrorLogCsv(
  skippedItems: readonly SkippedItemEntry[],
  failedItems: readonly FailedItemEntry[]
): string {
  const headers = ['Type', 'Category', 'Container', 'ItemOrCount', 'Reason'];
  const rows: Array<readonly string[]> = [];

  for (const s of skippedItems) {
    rows.push([
      'skipped',
      s.category,
      s.containerName ?? '',
      s.itemName,
      s.reason,
    ]);
  }
  for (const f of failedItems) {
    rows.push([
      'failed',
      f.category,
      f.containerName ?? '',
      `${f.uris.length} URI(s)`,
      f.reason,
    ]);
  }

  return buildSafeCsv(headers, rows);
}

export function buildSanitizedErrorLogJson(
  skippedItems: readonly SkippedItemEntry[],
  failedItems: readonly FailedItemEntry[],
  verification?: VerificationReport | null
): string {
  const payload = {
    generatedAt: new Date().toISOString(),
    skippedCount: skippedItems.length,
    failedCount: failedItems.length,
    skipped: skippedItems.map((s) => ({
      category: s.category,
      containerName: s.containerName ? redactSensitiveStrings(s.containerName) : undefined,
      itemName: redactSensitiveStrings(s.itemName),
      reason: redactSensitiveStrings(s.reason),
    })),
    failed: failedItems.map((f) => ({
      category: f.category,
      containerName: f.containerName ? redactSensitiveStrings(f.containerName) : undefined,
      uriCount: f.uris.length,
      reason: redactSensitiveStrings(f.reason),
      retryable: f.retryable,
    })),
    verificationStatus: verification?.status ?? null,
    verificationNotes: verification?.notes.map(redactSensitiveStrings) ?? [],
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadErrorLog(
  skippedItems: readonly SkippedItemEntry[],
  failedItems: readonly FailedItemEntry[],
  format: 'csv' | 'json',
  verification?: VerificationReport | null
): void {
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === 'csv') {
    triggerDownload(
      `beathop-error-log-${stamp}.csv`,
      buildSanitizedErrorLogCsv(skippedItems, failedItems),
      'text/csv;charset=utf-8'
    );
    return;
  }
  triggerDownload(
    `beathop-error-log-${stamp}.json`,
    buildSanitizedErrorLogJson(skippedItems, failedItems, verification),
    'application/json;charset=utf-8'
  );
}
