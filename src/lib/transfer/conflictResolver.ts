import type {
  CategorySelection,
  ComparisonPlan,
  PlaylistAction,
  PlaylistConflictResolution,
  PlaylistPlanItem,
} from '../../types/spotify';
import { computeDestinationScopes } from '../auth/pkce';
import {
  computePlanHash,
  estimatePlanWorkload,
  summarizePlaylistCategory,
} from './comparisonEngine';

export interface PlaylistPlanPatch {
  selected?: boolean;
  action?: PlaylistAction;
  makePublic?: boolean;
  conflictResolution?: PlaylistConflictResolution;
  targetDestinationPlaylistId?: string;
}

export async function updatePlaylistInPlan(
  plan: ComparisonPlan,
  sourcePlaylistId: string,
  patch: PlaylistPlanPatch
): Promise<ComparisonPlan> {
  const updatedPlaylists: PlaylistPlanItem[] = plan.playlists.map((item) => {
    if (item.sourcePlaylistId !== sourcePlaylistId) return item;

    const next: PlaylistPlanItem = { ...item, ...patch };

    // Keep action and conflictResolution coherent
    if (patch.conflictResolution === 'skip') {
      next.action = 'skip';
      next.selected = false;
    } else if (patch.conflictResolution === 'create_copy') {
      if (next.accessibility !== 'editorial_404' && next.accessibility !== 'inaccessible') {
        next.action = 'copy';
        next.targetDestinationPlaylistId = undefined;
      }
    } else if (patch.conflictResolution === 'merge_missing') {
      if (next.accessibility !== 'editorial_404' && next.accessibility !== 'inaccessible') {
        next.action = 'merge_missing';
        next.selected = true;
        if (!next.targetDestinationPlaylistId && next.conflictCandidates[0]) {
          next.targetDestinationPlaylistId = next.conflictCandidates[0].id;
        }
      }
    } else if (patch.conflictResolution === 'review_later') {
      next.selected = false;
    }

    // Editorial 404 playlists can never be copied into empty clones
    if (next.accessibility === 'editorial_404' && next.action === 'copy') {
      next.action = 'follow';
    }
    if (next.accessibility === 'inaccessible') {
      next.action = 'skip';
      next.selected = false;
    }

    next.urisToWrite =
      next.action === 'copy' || next.action === 'merge_missing'
        ? [...next.orderedValidUris]
        : [];

    return next;
  });

  const categories = {
    ...plan.categories,
    playlists: summarizePlaylistCategory(
      updatedPlaylists,
      plan.categories.playlists.unavailableCount
    ),
  };

  const { estimatedRequests, estimatedSeconds } = estimatePlanWorkload(
    categories,
    updatedPlaylists
  );
  const planHash = await computePlanHash(
    plan.sourceAccountId,
    plan.destinationAccountId,
    categories,
    updatedPlaylists
  );

  return {
    ...plan,
    categories,
    playlists: updatedPlaylists,
    estimatedRequests,
    estimatedSeconds,
    planHash,
  };
}

export function getRequiredScopesForPlan(
  plan: ComparisonPlan,
  selection: CategorySelection
): string[] {
  const needsPublicPlaylistWrite =
    selection.playlists &&
    plan.playlists.some(
      (pl) =>
        pl.selected &&
        pl.action !== 'skip' &&
        (pl.action === 'follow' || pl.makePublic)
    );

  return computeDestinationScopes({
    selection: {
      likedSongs: selection.likedSongs && plan.categories.likedSongs.toTransferCount > 0,
      savedAlbums: selection.savedAlbums && plan.categories.savedAlbums.toTransferCount > 0,
      followedArtists:
        selection.followedArtists && plan.categories.followedArtists.toTransferCount > 0,
      savedShows: selection.savedShows && plan.categories.savedShows.toTransferCount > 0,
      playlists: selection.playlists && plan.categories.playlists.toTransferCount > 0,
    },
    needsPublicPlaylistWrite,
  });
}

export function hasUnresolvedPlaylistConflicts(plan: ComparisonPlan): PlaylistPlanItem[] {
  return plan.playlists.filter(
    (pl) =>
      pl.selected &&
      pl.action !== 'skip' &&
      pl.conflictResolution === 'merge_missing' &&
      !pl.targetDestinationPlaylistId
  );
}
