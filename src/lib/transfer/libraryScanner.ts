import type {
  CategorySelection,
  LibraryItem,
  PlaylistAccessibility,
  PlaylistEntry,
  ScannedPlaylist,
  ScannedSourceLibrary,
  SkippedItemEntry,
  SpotifyUserProfile,
  TransferCategory,
} from '../../types/spotify';
import {
  fetchAllFollowedArtistsRaw,
  fetchAllOffsetPages,
  fetchAllPlaylistItemsRaw,
  fetchAllPlaylistsRaw,
} from '../spotify/pagination';
import { SpotifyApiError } from '../spotify/retryPolicy';
import type { RawPlaylistItemEntry, SpotifyClient } from '../spotify/spotifyClient';

const VALID_TRACK_OR_EPISODE_URI = /^spotify:(track|episode):[A-Za-z0-9]+$/;
const VALID_LIBRARY_URI = /^spotify:(track|album|artist|show):[A-Za-z0-9]+$/;

export interface ScanProgressUpdate {
  stage: TransferCategory;
  loaded: number;
  total: number;
  detail?: string;
}

export function parsePlaylistEntry(raw: RawPlaylistItemEntry): PlaylistEntry {
  // Support Spotify's 2026 `.item` field as well as `.track`
  const media = raw.item ?? raw.track ?? null;

  if (!media) {
    return {
      kind: 'skipped',
      reason: 'unavailable_or_null',
      name: 'Unavailable or removed item',
    };
  }

  const name = media.name?.trim() || 'Untitled item';
  const subtitle =
    media.artists?.map((a) => a.name).filter(Boolean).join(', ') ||
    media.show?.name ||
    undefined;

  const uri = media.uri?.trim() ?? '';

  if (raw.is_local || media.is_local || uri.startsWith('spotify:local:')) {
    return {
      kind: 'skipped',
      reason: 'local_file',
      name,
      subtitle,
    };
  }

  if (!uri || !VALID_TRACK_OR_EPISODE_URI.test(uri)) {
    return {
      kind: 'skipped',
      reason: 'unsupported_uri',
      name,
      subtitle,
    };
  }

  const itemType: 'track' | 'episode' = uri.startsWith('spotify:episode:')
    ? 'episode'
    : 'track';

  return {
    kind: 'valid',
    uri,
    itemType,
    name,
    subtitle,
  };
}

export function formatSkipReason(
  reason: 'local_file' | 'unavailable_or_null' | 'unsupported_uri'
): string {
  switch (reason) {
    case 'local_file':
      return 'Local file cannot be added via Spotify Web API';
    case 'unavailable_or_null':
      return 'Item is unavailable or removed on Spotify';
    case 'unsupported_uri':
      return 'Unsupported Spotify URI format';
  }
}

