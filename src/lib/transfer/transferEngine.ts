import type {
  AuthSession,
  CategoryLiveProgress,
  CategorySelection,
  ComparisonPlan,
  DestinationPlaylistSummary,
  FailedItemEntry,
  LibraryOnlyCategory,
  PlaylistPlanItem,
  QuotaHaltNotice,
  ReconcilePrompt,
  SanitizedLogEntry,
  TransferCategory,
  TransferCheckpoint,
} from '../../types/spotify';
import { assertDistinctAccounts } from '../auth/accountManager';
import { checkGrantedScopes } from '../auth/pkce';
import { ReauthRequiredError } from '../auth/tokenManager';
import { fetchAllPlaylistItemsRaw, fetchAllPlaylistsRaw } from '../spotify/pagination';
import {
  SpotifyApiError,
  SpotifyQuotaExceededError,
  UncertainWriteError,
} from '../spotify/retryPolicy';
import {
  chunkArray,
  LIBRARY_BATCH_LIMIT,
  PLAYLIST_ITEMS_BATCH_LIMIT,
  type SpotifyClient,
} from '../spotify/spotifyClient';
import { CheckpointPersistenceError } from '../storage/indexedDb';
import {
  createInitialCheckpoint,
  persistConfirmedState,
  persistPausedState,
  persistPendingOperation,
  validateCheckpointForResume,
} from './checkpointManager';
import { sha256Hex } from './comparisonEngine';
import { getRequiredScopesForPlan } from './conflictResolver';
import { parsePlaylistEntry } from './libraryScanner';
import { acquireTransferLock } from './tabLock';

export class TransferLockConflictError extends Error {
  constructor() {
    super(
      'Another BeatHop tab is already running a transfer. Finish or pause that tab first to prevent duplicate writes.'
    );
    this.name = 'TransferLockConflictError';
  }
}

export class ResumeBlockedError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ResumeBlockedError';
    this.code = code;
  }
}

export interface TransferCallbacks {
  onProgress?: (progress: Record<TransferCategory, CategoryLiveProgress>) => void;
  onCheckpoint?: (checkpoint: TransferCheckpoint) => void;
  onLog?: (entry: SanitizedLogEntry) => void;
  onQuotaHalt?: (notice: QuotaHaltNotice) => void;
  onReauthRequired?: (role: 'source' | 'destination', message: string) => void;
  onReconcileNeeded?: (prompt: ReconcilePrompt) => void;
}

export interface RunTransferParams {
  client: SpotifyClient;
  clientId: string;
  sourceSession: AuthSession;
  destinationSession: AuthSession;
  selection: CategorySelection;
  plan: ComparisonPlan;
  existingCheckpoint?: TransferCheckpoint | null;
  /** Optional user choice resolving a previous ambiguous playlist create. */
  resolvedDestinationPlaylistMap?: Record<string, string>;
  signal?: AbortSignal;
  callbacks?: TransferCallbacks;
  lockOwnerId?: string;
}

export interface TransferRunResult {
  checkpoint: TransferCheckpoint;
  completed: boolean;
}

function makeLog(
  level: SanitizedLogEntry['level'],
  message: string
): SanitizedLogEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    level,
    message,
  };
}

