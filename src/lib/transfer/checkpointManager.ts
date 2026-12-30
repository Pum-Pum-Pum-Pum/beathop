import type {
  ComparisonPlan,
  PendingOperation,
  TransferCheckpoint,
} from '../../types/spotify';
import {
  CHECKPOINT_TTL_MS,
  deleteCheckpoint,
  saveCheckpoint,
} from '../storage/indexedDb';

export function createJobId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `job-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createInitialCheckpoint(
  clientId: string,
  plan: ComparisonPlan
): TransferCheckpoint {
  const now = Date.now();
  return {
    jobId: createJobId(),
    clientId,
    sourceAccountId: plan.sourceAccountId,
    destinationAccountId: plan.destinationAccountId,
    status: 'running',
    category: 'likedSongs',
    playlistIdMap: {},
    libraryCursor: {
      likedSongs: 0,
      savedAlbums: 0,
      followedArtists: 0,
      savedShows: 0,
    },
    playlistItemCursor: {},
    completedPlaylistIds: [],
    lastConfirmedIndex: 0,
    transferPlanHash: plan.planHash,
    confirmedCounts: {
      likedSongs: 0,
      playlists: 0,
      savedAlbums: 0,
      followedArtists: 0,
      savedShows: 0,
    },
    alreadyPresentCounts: {
      likedSongs: plan.categories.likedSongs.alreadyExistsCount,
      playlists: plan.categories.playlists.alreadyExistsCount,
      savedAlbums: plan.categories.savedAlbums.alreadyExistsCount,
      followedArtists: plan.categories.followedArtists.alreadyExistsCount,
      savedShows: plan.categories.savedShows.alreadyExistsCount,
    },
    skippedItems: [...plan.skippedDuringScan],
    failedItems: [],
    createdAt: now,
    updatedAt: now,
    expiresAt: now + CHECKPOINT_TTL_MS,
  };
}

/**
 * Records pending operation intent in IndexedDB BEFORE transmitting any write to Spotify.
 * Throws CheckpointPersistenceError on persistence failure (fail-closed).
 */
export async function persistPendingOperation(
  checkpoint: TransferCheckpoint,
  op: PendingOperation
): Promise<TransferCheckpoint> {
  const next: TransferCheckpoint = {
    ...checkpoint,
    status: 'running',
    pendingOperation: op,
    updatedAt: Date.now(),
  };
  await saveCheckpoint(next);
  return next;
}

export async function persistConfirmedState(
  checkpoint: TransferCheckpoint,
  patch: Partial<TransferCheckpoint>
): Promise<TransferCheckpoint> {
  const next: TransferCheckpoint = {
    ...checkpoint,
    ...patch,
    pendingOperation: undefined,
    updatedAt: Date.now(),
  };
  await saveCheckpoint(next);
  return next;
}

export async function persistPausedState(
  checkpoint: TransferCheckpoint,
  patch: Partial<TransferCheckpoint>
): Promise<TransferCheckpoint> {
  const next: TransferCheckpoint = {
    ...checkpoint,
    ...patch,
    updatedAt: Date.now(),
  };
  await saveCheckpoint(next);
  return next;
}

export async function finalizeAndCleanupCheckpoint(jobId: string): Promise<void> {
  await deleteCheckpoint(jobId);
}

export type ResumeValidationResult =
  | { ok: true }
  | {
      ok: false;
      code:
        | 'expired'
        | 'client_id_mismatch'
        | 'source_account_mismatch'
        | 'destination_account_mismatch'
        | 'source_plan_changed';
      message: string;
    };

export function validateCheckpointForResume(
  checkpoint: TransferCheckpoint,
  context: {
    clientId: string;
    sourceAccountId: string;
    destinationAccountId: string;
    currentPlanHash?: string;
    now?: number;
  }
): ResumeValidationResult {
  const now = context.now ?? Date.now();
  if (checkpoint.expiresAt <= now) {
    return {
      ok: false,
      code: 'expired',
      message: 'Saved transfer checkpoint expired. Run a fresh library comparison to continue.',
    };
  }
  if (checkpoint.clientId !== context.clientId) {
    return {
      ok: false,
      code: 'client_id_mismatch',
      message: 'Your Spotify Client ID changed since this transfer started. Start a fresh scan.',
    };
  }
  if (checkpoint.sourceAccountId !== context.sourceAccountId) {
    return {
      ok: false,
      code: 'source_account_mismatch',
      message:
        'Connected Source account does not match the checkpoint. Reconnect the original Source account to resume.',
    };
  }
  if (checkpoint.destinationAccountId !== context.destinationAccountId) {
    return {
      ok: false,
      code: 'destination_account_mismatch',
      message:
        'Connected Destination account does not match the checkpoint. Reconnect the original Destination account before resuming.',
    };
  }
  if (context.currentPlanHash && checkpoint.transferPlanHash !== context.currentPlanHash) {
    return {
      ok: false,
      code: 'source_plan_changed',
      message:
        'Source library or transfer selection changed since the checkpoint was saved. Re-compare libraries to avoid stale offsets.',
    };
  }
  return { ok: true };
}
