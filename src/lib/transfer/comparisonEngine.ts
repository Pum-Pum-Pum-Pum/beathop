import type {
  BeatHopBackupData,
  CategoryDiffSummary,
  CategorySelection,
  ComparisonPlan,
  DestinationPlaylistSummary,
  LibraryItem,
  LibraryOnlyCategory,
  PlaylistAction,
  PlaylistPlanItem,
  ScannedPlaylist,
  ScannedSourceLibrary,
  SpotifyUserProfile,
  TransferCategory,
} from '../../types/spotify';
import {
  fetchAllFollowedArtistsRaw,
  fetchAllOffsetPages,
  fetchAllPlaylistsRaw,
} from '../spotify/pagination';
import {
  chunkArray,
  LIBRARY_BATCH_LIMIT,
  PLAYLIST_ITEMS_BATCH_LIMIT,
  type SpotifyClient,
} from '../spotify/spotifyClient';

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function fetchExistingSetForLibraryCategory(
  client: SpotifyClient,
  category: LibraryOnlyCategory,
  sourceUris: string[],
  signal?: AbortSignal
): Promise<{ existing: Set<string>; strategy: 'contains' | 'full_scan' | 'skipped' }> {
  if (sourceUris.length === 0) {
    return { existing: new Set(), strategy: 'skipped' };
  }

  const containsRequestCost = Math.ceil(sourceUris.length / LIBRARY_BATCH_LIMIT);

  // If 40 or fewer URIs, a single GET /me/library/contains request is always optimal
  if (containsRequestCost <= 1) {
    const existing = new Set<string>();
    const flags = await client.checkLibraryContainsBatch('destination', sourceUris, signal);
    flags.forEach((present, idx) => {
      if (present) existing.add(sourceUris[idx]);
    });
    return { existing, strategy: 'contains' };
  }

  // Otherwise inspect destination total with page 1 (limit=50) to pick the lower-quota method
  const firstPage = await fetchFirstDestinationLibraryPage(client, category, signal);
  const remainingFullScanCalls = Math.max(0, Math.ceil(firstPage.total / 50) - 1);

  if (remainingFullScanCalls < containsRequestCost) {
    const existing = new Set<string>(firstPage.uris);
    if (firstPage.total > firstPage.uris.length) {
      const rest = await fetchRemainingDestinationLibraryUris(
        client,
        category,
        firstPage,
        signal
      );
      for (const u of rest) existing.add(u);
    }
    return { existing, strategy: 'full_scan' };
  }

  // Otherwise use GET /me/library/contains in 40-URI batches
  const existing = new Set<string>();
  const batches = chunkArray(sourceUris, LIBRARY_BATCH_LIMIT);
  for (const batch of batches) {
    const flags = await client.checkLibraryContainsBatch('destination', batch, signal);
    flags.forEach((present, idx) => {
      if (present) existing.add(batch[idx]);
    });
  }
  return { existing, strategy: 'contains' };
}

interface FirstPageResult {
  uris: string[];
  total: number;
  next: string | null;
  afterCursor?: string;
}

async function fetchFirstDestinationLibraryPage(
  client: SpotifyClient,
  category: LibraryOnlyCategory,
  signal?: AbortSignal
): Promise<FirstPageResult> {
  if (category === 'likedSongs') {
    const page = await client.getSavedTracksPage('destination', 0, 50, signal);
    return {
      uris: page.items.map((i) => i.track?.uri).filter((u): u is string => Boolean(u)),
      total: page.total,
      next: page.next,
    };
  }
  if (category === 'savedAlbums') {
    const page = await client.getSavedAlbumsPage('destination', 0, 50, signal);
    return {
      uris: page.items.map((i) => i.album?.uri).filter((u): u is string => Boolean(u)),
      total: page.total,
      next: page.next,
    };
  }
  if (category === 'savedShows') {
    const page = await client.getSavedShowsPage('destination', 0, 50, signal);
    return {
      uris: page.items.map((i) => i.show?.uri).filter((u): u is string => Boolean(u)),
      total: page.total,
      next: page.next,
    };
  }
  const page = await client.getFollowedArtistsPage('destination', undefined, 50, signal);
  return {
    uris: (page.artists?.items ?? [])
      .map((a) => a.uri)
      .filter((u): u is string => Boolean(u)),
    total: page.artists?.total ?? 0,
    next: page.artists?.next ?? null,
    afterCursor: page.artists?.cursors?.after ?? undefined,
  };
}

