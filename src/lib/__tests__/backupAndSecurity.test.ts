import { describe, expect, it } from 'vitest';
import {
  buildSanitizedErrorLogCsv,
  buildSanitizedErrorLogJson,
  exportMinimalBackupJson,
} from '../backup/backupExporter';
import {
  createSyntheticBackupFixture,
  validateBackupJsonText,
} from '../backup/backupValidator';
import { MAX_BACKUP_FILE_BYTES } from '../backup/backupSchema';
import { redactSensitiveStrings, sanitizeCsvCell } from '../backup/csvSanitizer';

describe('Backup Validation, Policy Gate, & CSV/Log Security', () => {
  it('validates synthetic fixture and recomputes exact counts from arrays', () => {
    const fixture = createSyntheticBackupFixture();
    const res = validateBackupJsonText(JSON.stringify(fixture));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.summary.likedSongs).toBe(3);
      expect(res.summary.playlists).toBe(1);
      expect(res.summary.playlistItems).toBe(4);
    }
  });

  it('rejects corrupted JSON, oversized files, credential keys, and category/URI mismatches', () => {
    expect(validateBackupJsonText('{ broken json').ok).toBe(false);

    // Oversized > 10MB
    const huge = 'a'.repeat(MAX_BACKUP_FILE_BYTES + 10);
    expect(validateBackupJsonText(huge).ok).toBe(false);

    // Credential / token fields strictly rejected
    const withToken = {
      ...createSyntheticBackupFixture(),
      accessToken: 'BQA-secret-token',
    };
    const tokenRes = validateBackupJsonText(JSON.stringify(withToken));
    expect(tokenRes.ok).toBe(false);

    // Category/URI mismatch (album URI inside likedSongs)
    const wrongUri = {
      ...createSyntheticBackupFixture(),
      likedSongs: ['spotify:album:4444444444444444444444'],
    };
    const mismatchRes = validateBackupJsonText(JSON.stringify(wrongUri));
    expect(mismatchRes.ok).toBe(false);

    // Unsupported schema version
    const badVersion = {
      ...createSyntheticBackupFixture(),
      schemaVersion: '9.9',
    };
    expect(validateBackupJsonText(JSON.stringify(badVersion)).ok).toBe(false);
  });

  it('blocks real-data JSON export by default (VITE_ENABLE_DATA_EXPORT != true)', () => {
    const realBackup = {
      ...createSyntheticBackupFixture(),
      synthetic: false,
    };
    expect(() => exportMinimalBackupJson(realBackup)).toThrow(/disabled by default/i);
  });

  it('neutralizes CSV formula injection payloads and redacts bearer/query tokens in exports', () => {
    expect(sanitizeCsvCell('=HYPERLINK("http://evil.example","click")')).toBe(
      `"'=HYPERLINK(""http://evil.example"",""click"")"`
    );
    expect(sanitizeCsvCell('+cmd|/C calc!A0')).toBe(`"'+cmd|/C calc!A0"`);
    expect(sanitizeCsvCell('-2+3')).toBe(`"'-2+3"`);
    expect(sanitizeCsvCell('@SUM(A1:A5)')).toBe(`"'@SUM(A1:A5)"`);
    expect(sanitizeCsvCell('   =1+1')).toBe(`"'   =1+1"`);

    const redacted = redactSensitiveStrings(
      'Failed with Bearer abc.def.123 and access_token=secret999&code=xyz'
    );
    expect(redacted).not.toContain('abc.def.123');
    expect(redacted).not.toContain('secret999');
    expect(redacted).not.toContain('xyz');

    const csv = buildSanitizedErrorLogCsv(
      [
        {
          category: 'playlists',
          containerName: '=EvilPlaylist()',
          itemName: 'Track with Bearer TOPSECRET123',
          reason: 'Local file',
        },
      ],
      []
    );
    expect(csv).toContain(`"'=EvilPlaylist()"`);
    expect(csv).not.toContain('TOPSECRET123');

    const jsonText = buildSanitizedErrorLogJson(
      [
        {
          category: 'playlists',
          itemName: 'refresh_token=SUPERSECRET',
          reason: 'Skipped',
        },
      ],
      []
    );
    expect(jsonText).not.toContain('SUPERSECRET');
  });
});
