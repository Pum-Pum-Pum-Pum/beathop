import type { AccountRole } from '../../types/spotify';
import {
  PLAYLIST_ITEMS_BATCH_LIMIT,
  type RawPlaylistItemEntry,
  type RawPlaylistObject,
  type SpotifyClient,
} from './spotifyClient';

export interface PaginationProgress {
  loaded: number;
  total: number;
}

export async function fetchAllOffsetPages<T>(
  fetchPage: (offset: number, limit: number) => Promise<{ items: T[]; total: number; next: string | null }>,
  limit: number,
  onProgress?: (progress: PaginationProgress) => void
): Promise<T[]> {
  const all: T[] = [];
  let offset = 0;
  let total = 0;

  while (true) {
    const page = await fetchPage(offset, limit);
    total = page.total;
    all.push(...page.items);
    onProgress?.({ loaded: all.length, total });

    if (!page.next || page.items.length === 0 || all.length >= page.total) {
      break;
    }
    offset += page.items.length;
  }

  return all;
}

export async function fetchAllFollowedArtistsRaw(
  client: SpotifyClient,
  role: AccountRole,
  signal?: AbortSignal,
  onProgress?: (progress: PaginationProgress) => void
): Promise<Array<{ id?: string; uri?: string; name?: string }>> {
  const all: Array<{ id?: string; uri?: string; name?: string }> = [];
  let cursor: string | undefined;

  while (true) {
    const page = await client.getFollowedArtistsPage(role, cursor, 50, signal);
    const items = page.artists?.items ?? [];
    const total = page.artists?.total ?? all.length + items.length;
    all.push(...items);
    onProgress?.({ loaded: all.length, total });

    const nextCursor = page.artists?.cursors?.after ?? undefined;
    if (!page.artists?.next || !nextCursor || items.length === 0) {
      break;
    }
    cursor = nextCursor;
  }

  return all;
}

export async function fetchAllPlaylistsRaw(
  client: SpotifyClient,
  role: AccountRole,
  signal?: AbortSignal,
  onProgress?: (progress: PaginationProgress) => void
): Promise<RawPlaylistObject[]> {
  return fetchAllOffsetPages(
    (offset, limit) => client.getPlaylistsPage(role, offset, limit, signal),
    50,
    onProgress
  );
}

export async function fetchAllPlaylistItemsRaw(
  client: SpotifyClient,
  role: AccountRole,
  playlistId: string,
  signal?: AbortSignal,
  onProgress?: (progress: PaginationProgress) => void
): Promise<RawPlaylistItemEntry[]> {
  return fetchAllOffsetPages(
    (offset, limit) => client.getPlaylistItemsPage(role, playlistId, offset, limit, signal),
    PLAYLIST_ITEMS_BATCH_LIMIT,
    onProgress
  );
}