async function fetchRemainingDestinationLibraryUris(
  client: SpotifyClient,
  category: LibraryOnlyCategory,
  firstPage: FirstPageResult,
  signal?: AbortSignal
): Promise<string[]> {
  if (!firstPage.next) return [];

  if (category === 'followedArtists') {
    const all: string[] = [];
    let cursor = firstPage.afterCursor;
    while (cursor) {
      const page = await client.getFollowedArtistsPage('destination', cursor, 50, signal);
      const items = page.artists?.items ?? [];
      for (const a of items) {
        if (a.uri) all.push(a.uri);
      }
      cursor = page.artists?.next ? (page.artists.cursors?.after ?? undefined) : undefined;
      if (items.length === 0) break;
    }
    return all;
  }

  const remaining: string[] = [];
  let offset = 50;
  while (offset < firstPage.total) {
    if (category === 'likedSongs') {
      const page = await client.getSavedTracksPage('destination', offset, 50, signal);
      for (const i of page.items) if (i.track?.uri) remaining.push(i.track.uri);
      if (!page.next || page.items.length === 0) break;
      offset += page.items.length;
    } else if (category === 'savedAlbums') {
      const page = await client.getSavedAlbumsPage('destination', offset, 50, signal);
      for (const i of page.items) if (i.album?.uri) remaining.push(i.album.uri);
      if (!page.next || page.items.length === 0) break;
      offset += page.items.length;
    } else {
      const page = await client.getSavedShowsPage('destination', offset, 50, signal);
      for (const i of page.items) if (i.show?.uri) remaining.push(i.show.uri);
      if (!page.next || page.items.length === 0) break;
      offset += page.items.length;
    }
  }
  return remaining;
}

function buildLibraryCategoryDiff(
  category: LibraryOnlyCategory,
  sourceItems: LibraryItem[],
  existingSet: Set<string>,
  unavailableCount: number,
  reverseChronological: boolean
): CategoryDiffSummary {
  const seen = new Set<string>();
  const uniqueSourceUris: string[] = [];
  for (const item of sourceItems) {
    if (!seen.has(item.uri)) {
      seen.add(item.uri);
      uniqueSourceUris.push(item.uri);
    }
  }

  const missing: string[] = [];
  let alreadyExistsCount = 0;
  for (const uri of uniqueSourceUris) {
    if (existingSet.has(uri)) {
      alreadyExistsCount += 1;
    } else {
      missing.push(uri);
    }
  }

  // Reverse chronological order as best-effort preservation (oldest saved first, newest last)
  const orderedMissing = reverseChronological ? [...missing].reverse() : missing;

  return {
    category,
    sourceCount: uniqueSourceUris.length,
    alreadyExistsCount,
    toTransferCount: orderedMissing.length,
    unavailableCount,
    missingUris: orderedMissing,
  };
}

function defaultActionForPlaylist(
  playlist: ScannedPlaylist,
  alreadyFollowedOnDest: boolean
): { selected: boolean; action: PlaylistAction } {
  switch (playlist.accessibility) {
    case 'owned':
      return { selected: true, action: 'copy' };
    case 'collaborative':
      // Require explicit user awareness, default to independent copy (private)
      return { selected: true, action: 'copy' };
    case 'followed_readable':
      return alreadyFollowedOnDest
        ? { selected: false, action: 'skip' }
        : { selected: true, action: 'follow' };
    case 'editorial_404':
      // Never create empty clone — offer follow if not already followed
      return alreadyFollowedOnDest
        ? { selected: false, action: 'skip' }
        : { selected: true, action: 'follow' };
    case 'inaccessible':
      return { selected: false, action: 'skip' };
  }
}

export function estimatePlanWorkload(
  categories: Record<TransferCategory, CategoryDiffSummary>,
  playlists: PlaylistPlanItem[]
): { estimatedRequests: number; estimatedSeconds: number } {
  let requests = 0;
  for (const cat of ['likedSongs', 'savedAlbums', 'followedArtists', 'savedShows'] as const) {
    const count = categories[cat].toTransferCount;
    if (count > 0) {
      requests += Math.ceil(count / LIBRARY_BATCH_LIMIT);
    }
  }

  for (const pl of playlists) {
    if (!pl.selected || pl.action === 'skip' || pl.conflictResolution === 'review_later') {
      continue;
    }
    if (pl.action === 'follow') {
      requests += 1;
    } else if (pl.action === 'copy') {
      requests += 1; // POST /me/playlists
      if (pl.urisToWrite.length > 0) {
        requests += Math.ceil(pl.urisToWrite.length / PLAYLIST_ITEMS_BATCH_LIMIT);
      }
    } else if (pl.action === 'merge_missing') {
      requests += 1; // Read destination items to compute missing
      if (pl.urisToWrite.length > 0) {
        requests += Math.ceil(pl.urisToWrite.length / PLAYLIST_ITEMS_BATCH_LIMIT);
      }
    }
  }

  // Conservative ~0.65s per API request (includes checkpoint + safe pacing)
  const estimatedSeconds = Math.ceil(requests * 0.65);
  return { estimatedRequests: requests, estimatedSeconds };
}