function arraysEqualExact(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function createProgressSnapshot(
  plan: ComparisonPlan,
  checkpoint: TransferCheckpoint,
  activeCategory?: TransferCategory,
  activeLabel?: string
): Record<TransferCategory, CategoryLiveProgress> {
  const categories: TransferCategory[] = [
    'likedSongs',
    'playlists',
    'savedAlbums',
    'followedArtists',
    'savedShows',
  ];

  const record = {} as Record<TransferCategory, CategoryLiveProgress>;

  for (const cat of categories) {
    const diff = plan.categories[cat];
    const total = diff.toTransferCount;
    const transferred = checkpoint.confirmedCounts[cat] ?? 0;
    const skipped = checkpoint.skippedItems.filter((s) => s.category === cat).length;
    const failed = checkpoint.failedItems.filter((f) => f.category === cat).length;

    let status: CategoryLiveProgress['status'] = 'pending';
    if (total === 0) {
      status = 'completed';
    } else if (checkpoint.status === 'quota_halted' && cat === activeCategory) {
      status = 'quota_halted';
    } else if (checkpoint.status === 'paused' && cat === activeCategory) {
      status = 'paused';
    } else if (transferred >= total) {
      status = 'completed';
    } else if (cat === activeCategory) {
      status = 'running';
    }

    record[cat] = {
      category: cat,
      status,
      transferred,
      total,
      alreadyExists: diff.alreadyExistsCount,
      skipped,
      failed,
      activeLabel: cat === activeCategory ? activeLabel : undefined,
    };
  }

  return record;
}

/**
 * Reconciles a pending `POST /me/playlists` operation whose HTTP response was lost.
 */
async function reconcilePendingPlaylistCreate(
  client: SpotifyClient,
  checkpoint: TransferCheckpoint,
  signal?: AbortSignal
): Promise<
  | { outcome: 'confirmed'; destinationPlaylistId: string; snapshotId?: string }
  | { outcome: 'confirmed_absent' }
  | { outcome: 'ambiguous'; prompt: ReconcilePrompt }
> {
  const pending = checkpoint.pendingOperation;
  if (!pending || pending.kind !== 'create_playlist') {
    return { outcome: 'confirmed_absent' };
  }

  const rawDest = await fetchAllPlaylistsRaw(client, 'destination', signal);
  const destSummaries: DestinationPlaylistSummary[] = rawDest.map((p) => ({
    id: p.id,
    uri: p.uri || `spotify:playlist:${p.id}`,
    name: p.name || 'Untitled Playlist',
    ownerId: p.owner?.id ?? '',
    isPublic: Boolean(p.public),
    isCollaborative: Boolean(p.collaborative),
    snapshotId: p.snapshot_id ?? '',
    total: p.items?.total ?? p.tracks?.total ?? 0,
  }));

  const knownBefore = new Set(pending.knownDestinationIdsBefore);
  const matchingByName = destSummaries.filter(
    (p) => p.name.trim().toLowerCase() === pending.playlistName.trim().toLowerCase()
  );
  const newlyAppearedMatches = matchingByName.filter((p) => !knownBefore.has(p.id));

  // If multiple playlists share the same name or multiple new matches appeared, pause for explicit choice
  if (matchingByName.length > 1 || newlyAppearedMatches.length > 1) {
    return {
      outcome: 'ambiguous',
      prompt: {
        kind: 'ambiguous_playlist_create',
        sourcePlaylistId: pending.sourcePlaylistId,
        playlistName: pending.playlistName,
        message: `Playlist creation response for "${pending.playlistName}" was lost and multiple playlists with that name exist on the destination account. Choose which playlist to use or create a separate copy before continuing.`,
        candidates: matchingByName,
      },
    };
  }

  if (newlyAppearedMatches.length === 1) {
    return {
      outcome: 'confirmed',
      destinationPlaylistId: newlyAppearedMatches[0].id,
      snapshotId: newlyAppearedMatches[0].snapshotId,
    };
  }

  // Zero new playlists appeared and no name ambiguity — confirmed not created
  return { outcome: 'confirmed_absent' };
}

/**
 * Reconciles a pending `POST /playlists/{id}/items` batch whose HTTP response was lost.
 * Reads exact positions from destination and compares ordered URIs (preserving repetitions).
 */
async function reconcilePendingPlaylistAppend(
  client: SpotifyClient,
  checkpoint: TransferCheckpoint,
  signal?: AbortSignal
): Promise<
  | { outcome: 'confirmed' }
  | { outcome: 'confirmed_absent' }
  | { outcome: 'conflict'; prompt: ReconcilePrompt }
> {
  const pending = checkpoint.pendingOperation;
  if (!pending || pending.kind !== 'append_playlist_items') {
    return { outcome: 'confirmed_absent' };
  }

  const page = await client.getPlaylistItemsPage(
    'destination',
    pending.destinationPlaylistId,
    pending.expectedPosition,
    PLAYLIST_ITEMS_BATCH_LIMIT,
    signal
  );

  const actualUris: string[] = [];
  for (const rawEntry of page.items) {
    const parsed = parsePlaylistEntry(rawEntry);
    if (parsed.kind === 'valid') {
      actualUris.push(parsed.uri);
    }
  }

  const expectedSlice = pending.batchUris;
  const candidateSlice = actualUris.slice(0, expectedSlice.length);

  if (arraysEqualExact(candidateSlice, expectedSlice)) {
    return { outcome: 'confirmed' };
  }

  // Confirmed absent only when destination ends exactly at expectedPosition (nothing written after it)
  if (actualUris.length === 0 && page.total === pending.expectedPosition) {
    return { outcome: 'confirmed_absent' };
  }

  return {
    outcome: 'conflict',
    prompt: {
      kind: 'conflicting_playlist_append',
      sourcePlaylistId: pending.sourcePlaylistId,
      destinationPlaylistId: pending.destinationPlaylistId,
      playlistName: pending.playlistName,
      expectedPosition: pending.expectedPosition,
      message: `Destination playlist "${pending.playlistName}" changed unexpectedly around position ${pending.expectedPosition} during an interrupted append. Paused for manual review to prevent duplicate tracks.`,
    },
  };
}

export async function runTransfer(params: RunTransferParams): Promise<TransferRunResult> {
  const {
    client,
    clientId,
    sourceSession,
    destinationSession,
    selection,
    plan,
    signal,
    callbacks,
  } = params;

  // 1. Validate distinct immutable account_ids (zero writes if same account)
  assertDistinctAccounts(sourceSession, destinationSession);

  // 2. Validate destination has all required granted scopes before ANY write
  const requiredDestScopes = getRequiredScopesForPlan(plan, selection);
  const scopeCheck = checkGrantedScopes(destinationSession.grantedScopes, requiredDestScopes);
  if (!scopeCheck.ok) {
    throw new SpotifyApiError({
      status: 403,
      endpoint: '/transfer',
      isInsufficientScope: true,
      message: `Destination account is missing required Spotify permissions: ${scopeCheck.missing.join(', ')}. Reconnect Destination to grant these scopes.`,
    });
  }

  // 3. Validate existing checkpoint if resuming
  let checkpoint: TransferCheckpoint;
  if (params.existingCheckpoint) {
    const resumeCheck = validateCheckpointForResume(params.existingCheckpoint, {
      clientId,
      sourceAccountId: sourceSession.profile.accountId,
      destinationAccountId: destinationSession.profile.accountId,
      currentPlanHash: plan.planHash,
    });
    if (!resumeCheck.ok) {
      throw new ResumeBlockedError(resumeCheck.code, resumeCheck.message);
    }
    checkpoint = {
      ...params.existingCheckpoint,
      status: 'running',
      reconcilePrompt: undefined,
      retryAfterUntil: undefined,
      playlistIdMap: {
        ...params.existingCheckpoint.playlistIdMap,
        ...(params.resolvedDestinationPlaylistMap ?? {}),
      },
    };
  } else {
    checkpoint = createInitialCheckpoint(clientId, plan);
  }

  // 4. Acquire single-tab writer lock before performing any write
  const lock = await acquireTransferLock(params.lockOwnerId);
  if (!lock.acquired) {
    throw new TransferLockConflictError();
  }

  const emitProgress = (activeCategory?: TransferCategory, activeLabel?: string) => {
    callbacks?.onProgress?.(
      createProgressSnapshot(plan, checkpoint, activeCategory, activeLabel)
    );
  };
  const emitCheckpoint = (cp: TransferCheckpoint) => {
    checkpoint = cp;
    callbacks?.onCheckpoint?.(cp);
  };
  const log = (level: SanitizedLogEntry['level'], message: string) => {
    callbacks?.onLog?.(makeLog(level, message));
  };

  try {
    // 5. Reconcile any unfinished pending operation from an interrupted run
    if (checkpoint.pendingOperation) {
      const pending = checkpoint.pendingOperation;
      log('warn', `Reconciling interrupted operation (${pending.kind}) before resuming...`);

      if (pending.kind === 'save_library') {
        const flags = await client.checkLibraryContainsBatch(
          'destination',
          pending.batchUris,
          signal
        );
        const stillMissing = pending.batchUris.filter((_, idx) => !flags[idx]);
        if (stillMissing.length > 0) {
          await client.saveLibraryBatch('destination', stillMissing, signal);
        }
        const newCursor = pending.batchStartIndex + pending.batchUris.length;
        emitCheckpoint(
          await persistConfirmedState(checkpoint, {
            category: pending.category,
            libraryCursor: {
              ...checkpoint.libraryCursor,
              [pending.category]: Math.max(checkpoint.libraryCursor[pending.category], newCursor),
            },
            confirmedCounts: {
              ...checkpoint.confirmedCounts,
              [pending.category]: Math.max(checkpoint.confirmedCounts[pending.category], newCursor),
            },
            lastConfirmedIndex: newCursor,
          })
        );
        log('info', `Reconciled interrupted ${pending.category} batch cleanly.`);
      } else if (pending.kind === 'follow_playlist') {
        const flags = await client.checkLibraryContainsBatch(
          'destination',
          [pending.playlistUri],
          signal
        );
        if (!flags[0]) {
          await client.saveLibraryBatch('destination', [pending.playlistUri], signal);
        }
        const completedSet = new Set(checkpoint.completedPlaylistIds);
        completedSet.add(pending.sourcePlaylistId);
        emitCheckpoint(
          await persistConfirmedState(checkpoint, {
            category: 'playlists',
            completedPlaylistIds: Array.from(completedSet),
            confirmedCounts: {
              ...checkpoint.confirmedCounts,
              playlists: completedSet.size,
            },
          })
        );
      } else if (pending.kind === 'create_playlist') {
        // If user already supplied an explicit resolution, adopt it directly
        const userResolved = params.resolvedDestinationPlaylistMap?.[pending.sourcePlaylistId];
        if (userResolved) {
          emitCheckpoint(
            await persistConfirmedState(checkpoint, {
              category: 'playlists',
              sourcePlaylistId: pending.sourcePlaylistId,
              destinationPlaylistId: userResolved,
              playlistIdMap: {
                ...checkpoint.playlistIdMap,
                [pending.sourcePlaylistId]: userResolved,
              },
            })
          );
        } else {
          const rec = await reconcilePendingPlaylistCreate(client, checkpoint, signal);
          if (rec.outcome === 'confirmed') {
            emitCheckpoint(
              await persistConfirmedState(checkpoint, {
                category: 'playlists',
                sourcePlaylistId: pending.sourcePlaylistId,
                destinationPlaylistId: rec.destinationPlaylistId,
                lastSnapshotId: rec.snapshotId,
                playlistIdMap: {
                  ...checkpoint.playlistIdMap,
                  [pending.sourcePlaylistId]: rec.destinationPlaylistId,
                },
              })
            );
            log(
              'info',
              `Confirmed playlist "${pending.playlistName}" was created before disconnect — reusing it without duplicates.`
            );
          } else if (rec.outcome === 'ambiguous') {
            emitCheckpoint(
              await persistPausedState(checkpoint, {
                status: 'reconcile_needed',
                reconcilePrompt: rec.prompt,
              })
            );
            callbacks?.onReconcileNeeded?.(rec.prompt);
            emitProgress('playlists', `Paused: reconcile "${pending.playlistName}"`);
            return { checkpoint, completed: false };
          } else {
            // Confirmed absent: clear pending op so normal playlist loop creates it
            emitCheckpoint(await persistConfirmedState(checkpoint, {}));
          }
        }
      } else if (pending.kind === 'append_playlist_items') {
        const rec = await reconcilePendingPlaylistAppend(client, checkpoint, signal);
        if (rec.outcome === 'confirmed') {
          const newCursor = pending.batchStartIndex + pending.batchUris.length;
          emitCheckpoint(
            await persistConfirmedState(checkpoint, {
              category: 'playlists',
              sourcePlaylistId: pending.sourcePlaylistId,
              destinationPlaylistId: pending.destinationPlaylistId,
              playlistItemCursor: {
                ...checkpoint.playlistItemCursor,
                [pending.sourcePlaylistId]: newCursor,
              },
              lastConfirmedIndex: newCursor,
            })
          );
          log(
            'info',
            `Verified ${pending.batchUris.length} items already appended to "${pending.playlistName}" — resuming from next batch.`
          );
        } else if (rec.outcome === 'conflict') {
          emitCheckpoint(
            await persistPausedState(checkpoint, {
              status: 'reconcile_needed',
              reconcilePrompt: rec.prompt,
            })
          );
          callbacks?.onReconcileNeeded?.(rec.prompt);
          emitProgress('playlists', `Paused: review "${pending.playlistName}"`);
          return { checkpoint, completed: false };
        } else {
          // Confirmed absent: clear pending so loop writes this batch cleanly
          emitCheckpoint(await persistConfirmedState(checkpoint, {}));
        }
      }
    }

    // 6. Execute library categories (40-URI PUT /v1/me/library batches)
    const libraryCategories: LibraryOnlyCategory[] = [
      'likedSongs',
      'savedAlbums',
      'followedArtists',
      'savedShows',
    ];

    for (const cat of libraryCategories) {
      if (!selection[cat]) continue;
      const missingUris = plan.categories[cat].missingUris;
      const startCursor = checkpoint.libraryCursor[cat] ?? 0;

      if (missingUris.length === 0 || startCursor >= missingUris.length) {
        emitProgress(cat);
        continue;
      }

      emitProgress(cat, `Copying ${cat}`);
      const remaining = missingUris.slice(startCursor);
      const batches = chunkArray(remaining, LIBRARY_BATCH_LIMIT);
      let cursor = startCursor;

      for (const batch of batches) {
        if (signal?.aborted) {
          emitCheckpoint(await persistPausedState(checkpoint, { status: 'paused', category: cat }));
          emitProgress(cat, 'Paused');
          log('warn', 'Transfer paused cleanly. Confirmed writes remain on your destination account.');
          return { checkpoint, completed: false };
        }

        const batchDigest = await sha256Hex(batch.join(','));
        // Fail-closed: persist pending op BEFORE transmitting write
        emitCheckpoint(
          await persistPendingOperation(checkpoint, {
            kind: 'save_library',
            category: cat,
            batchStartIndex: cursor,
            batchUris: batch,
            batchDigest,
            createdAt: Date.now(),
          })
        );

        await client.saveLibraryBatch('destination', batch, signal);

        cursor += batch.length;
        emitCheckpoint(
          await persistConfirmedState(checkpoint, {
            category: cat,
            libraryCursor: {
              ...checkpoint.libraryCursor,
              [cat]: cursor,
            },
            confirmedCounts: {
              ...checkpoint.confirmedCounts,
              [cat]: cursor,
            },
            lastConfirmedIndex: cursor,
          })
        );
        emitProgress(cat, `${cursor} / ${missingUris.length}`);
      }
      log('success', `Copied ${missingUris.length} ${cat} items.`);
    }

    // 7. Execute playlists
    if (selection.playlists) {
      const actionablePlaylists = plan.playlists.filter(
        (pl) =>
          pl.selected &&
          pl.action !== 'skip' &&
          pl.conflictResolution !== 'skip' &&
          pl.conflictResolution !== 'review_later'
      );

      for (const pl of actionablePlaylists) {
        if (checkpoint.completedPlaylistIds.includes(pl.sourcePlaylistId)) {
          continue;
        }

        if (signal?.aborted) {
          emitCheckpoint(
            await persistPausedState(checkpoint, { status: 'paused', category: 'playlists' })
          );
          emitProgress('playlists', 'Paused');
          log('warn', 'Transfer paused cleanly between playlists.');
          return { checkpoint, completed: false };
        }

        emitProgress('playlists', `Processing "${pl.sourceName}"`);

        if (pl.action === 'follow') {
          emitCheckpoint(
            await persistPendingOperation(checkpoint, {
              kind: 'follow_playlist',
              sourcePlaylistId: pl.sourcePlaylistId,
              playlistUri: pl.sourceUri,
              playlistName: pl.sourceName,
              createdAt: Date.now(),
            })
          );
          await client.saveLibraryBatch('destination', [pl.sourceUri], signal);
          const done = Array.from(
            new Set([...checkpoint.completedPlaylistIds, pl.sourcePlaylistId])
          );
          emitCheckpoint(
            await persistConfirmedState(checkpoint, {
              category: 'playlists',
              sourcePlaylistId: pl.sourcePlaylistId,
              completedPlaylistIds: done,
              confirmedCounts: {
                ...checkpoint.confirmedCounts,
                playlists: done.length,
              },
            })
          );
          log('success', `Followed playlist "${pl.sourceName}".`);
          emitProgress('playlists', `Followed "${pl.sourceName}"`);
          continue;
        }

        // Copy or Merge Missing
        const result = await executeCopyOrMergePlaylist({
          client,
          pl,
          checkpoint,
          signal,
          onCheckpoint: emitCheckpoint,
          onProgress: (label) => emitProgress('playlists', label),
          onLog: log,
          onReconcileNeeded: callbacks?.onReconcileNeeded,
        });

        if (result.paused) {
          return { checkpoint, completed: false };
        }
      }
    }

    emitCheckpoint(
      await persistConfirmedState(checkpoint, {
        status: 'completed',
      })
    );
    emitProgress();
    log('success', 'All selected transfers completed. Ready for verification.');
    return { checkpoint, completed: true };
  } catch (err) {
    if (err instanceof SpotifyQuotaExceededError) {
      const retryAfterUntil =
        err.retryAfterSeconds !== null ? Date.now() + err.retryAfterSeconds * 1000 : undefined;
      const notice: QuotaHaltNotice = {
        haltedAt: Date.now(),
        retryAfterSeconds: err.retryAfterSeconds,
        retryAfterUntil: retryAfterUntil ?? null,
        message: err.message,
      };
      emitCheckpoint(
        await persistPausedState(checkpoint, {
          status: 'quota_halted',
          retryAfterUntil,
        })
      );
      callbacks?.onQuotaHalt?.(notice);
      log(
        'error',
        err.retryAfterSeconds !== null
          ? `Spotify QUOTA_EXCEEDED — transfer halted & checkpoint saved. Retry after ~${err.retryAfterSeconds}s.`
          : 'Spotify QUOTA_EXCEEDED — transfer halted & checkpoint saved. Wait time unavailable; retry later.'
      );
      emitProgress(checkpoint.category, 'Halted — Spotify Quota');
      return { checkpoint, completed: false };
    }

    if (err instanceof ReauthRequiredError) {
      emitCheckpoint(
        await persistPausedState(checkpoint, {
          status: 'reauth_required',
        })
      );
      callbacks?.onReauthRequired?.(err.role, err.message);
      log('warn', err.message);
      return { checkpoint, completed: false };
    }

    if (err instanceof CheckpointPersistenceError) {
      log('error', err.message);
      throw err;
    }

    if (err instanceof DOMException && err.name === 'AbortError') {
      emitCheckpoint(await persistPausedState(checkpoint, { status: 'paused' }));
      log('warn', 'Transfer paused cleanly.');
      return { checkpoint, completed: false };
    }

    throw err;
  } finally {
    lock.release();
  }
}

async function executeCopyOrMergePlaylist(params: {
  client: SpotifyClient;
  pl: PlaylistPlanItem;
  checkpoint: TransferCheckpoint;
  signal?: AbortSignal;
  onCheckpoint: (cp: TransferCheckpoint) => void;
  onProgress: (label: string) => void;
  onLog: (level: SanitizedLogEntry['level'], msg: string) => void;
  onReconcileNeeded?: (prompt: ReconcilePrompt) => void;
}): Promise<{ paused: boolean }> {
  const { client, pl, signal, onCheckpoint, onProgress, onLog, onReconcileNeeded } = params;
  let cp = params.checkpoint;
  const updateCp = (next: TransferCheckpoint) => {
    cp = next;
    onCheckpoint(next);
  };

  let destPlaylistId =
    cp.playlistIdMap[pl.sourcePlaylistId] ??
    (pl.action === 'merge_missing' ? pl.targetDestinationPlaylistId : undefined);

  let baseOffset = 0;
  let urisToAppend = [...pl.orderedValidUris];

  if (pl.action === 'merge_missing') {
    if (!destPlaylistId) {
      throw new Error(
        `Playlist "${pl.sourceName}" is configured to merge, but no destination playlist was selected.`
      );
    }
    const existingRaw = await fetchAllPlaylistItemsRaw(client, 'destination', destPlaylistId, signal);
    const existingSet = new Set<string>();
    for (const row of existingRaw) {
      const parsed = parsePlaylistEntry(row);
      if (parsed.kind === 'valid') existingSet.add(parsed.uri);
    }
    baseOffset = existingRaw.length;
    urisToAppend = pl.orderedValidUris.filter((u) => !existingSet.has(u));
    updateCp(
      await persistConfirmedState(cp, {
        playlistIdMap: { ...cp.playlistIdMap, [pl.sourcePlaylistId]: destPlaylistId },
      })
    );
  } else if (!destPlaylistId) {
    // Capture destination playlist IDs before POST /me/playlists so uncertain writes can reconcile
    const destBefore = await fetchAllPlaylistsRaw(client, 'destination', signal);
    const knownIdsBefore = destBefore.map((p) => p.id);

    updateCp(
      await persistPendingOperation(cp, {
        kind: 'create_playlist',
        sourcePlaylistId: pl.sourcePlaylistId,
        playlistName: pl.sourceName,
        isPublic: pl.makePublic,
        knownDestinationIdsBefore: knownIdsBefore,
        createdAt: Date.now(),
      })
    );

    try {
      const created = await client.createPlaylist(
        'destination',
        {
          name: pl.sourceName,
          description: pl.sourceDescription,
          isPublic: pl.makePublic,
        },
        signal
      );
      destPlaylistId = created.id;
      updateCp(
        await persistConfirmedState(cp, {
          category: 'playlists',
          sourcePlaylistId: pl.sourcePlaylistId,
          destinationPlaylistId: created.id,
          lastSnapshotId: created.snapshot_id,
          playlistIdMap: { ...cp.playlistIdMap, [pl.sourcePlaylistId]: created.id },
        })
      );
      onLog(
        'info',
        `Created ${pl.makePublic ? 'public' : 'private'} playlist "${pl.sourceName}".`
      );
    } catch (err) {
      if (err instanceof UncertainWriteError) {
        onLog(
          'warn',
          `Uncertain create response for "${pl.sourceName}" — reconciling destination before retrying...`
        );
        const rec = await reconcilePendingPlaylistCreate(client, cp, signal);
        if (rec.outcome === 'confirmed') {
          destPlaylistId = rec.destinationPlaylistId;
          updateCp(
            await persistConfirmedState(cp, {
              category: 'playlists',
              sourcePlaylistId: pl.sourcePlaylistId,
              destinationPlaylistId: rec.destinationPlaylistId,
              lastSnapshotId: rec.snapshotId,
              playlistIdMap: {
                ...cp.playlistIdMap,
                [pl.sourcePlaylistId]: rec.destinationPlaylistId,
              },
            })
          );
        } else if (rec.outcome === 'ambiguous') {
          updateCp(
            await persistPausedState(cp, {
              status: 'reconcile_needed',
              reconcilePrompt: rec.prompt,
            })
          );
          onReconcileNeeded?.(rec.prompt);
          onProgress(`Paused: reconcile "${pl.sourceName}"`);
          return { paused: true };
        } else {
          // Confirmed absent — retry creation once safely
          const created = await client.createPlaylist(
            'destination',
            {
              name: pl.sourceName,
              description: pl.sourceDescription,
              isPublic: pl.makePublic,
            },
            signal
          );
          destPlaylistId = created.id;
          updateCp(
            await persistConfirmedState(cp, {
              category: 'playlists',
              sourcePlaylistId: pl.sourcePlaylistId,
              destinationPlaylistId: created.id,
              lastSnapshotId: created.snapshot_id,
              playlistIdMap: { ...cp.playlistIdMap, [pl.sourcePlaylistId]: created.id },
            })
          );
        }
      } else {
        throw err;
      }
    }
  }

  // Append items sequentially in batches of 100, preserving duplicates & exact order
  const startItemIndex = cp.playlistItemCursor[pl.sourcePlaylistId] ?? 0;
  let itemCursor = startItemIndex;
  const remainingUris = urisToAppend.slice(startItemIndex);
  const batches = chunkArray(remainingUris, PLAYLIST_ITEMS_BATCH_LIMIT);

  for (const batch of batches) {
    if (signal?.aborted) {
      updateCp(await persistPausedState(cp, { status: 'paused', category: 'playlists' }));
      onProgress(`Paused during "${pl.sourceName}"`);
      return { paused: true };
    }

    const expectedPosition = baseOffset + itemCursor;
    const batchDigest = await sha256Hex(batch.join(','));

    updateCp(
      await persistPendingOperation(cp, {
        kind: 'append_playlist_items',
        sourcePlaylistId: pl.sourcePlaylistId,
        destinationPlaylistId: destPlaylistId,
        playlistName: pl.sourceName,
        expectedPosition,
        batchStartIndex: itemCursor,
        batchUris: batch,
        batchDigest,
        priorSnapshotId: cp.lastSnapshotId,
        createdAt: Date.now(),
      })
    );

    try {
      const res = await client.addPlaylistItemsBatch('destination', destPlaylistId, batch, signal);
      itemCursor += batch.length;
      updateCp(
        await persistConfirmedState(cp, {
          category: 'playlists',
          sourcePlaylistId: pl.sourcePlaylistId,
          destinationPlaylistId: destPlaylistId,
          lastSnapshotId: res.snapshot_id ?? cp.lastSnapshotId,
          playlistItemCursor: {
            ...cp.playlistItemCursor,
            [pl.sourcePlaylistId]: itemCursor,
          },
          lastConfirmedIndex: itemCursor,
        })
      );
      onProgress(`"${pl.sourceName}" (${itemCursor}/${urisToAppend.length})`);
    } catch (err) {
      if (err instanceof UncertainWriteError) {
        onLog(
          'warn',
          `Uncertain append response on "${pl.sourceName}" at position ${expectedPosition} — checking destination...`
        );
        const rec = await reconcilePendingPlaylistAppend(client, cp, signal);
        if (rec.outcome === 'confirmed') {
          itemCursor += batch.length;
          updateCp(
            await persistConfirmedState(cp, {
              category: 'playlists',
              sourcePlaylistId: pl.sourcePlaylistId,
              destinationPlaylistId: destPlaylistId,
              playlistItemCursor: {
                ...cp.playlistItemCursor,
                [pl.sourcePlaylistId]: itemCursor,
              },
              lastConfirmedIndex: itemCursor,
            })
          );
          onLog(
            'info',
            `Verified ${batch.length} items already present in "${pl.sourceName}" — advancing without duplicates.`
          );
          onProgress(`"${pl.sourceName}" (${itemCursor}/${urisToAppend.length})`);
        } else if (rec.outcome === 'confirmed_absent') {
          const retryRes = await client.addPlaylistItemsBatch(
            'destination',
            destPlaylistId,
            batch,
            signal
          );
          itemCursor += batch.length;
          updateCp(
            await persistConfirmedState(cp, {
              category: 'playlists',
              sourcePlaylistId: pl.sourcePlaylistId,
              destinationPlaylistId: destPlaylistId,
              lastSnapshotId: retryRes.snapshot_id ?? cp.lastSnapshotId,
              playlistItemCursor: {
                ...cp.playlistItemCursor,
                [pl.sourcePlaylistId]: itemCursor,
              },
              lastConfirmedIndex: itemCursor,
            })
          );
          onProgress(`"${pl.sourceName}" (${itemCursor}/${urisToAppend.length})`);
        } else {
          updateCp(
            await persistPausedState(cp, {
              status: 'reconcile_needed',
              reconcilePrompt: rec.prompt,
            })
          );
          onReconcileNeeded?.(rec.prompt);
          onProgress(`Paused: review "${pl.sourceName}"`);
          return { paused: true };
        }
      } else if (err instanceof SpotifyApiError && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 403) {
        // Record non-fatal 4xx batch failure so user can inspect and retry failed items only
        const failure: FailedItemEntry = {
          id: `${pl.sourcePlaylistId}-${itemCursor}`,
          category: 'playlists',
          containerName: pl.sourceName,
          sourcePlaylistId: pl.sourcePlaylistId,
          destinationPlaylistId: destPlaylistId,
          uris: batch,
          reason: err.message,
          retryable: true,
        };
        itemCursor += batch.length;
        updateCp(
          await persistConfirmedState(cp, {
            failedItems: [...cp.failedItems, failure],
            playlistItemCursor: {
              ...cp.playlistItemCursor,
              [pl.sourcePlaylistId]: itemCursor,
            },
          })
        );
        onLog('error', `Batch failed in "${pl.sourceName}": ${err.message}`);
      } else {
        throw err;
      }
    }
  }

  const completedIds = Array.from(new Set([...cp.completedPlaylistIds, pl.sourcePlaylistId]));
  updateCp(
    await persistConfirmedState(cp, {
      category: 'playlists',
      sourcePlaylistId: pl.sourcePlaylistId,
      destinationPlaylistId: destPlaylistId,
      completedPlaylistIds: completedIds,
      confirmedCounts: {
        ...cp.confirmedCounts,
        playlists: completedIds.length,
      },
    })
  );
  onLog('success', `Finished playlist "${pl.sourceName}" (${urisToAppend.length} items).`);
  return { paused: false };
}

/**
 * Retries only items recorded in `checkpoint.failedItems` without duplicating completed items.
 */
export async function retryFailedItemsOnly(
  client: SpotifyClient,
  checkpoint: TransferCheckpoint,
  signal?: AbortSignal
): Promise<TransferCheckpoint> {
  const remainingFailures: FailedItemEntry[] = [];
  let updated = { ...checkpoint };

  for (const item of checkpoint.failedItems) {
    if (!item.retryable || item.uris.length === 0) {
      remainingFailures.push(item);
      continue;
    }
    try {
      if (item.category === 'playlists' && item.destinationPlaylistId) {
        const batches = chunkArray(item.uris, PLAYLIST_ITEMS_BATCH_LIMIT);
        for (const batch of batches) {
          await client.addPlaylistItemsBatch('destination', item.destinationPlaylistId, batch, signal);
        }
      } else if (item.category !== 'playlists') {
        const batches = chunkArray(item.uris, LIBRARY_BATCH_LIMIT);
        for (const batch of batches) {
          await client.saveLibraryBatch('destination', batch, signal);
        }
      }
    } catch (err) {
      if (err instanceof SpotifyQuotaExceededError) {
        remainingFailures.push(item);
        updated = await persistPausedState(updated, {
          status: 'quota_halted',
          failedItems: remainingFailures,
          retryAfterUntil:
            err.retryAfterSeconds !== null
              ? Date.now() + err.retryAfterSeconds * 1000
              : undefined,
        });
        return updated;
      }
      remainingFailures.push(item);
    }
  }

  updated = await persistConfirmedState(updated, {
    failedItems: remainingFailures,
  });
  return updated;
}