export async function scanSourceLibrary(
  client: SpotifyClient,
  sourceProfile: SpotifyUserProfile,
  selection: CategorySelection,
  options: {
    signal?: AbortSignal;
    onProgress?: (update: ScanProgressUpdate) => void;
  } = {}
): Promise<ScannedSourceLibrary> {
  const { signal, onProgress } = options;

  const likedSongs: LibraryItem[] = [];
  const savedAlbums: LibraryItem[] = [];
  const followedArtists: LibraryItem[] = [];
  const savedShows: LibraryItem[] = [];
  const playlists: ScannedPlaylist[] = [];
  const skippedDuringScan: SkippedItemEntry[] = [];
  const unavailableCounts: Record<TransferCategory, number> = {
    likedSongs: 0,
    playlists: 0,
    savedAlbums: 0,
    followedArtists: 0,
    savedShows: 0,
  };

  if (selection.likedSongs) {
    const rawTracks = await fetchAllOffsetPages(
      (offset, limit) => client.getSavedTracksPage('source', offset, limit, signal),
      50,
      ({ loaded, total }) =>
        onProgress?.({ stage: 'likedSongs', loaded, total, detail: 'Scanning Liked Songs' })
    );
    for (const row of rawTracks) {
      const track = row.track;
      const uri = track?.uri?.trim() ?? '';
      if (!track || track.is_local || !VALID_LIBRARY_URI.test(uri)) {
        unavailableCounts.likedSongs += 1;
        skippedDuringScan.push({
          category: 'likedSongs',
          itemName: track?.name || 'Unavailable Liked Song',
          reason: track?.is_local
            ? 'Local file cannot be transferred'
            : 'Track unavailable or missing valid Spotify URI',
        });
        continue;
      }
      likedSongs.push({
        uri,
        id: track.id ?? uri.split(':')[2] ?? uri,
        name: track.name?.trim() || 'Untitled track',
        subtitle: track.artists?.map((a) => a.name).filter(Boolean).join(', '),
        addedAt: row.added_at,
      });
    }
  }

  if (selection.savedAlbums) {
    const rawAlbums = await fetchAllOffsetPages(
      (offset, limit) => client.getSavedAlbumsPage('source', offset, limit, signal),
      50,
      ({ loaded, total }) =>
        onProgress?.({ stage: 'savedAlbums', loaded, total, detail: 'Scanning Saved Albums' })
    );
    for (const row of rawAlbums) {
      const album = row.album;
      const uri = album?.uri?.trim() ?? '';
      if (!album || !VALID_LIBRARY_URI.test(uri)) {
        unavailableCounts.savedAlbums += 1;
        skippedDuringScan.push({
          category: 'savedAlbums',
          itemName: album?.name || 'Unavailable Album',
          reason: 'Album unavailable or missing valid Spotify URI',
        });
        continue;
      }
      savedAlbums.push({
        uri,
        id: album.id ?? uri.split(':')[2] ?? uri,
        name: album.name?.trim() || 'Untitled album',
        subtitle: album.artists?.map((a) => a.name).filter(Boolean).join(', '),
        addedAt: row.added_at,
      });
    }
  }

  if (selection.followedArtists) {
    const rawArtists = await fetchAllFollowedArtistsRaw(
      client,
      'source',
      signal,
      ({ loaded, total }) =>
        onProgress?.({
          stage: 'followedArtists',
          loaded,
          total,
          detail: 'Scanning Followed Artists',
        })
    );
    for (const artist of rawArtists) {
      const uri = artist.uri?.trim() ?? '';
      if (!VALID_LIBRARY_URI.test(uri)) {
        unavailableCounts.followedArtists += 1;
        skippedDuringScan.push({
          category: 'followedArtists',
          itemName: artist.name || 'Unavailable Artist',
          reason: 'Artist missing valid Spotify URI',
        });
        continue;
      }
      followedArtists.push({
        uri,
        id: artist.id ?? uri.split(':')[2] ?? uri,
        name: artist.name?.trim() || 'Untitled artist',
      });
    }
  }

  if (selection.savedShows) {
    const rawShows = await fetchAllOffsetPages(
      (offset, limit) => client.getSavedShowsPage('source', offset, limit, signal),
      50,
      ({ loaded, total }) =>
        onProgress?.({ stage: 'savedShows', loaded, total, detail: 'Scanning Podcasts & Shows' })
    );
    for (const row of rawShows) {
      const show = row.show;
      const uri = show?.uri?.trim() ?? '';
      if (!show || !VALID_LIBRARY_URI.test(uri)) {
        unavailableCounts.savedShows += 1;
        skippedDuringScan.push({
          category: 'savedShows',
          itemName: show?.name || 'Unavailable Show',
          reason: 'Show unavailable or missing valid Spotify URI',
        });
        continue;
      }
      savedShows.push({
        uri,
        id: show.id ?? uri.split(':')[2] ?? uri,
        name: show.name?.trim() || 'Untitled show',
        subtitle: show.publisher,
        addedAt: row.added_at,
      });
    }
  }

  if (selection.playlists) {
    const rawPlaylists = await fetchAllPlaylistsRaw(
      client,
      'source',
      signal,
      ({ loaded, total }) =>
        onProgress?.({ stage: 'playlists', loaded, total, detail: 'Listing Playlists' })
    );

    for (let i = 0; i < rawPlaylists.length; i += 1) {
      const pl = rawPlaylists[i];
      onProgress?.({
        stage: 'playlists',
        loaded: i + 1,
        total: rawPlaylists.length,
        detail: `Reading playlist: ${pl.name}`,
      });

      const ownerId = pl.owner?.id ?? '';
      const isOwnedBySource =
        ownerId !== '' &&
        (ownerId === sourceProfile.id || ownerId === sourceProfile.accountId);
      const isCollaborative = Boolean(pl.collaborative);
      const declaredTotal = pl.items?.total ?? pl.tracks?.total ?? 0;

      let accessibility: PlaylistAccessibility = isOwnedBySource
        ? 'owned'
        : isCollaborative
          ? 'collaborative'
          : 'followed_readable';

      let entries: PlaylistEntry[] = [];
      let validUris: string[] = [];
      let skippedCount = 0;

      try {
        const rawItems = await fetchAllPlaylistItemsRaw(client, 'source', pl.id, signal);
        entries = rawItems.map(parsePlaylistEntry);
        for (const entry of entries) {
          if (entry.kind === 'valid') {
            validUris.push(entry.uri);
          } else {
            skippedCount += 1;
            skippedDuringScan.push({
              category: 'playlists',
              containerName: pl.name,
              itemName: entry.name,
              reason: formatSkipReason(entry.reason),
            });
          }
        }
      } catch (err) {
        if (err instanceof SpotifyApiError && err.status === 404) {
          // Spotify-owned editorial playlists return 404 for item reads
          accessibility = 'editorial_404';
          unavailableCounts.playlists += 1;
          skippedDuringScan.push({
            category: 'playlists',
            containerName: pl.name,
            itemName: pl.name,
            reason:
              'Spotify editorial playlist items cannot be read (HTTP 404). BeatHop will never create an empty clone; choose Follow where available or Skip.',
          });
        } else if (err instanceof SpotifyApiError && err.status === 403) {
          accessibility = 'inaccessible';
          unavailableCounts.playlists += 1;
          skippedDuringScan.push({
            category: 'playlists',
            containerName: pl.name,
            itemName: pl.name,
            reason: 'Inaccessible private playlist (HTTP 403). Skipped.',
          });
        } else {
          throw err;
        }
      }

      playlists.push({
        id: pl.id,
        uri: pl.uri || `spotify:playlist:${pl.id}`,
        name: pl.name || 'Untitled Playlist',
        description: pl.description ?? '',
        ownerId,
        ownerName: pl.owner?.display_name ?? ownerId ?? 'Unknown',
        isOwnedBySource,
        isPublic: Boolean(pl.public),
        isCollaborative,
        snapshotId: pl.snapshot_id ?? '',
        accessibility,
        declaredTotal,
        entries,
        validUris,
        skippedCount,
      });
    }
  }

  return {
    accountId: sourceProfile.accountId,
    scannedAt: Date.now(),
    likedSongs,
    savedAlbums,
    followedArtists,
    savedShows,
    playlists,
    unavailableCounts,
    skippedDuringScan,
  };
}