export async function computePlanHash(
  sourceAccountId: string,
  destinationAccountId: string,
  categories: Record<TransferCategory, CategoryDiffSummary>,
  playlists: PlaylistPlanItem[]
): Promise<string> {
  const payload = JSON.stringify({
    s: sourceAccountId,
    d: destinationAccountId,
    c: {
      likedSongs: categories.likedSongs.missingUris,
      savedAlbums: categories.savedAlbums.missingUris,
      followedArtists: categories.followedArtists.missingUris,
      savedShows: categories.savedShows.missingUris,
    },
    p: playlists
      .filter((p) => p.selected && p.action !== 'skip')
      .map((p) => ({
        id: p.sourcePlaylistId,
        action: p.action,
        pub: p.makePublic,
        res: p.conflictResolution,
        target: p.targetDestinationPlaylistId ?? null,
        uris: p.urisToWrite,
      })),
  });
  return sha256Hex(payload);
}

export function summarizePlaylistCategory(
  playlists: PlaylistPlanItem[],
  unavailablePlaylistsCount: number
): CategoryDiffSummary {
  let alreadyExistsCount = 0;
  let toTransferCount = 0;

  for (const pl of playlists) {
    if (pl.alreadyExistsCount > 0 && !pl.selected) {
      alreadyExistsCount += 1;
    } else if (
      pl.selected &&
      pl.action !== 'skip' &&
      pl.conflictResolution !== 'review_later' &&
      pl.conflictResolution !== 'skip'
    ) {
      toTransferCount += 1;
    }
  }

  return {
    category: 'playlists',
    sourceCount: playlists.length,
    alreadyExistsCount,
    toTransferCount,
    unavailableCount: unavailablePlaylistsCount,
    missingUris: [],
  };
}

