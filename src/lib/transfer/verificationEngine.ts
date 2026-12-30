import type {
  CategorySelection,
  ComparisonPlan,
  LibraryOnlyCategory,
  TransferCategory,
  TransferCheckpoint,
  VerificationCategoryResult,
  VerificationReport,
} from '../../types/spotify';
import { fetchAllPlaylistItemsRaw } from '../spotify/pagination';
import { SpotifyQuotaExceededError } from '../spotify/retryPolicy';
import { chunkArray, LIBRARY_BATCH_LIMIT, type SpotifyClient } from '../spotify/spotifyClient';
import { persistPausedState } from './checkpointManager';
import { parsePlaylistEntry } from './libraryScanner';

function emptyResult(
  category: TransferCategory,
  alreadyPresent: number,
  skipped: number,
  failed: number
): VerificationCategoryResult {
  return {
    category,
    verifiedAdded: 0,
    alreadyPresent,
    skipped,
    failed,
    unverified: 0,
  };
}

/**
 * Verifies destination membership and ordered playlist entries after transfer.
 * Reports verifiedAdded, alreadyPresent, skipped, failed, and unverified separately.
 * If QUOTA_EXCEEDED hits during verification, marks checkpoint `pending_verification`.
 */
export async function verifyTransferResult(
  client: SpotifyClient,
  plan: ComparisonPlan,
  checkpoint: TransferCheckpoint,
  selection: CategorySelection,
  signal?: AbortSignal
): Promise<{ report: VerificationReport; checkpoint: TransferCheckpoint }> {
  const categories: Record<TransferCategory, VerificationCategoryResult> = {
    likedSongs: emptyResult(
      'likedSongs',
      plan.categories.likedSongs.alreadyExistsCount,
      checkpoint.skippedItems.filter((s) => s.category === 'likedSongs').length,
      checkpoint.failedItems.filter((f) => f.category === 'likedSongs').length
    ),
    savedAlbums: emptyResult(
      'savedAlbums',
      plan.categories.savedAlbums.alreadyExistsCount,
      checkpoint.skippedItems.filter((s) => s.category === 'savedAlbums').length,
      checkpoint.failedItems.filter((f) => f.category === 'savedAlbums').length
    ),
    followedArtists: emptyResult(
      'followedArtists',
      plan.categories.followedArtists.alreadyExistsCount,
      checkpoint.skippedItems.filter((s) => s.category === 'followedArtists').length,
      checkpoint.failedItems.filter((f) => f.category === 'followedArtists').length
    ),
    savedShows: emptyResult(
      'savedShows',
      plan.categories.savedShows.alreadyExistsCount,
      checkpoint.skippedItems.filter((s) => s.category === 'savedShows').length,
      checkpoint.failedItems.filter((f) => f.category === 'savedShows').length
    ),
    playlists: emptyResult(
      'playlists',
      plan.categories.playlists.alreadyExistsCount,
      checkpoint.skippedItems.filter((s) => s.category === 'playlists').length,
      checkpoint.failedItems.filter((f) => f.category === 'playlists').length
    ),
  };

  const notes: string[] = [];
  let updatedCheckpoint = checkpoint;

  try {
    // 1. Verify library categories via GET /v1/me/library/contains (40-URI batches)
    const libCats: LibraryOnlyCategory[] = [
      'likedSongs',
      'savedAlbums',
      'followedArtists',
      'savedShows',
    ];

    for (const cat of libCats) {
      if (!selection[cat]) continue;
      const expectedUris = plan.categories[cat].missingUris;
      if (expectedUris.length === 0) continue;

      const batches = chunkArray(expectedUris, LIBRARY_BATCH_LIMIT);
      for (const batch of batches) {
        const flags = await client.checkLibraryContainsBatch('destination', batch, signal);
        flags.forEach((present) => {
          if (present) {
            categories[cat].verifiedAdded += 1;
          } else {
            categories[cat].unverified += 1;
          }
        });
      }
    }

    // 2. Verify playlists (followed via /me/library/contains; copied via ordered item comparison)
    if (selection.playlists) {
      const targetPlaylists = plan.playlists.filter(
        (pl) =>
          pl.selected &&
          pl.action !== 'skip' &&
          pl.conflictResolution !== 'skip' &&
          pl.conflictResolution !== 'review_later'
      );

      for (const pl of targetPlaylists) {
        if (pl.action === 'follow') {
          const [present] = await client.checkLibraryContainsBatch(
            'destination',
            [pl.sourceUri],
            signal
          );
          if (present) {
            categories.playlists.verifiedAdded += 1;
          } else {
            categories.playlists.unverified += 1;
            notes.push(`Followed playlist "${pl.sourceName}" could not be confirmed in library.`);
          }
          continue;
        }

        const destId = checkpoint.playlistIdMap[pl.sourcePlaylistId];
        if (!destId) {
          categories.playlists.unverified += 1;
          notes.push(`Playlist "${pl.sourceName}" has no mapped destination ID.`);
          continue;
        }

        const destRaw = await fetchAllPlaylistItemsRaw(client, 'destination', destId, signal);
        const destValidUris: string[] = [];
        for (const row of destRaw) {
          const parsed = parsePlaylistEntry(row);
          if (parsed.kind === 'valid') {
            destValidUris.push(parsed.uri);
          }
        }

        if (pl.action === 'copy') {
          const matchesOrderAndRepeats =
            destValidUris.length === pl.orderedValidUris.length &&
            destValidUris.every((uri, idx) => uri === pl.orderedValidUris[idx]);
          if (matchesOrderAndRepeats) {
            categories.playlists.verifiedAdded += 1;
          } else {
            categories.playlists.unverified += 1;
            notes.push(
              `Playlist "${pl.sourceName}" expected ${pl.orderedValidUris.length} ordered items, found ${destValidUris.length}.`
            );
          }
        } else {
          // merge_missing: confirm every expected URI exists in destination
          const destSet = new Set(destValidUris);
          const allPresent = pl.orderedValidUris.every((u) => destSet.has(u));
          if (allPresent) {
            categories.playlists.verifiedAdded += 1;
          } else {
            categories.playlists.unverified += 1;
            notes.push(`Merged playlist "${pl.sourceName}" is missing one or more items.`);
          }
        }
      }
    }

    const hasUnverifiedOrFailed = Object.values(categories).some(
      (c) => c.unverified > 0 || c.failed > 0
    );

    return {
      report: {
        status: hasUnverifiedOrFailed ? 'partial' : 'verified',
        verifiedAt: Date.now(),
        categories,
        notes,
      },
      checkpoint: updatedCheckpoint,
    };
  } catch (err) {
    if (err instanceof SpotifyQuotaExceededError) {
      // Mark job pending_verification cleanly without failing the completed transfer
      const retryAfterUntil =
        err.retryAfterSeconds !== null ? Date.now() + err.retryAfterSeconds * 1000 : undefined;
      updatedCheckpoint = await persistPausedState(checkpoint, {
        status: 'pending_verification',
        retryAfterUntil,
      });
      notes.push(
        'Spotify quota was reached during post-transfer verification. Your transferred items remain saved; run verification again once quota resets.'
      );
      return {
        report: {
          status: 'pending_verification',
          verifiedAt: Date.now(),
          categories,
          notes,
        },
        checkpoint: updatedCheckpoint,
      };
    }
    throw err;
  }
}