export async function buildComparisonPlan(
  client: SpotifyClient,
  scanned: ScannedSourceLibrary,
  destinationProfile: SpotifyUserProfile,
  selection: CategorySelection,
  options: { signal?: AbortSignal } = {}
): Promise<ComparisonPlan> {
  const { signal } = options;

  // Compare sequentially to stay gentle on Spotify's Personal tier rolling rate window
  const likedRes = selection.likedSongs
    ? await fetchExistingSetForLibraryCategory(
        client,
        'likedSongs',
        scanned.likedSongs.map((i) => i.uri),
        signal
      )
    : { existing: new Set<string>(), strategy: 'skipped' as const };

  const albumsRes = selection.savedAlbums
    ? await fetchExistingSetForLibraryCategory(
        client,
        'savedAlbums',
        scanned.savedAlbums.map((i) => i.uri),
        signal
      )
    : { existing: new Set<string>(), strategy: 'skipped' as const };

  const artistsRes = selection.followedArtists
    ? await fetchExistingSetForLibraryCategory(
        client,
        'followedArtists',
        scanned.followedArtists.map((i) => i.uri),
        signal
      )
    : { existing: new Set<string>(), strategy: 'skipped' as const };

  const showsRes = selection.savedShows
    ? await fetchExistingSetForLibraryCategory(
        client,
        'savedShows',
        scanned.savedShows.map((i) => i.uri),
        signal
      )
    : { existing: new Set<string>(), strategy: 'skipped' as const };

  let destPlaylists: DestinationPlaylistSummary[] = [];
  if (selection.playlists && scanned.playlists.length > 0) {
    const rawDestPlaylists = await fetchAllPlaylistsRaw(client, 'destination', signal);
    destPlaylists = rawDestPlaylists.map((p) => ({
      id: p.id,
      uri: p.uri || `spotify:playlist:${p.id}`,
      name: p.name || 'Untitled Playlist',
      ownerId: p.owner?.id ?? '',
      isPublic: Boolean(p.public),
      isCollaborative: Boolean(p.collaborative),
      snapshotId: p.snapshot_id ?? '',
      total: p.items?.total ?? p.tracks?.total ?? 0,
    }));
  }

  const destPlaylistById = new Set(destPlaylists.map((p) => p.id));

  const playlistPlanItems: PlaylistPlanItem[] = scanned.playlists.map((pl) => {
    const alreadyFollowedOnDest = destPlaylistById.has(pl.id);
    // Match by name ONLY to warn the user of potential name collisions — NEVER auto-merge!
    const nameCollisions = destPlaylists.filter(
      (dp) =>
        dp.id !== pl.id &&
        dp.name.trim().toLowerCase() === pl.name.trim().toLowerCase()
    );
    const defaults = defaultActionForPlaylist(pl, alreadyFollowedOnDest);

    return {
      sourcePlaylistId: pl.id,
      sourceUri: pl.uri,
      sourceName: pl.name,
      sourceDescription: pl.description,
      accessibility: pl.accessibility,
      isCollaborative: pl.isCollaborative,
      selected: defaults.selected,
      action: defaults.action,
      // Always private by default to protect user privacy
      makePublic: false,
      conflictCandidates: nameCollisions,
      conflictResolution: 'create_copy',
      targetDestinationPlaylistId: undefined,
      totalSourceItems: pl.validUris.length,
      alreadyExistsCount: alreadyFollowedOnDest ? 1 : 0,
      orderedValidUris: [...pl.validUris],
      urisToWrite: defaults.action === 'copy' ? [...pl.validUris] : [],
      skippedCount: pl.skippedCount,
    };
  });

  const categories: Record<TransferCategory, CategoryDiffSummary> = {
    likedSongs: buildLibraryCategoryDiff(
      'likedSongs',
      scanned.likedSongs,
      likedRes.existing,
      scanned.unavailableCounts.likedSongs,
      true
    ),
    savedAlbums: buildLibraryCategoryDiff(
      'savedAlbums',
      scanned.savedAlbums,
      albumsRes.existing,
      scanned.unavailableCounts.savedAlbums,
      true
    ),
    followedArtists: buildLibraryCategoryDiff(
      'followedArtists',
      scanned.followedArtists,
      artistsRes.existing,
      scanned.unavailableCounts.followedArtists,
      false
    ),
    savedShows: buildLibraryCategoryDiff(
      'savedShows',
      scanned.savedShows,
      showsRes.existing,
      scanned.unavailableCounts.savedShows,
      true
    ),
    playlists: summarizePlaylistCategory(playlistPlanItems, scanned.unavailableCounts.playlists),
  };

  const { estimatedRequests, estimatedSeconds } = estimatePlanWorkload(
    categories,
    playlistPlanItems
  );
  const planHash = await computePlanHash(
    scanned.accountId,
    destinationProfile.accountId,
    categories,
    playlistPlanItems
  );

  return {
    planHash,
    sourceAccountId: scanned.accountId,
    destinationAccountId: destinationProfile.accountId,
    categories,
    playlists: playlistPlanItems,
    estimatedRequests,
    estimatedSeconds,
    comparisonStrategy: {
      likedSongs: likedRes.strategy,
      savedAlbums: albumsRes.strategy,
      followedArtists: artistsRes.strategy,
      savedShows: showsRes.strategy,
    },
    createdAt: Date.now(),
    skippedDuringScan: [...scanned.skippedDuringScan],
  };
}

/**
 * Converts a validated minimal backup object into a ScannedSourceLibrary so it flows
 * through the exact same pre-transfer comparison, conflict resolver, and verification pipeline.
 */
export function backupDataToScannedLibrary(
  backup: BeatHopBackupData,
  sourceLabel = 'backup_fixture'
): ScannedSourceLibrary {
  const toLibraryItem = (uri: string): LibraryItem => ({
    uri,
    id: uri.split(':')[2] ?? uri,
    name: uri,
  });

  return {
    accountId: sourceLabel,
    scannedAt: Date.now(),
    likedSongs: backup.likedSongs.map(toLibraryItem),
    savedAlbums: backup.savedAlbums.map(toLibraryItem),
    followedArtists: backup.followedArtists.map(toLibraryItem),
    savedShows: backup.savedShows.map(toLibraryItem),
    playlists: backup.playlists.map((p) => ({
      id: p.sourceId,
      uri: `spotify:playlist:${p.sourceId}`,
      name: p.name,
      description: p.description,
      ownerId: sourceLabel,
      ownerName: sourceLabel,
      isOwnedBySource: true,
      isPublic: p.isPublic,
      isCollaborative: p.isCollaborative,
      snapshotId: '',
      accessibility: 'owned',
      declaredTotal: p.uris.length,
      entries: p.uris.map((uri) => ({
        kind: 'valid',
        uri,
        itemType: uri.startsWith('spotify:episode:') ? 'episode' : 'track',
        name: uri,
      })),
      validUris: [...p.uris],
      skippedCount: 0,
    })),
    unavailableCounts: {
      likedSongs: 0,
      playlists: 0,
      savedAlbums: 0,
      followedArtists: 0,
      savedShows: 0,
    },
    skippedDuringScan: [],
  };
}

// Re-export helpers used when forcing destination scan externally
export { fetchAllFollowedArtistsRaw, fetchAllOffsetPages };
