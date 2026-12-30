import type { AccountRole, SpotifyUserProfile } from '../../types/spotify';
import { classify403Error, parseSpotifyProfile } from '../auth/accountManager';
import {
  getValidSession,
  refreshSessionSingleFlight,
} from '../auth/tokenManager';
import {
  parseRetryAfterSeconds,
  sharedRateLimiter,
  sleepAbortable,
  type SharedRateLimiter,
} from './rateLimiter';
import {
  canAutoRetryTransientFailure,
  MAX_ORDINARY_429_RETRIES,
  MAX_SAFE_TRANSIENT_RETRIES,
  SpotifyApiError,
  SpotifyQuotaExceededError,
  UncertainWriteError,
  type OperationKind,
} from './retryPolicy';

export const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';
export const LIBRARY_BATCH_LIMIT = 40;
export const PLAYLIST_ITEMS_BATCH_LIMIT = 100;

export interface SpotifyClientOptions {
  fetchImpl?: typeof fetch;
  rateLimiter?: SharedRateLimiter;
  transientBackoffBaseMs?: number;
}

export interface SpotifyRequestOptions {
  method?: 'GET' | 'PUT' | 'POST';
  body?: unknown;
  operation: OperationKind;
  signal?: AbortSignal;
}

export interface SpotifyPagingResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
  next: string | null;
}

export interface RawPlaylistItemEntry {
  added_at?: string;
  is_local?: boolean;
  /** February/December 2026 schema field */
  item?: RawMediaObject | null;
  /** Legacy schema fallback field if encountered */
  track?: RawMediaObject | null;
}

export interface RawMediaObject {
  id?: string | null;
  uri?: string | null;
  name?: string | null;
  type?: string | null;
  is_local?: boolean;
  artists?: Array<{ name?: string }>;
  show?: { name?: string };
}

export interface RawPlaylistObject {
  id: string;
  uri: string;
  name: string;
  description?: string | null;
  public?: boolean | null;
  collaborative?: boolean;
  snapshot_id?: string;
  owner?: { id?: string; display_name?: string };
  items?: { total?: number };
  tracks?: { total?: number };
}

export interface CreatePlaylistResult {
  id: string;
  uri: string;
  name: string;
  public: boolean;
  snapshot_id: string;
}

export function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size));
  }
  return result;
}

function isQuotaExceededBody(body: unknown): { isQuota: boolean; message?: string; reason?: string } {
  if (!body || typeof body !== 'object') {
    return { isQuota: false };
  }
  const obj = body as {
    reason?: unknown;
    message?: unknown;
    error?: { reason?: unknown; message?: unknown };
  };
  const reason =
    typeof obj.error?.reason === 'string'
      ? obj.error.reason
      : typeof obj.reason === 'string'
        ? obj.reason
        : undefined;
  const message =
    typeof obj.error?.message === 'string'
      ? obj.error.message
      : typeof obj.message === 'string'
        ? obj.message
        : undefined;

  return {
    isQuota: reason === 'QUOTA_EXCEEDED',
    message,
    reason,
  };
}

export class SpotifyClient {
  private readonly fetchImpl: typeof fetch;
  private readonly rateLimiter: SharedRateLimiter;
  private readonly transientBackoffBaseMs: number;

  constructor(options: SpotifyClientOptions = {}) {
    // Wrap globalThis.fetch in an arrow function so browsers never throw
    // "TypeError: Illegal invocation" when called via `this.fetchImpl(...)`.
    const customFetch = options.fetchImpl;
    this.fetchImpl = customFetch
      ? (input, init) => customFetch(input, init)
      : (input, init) => globalThis.fetch(input, init);
    this.rateLimiter = options.rateLimiter ?? sharedRateLimiter;
    this.transientBackoffBaseMs = options.transientBackoffBaseMs ?? 400;
  }

  async request<T>(
    role: AccountRole,
    pathOrUrl: string,
    opts: SpotifyRequestOptions
  ): Promise<T> {
    const url = pathOrUrl.startsWith('https://')
      ? pathOrUrl
      : `${SPOTIFY_API_BASE}${pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`}`;
    const endpointLabel = url.replace(SPOTIFY_API_BASE, '');
    const method = opts.method ?? 'GET';

    let rateLimitRetries = 0;
    let transientRetries = 0;
    let hasRefreshedOn401 = false;

    while (true) {
      if (opts.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      await this.rateLimiter.waitForWindow(opts.signal);

      const session = await getValidSession(role, this.fetchImpl);

      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method,
          headers: {
            Authorization: `Bearer ${session.accessToken}`,
            ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          },
          body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
          signal: opts.signal,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (!canAutoRetryTransientFailure(opts.operation)) {
            throw new UncertainWriteError(
              opts.operation,
              endpointLabel,
              'Connection was interrupted while Spotify may have applied this write. Reconcile destination before retrying.',
              undefined,
              err
            );
          }
          throw err;
        }

        if (!canAutoRetryTransientFailure(opts.operation)) {
          throw new UncertainWriteError(
            opts.operation,
            endpointLabel,
            'Network error before receiving Spotify’s write confirmation. BeatHop will verify destination state before retrying.',
            undefined,
            err
          );
        }

        if (transientRetries < MAX_SAFE_TRANSIENT_RETRIES) {
          transientRetries += 1;
          await sleepAbortable(
            this.transientBackoffBaseMs * transientRetries,
            opts.signal
          );
          continue;
        }
        const detail =
          err instanceof Error && err.message ? ` (${err.message})` : '';
        throw new SpotifyApiError({
          status: 0,
          endpoint: endpointLabel,
          message: `Network request to Spotify (${endpointLabel.split('?')[0]}) failed after retries${detail}.`,
        });
      }

      // 401 Unauthorized: attempt one single-flight refresh and replay
      if (response.status === 401 && !hasRefreshedOn401) {
        hasRefreshedOn401 = true;
        await refreshSessionSingleFlight(role, this.fetchImpl);
        continue;
      }

      // 429 Too Many Requests: distinguish QUOTA_EXCEEDED vs ordinary rate limit
      if (response.status === 429) {
        let parsedBody: unknown = null;
        try {
          const text = await response.text();
          parsedBody = text ? JSON.parse(text) : null;
        } catch {
          parsedBody = null;
        }

        const retryAfter = parseRetryAfterSeconds(response.headers.get('Retry-After'));
        const quotaInfo = isQuotaExceededBody(parsedBody);

        if (quotaInfo.isQuota) {
          // NEVER auto-retry QUOTA_EXCEEDED
          throw new SpotifyQuotaExceededError(
            endpointLabel,
            retryAfter,
            quotaInfo.message
          );
        }

        if (rateLimitRetries >= MAX_ORDINARY_429_RETRIES) {
          throw new SpotifyApiError({
            status: 429,
            endpoint: endpointLabel,
            message: `Spotify rate limit persisted after ${MAX_ORDINARY_429_RETRIES} retries.`,
          });
        }

        rateLimitRetries += 1;
        await this.rateLimiter.handleOrdinaryRateLimit(
          retryAfter ?? 5,
          rateLimitRetries,
          MAX_ORDINARY_429_RETRIES,
          opts.signal
        );
        continue;
      }

      // 5xx Server Errors
      if (response.status >= 500) {
        if (!canAutoRetryTransientFailure(opts.operation)) {
          throw new UncertainWriteError(
            opts.operation,
            endpointLabel,
            `Spotify returned HTTP ${response.status} during a playlist write. Destination state must be verified before retrying.`,
            response.status
          );
        }
        if (transientRetries < MAX_SAFE_TRANSIENT_RETRIES) {
          transientRetries += 1;
          await sleepAbortable(
            this.transientBackoffBaseMs * transientRetries,
            opts.signal
          );
          continue;
        }
        throw new SpotifyApiError({
          status: response.status,
          endpoint: endpointLabel,
          message: `Spotify server error (HTTP ${response.status}).`,
        });
      }

      // Other non-2xx responses
      if (!response.ok) {
        let rawMessage = '';
        let reason: string | undefined;
        try {
          const text = await response.text();
          if (text) {
            try {
              const parsed = JSON.parse(text) as {
                error?: { message?: string; reason?: string };
                message?: string;
                reason?: string;
              };
              rawMessage = parsed.error?.message ?? parsed.message ?? text;
              reason = parsed.error?.reason ?? parsed.reason;
            } catch {
              rawMessage = text;
            }
          }
        } catch {
          // ignore read error
        }

        if (response.status === 403) {
          const classified = classify403Error(rawMessage, endpointLabel);
          throw new SpotifyApiError({
            status: 403,
            endpoint: endpointLabel,
            message: classified.friendlyMessage,
            reason,
            isAllowlistError: classified.isAllowlistError,
            isInsufficientScope: classified.isInsufficientScope,
          });
        }

        throw new SpotifyApiError({
          status: response.status,
          endpoint: endpointLabel,
          message: rawMessage || `Spotify API error (HTTP ${response.status}).`,
          reason,
        });
      }

      // 2xx success: safely accept empty body (e.g. 200/204 from PUT /me/library)
      if (response.status === 204) {
        return undefined as T;
      }

      const text = await response.text();
      if (!text.trim()) {
        return undefined as T;
      }

      return JSON.parse(text) as T;
    }
  }

  async getCurrentProfile(role: AccountRole, signal?: AbortSignal): Promise<SpotifyUserProfile> {
    const raw = await this.request<unknown>(role, '/me', {
      method: 'GET',
      operation: 'read_get',
      signal,
    });
    return parseSpotifyProfile(raw);
  }

  async getSavedTracksPage(
    role: AccountRole,
    offset = 0,
    limit = 50,
    signal?: AbortSignal
  ): Promise<SpotifyPagingResponse<{ added_at?: string; track?: RawMediaObject | null }>> {
    return this.request(role, `/me/tracks?limit=${limit}&offset=${offset}`, {
      method: 'GET',
      operation: 'read_get',
      signal,
    });
  }

  async getSavedAlbumsPage(
    role: AccountRole,
    offset = 0,
    limit = 50,
    signal?: AbortSignal
  ): Promise<
    SpotifyPagingResponse<{
      added_at?: string;
      album?: { id?: string; uri?: string; name?: string; artists?: Array<{ name?: string }> } | null;
    }>
  > {
    return this.request(role, `/me/albums?limit=${limit}&offset=${offset}`, {
      method: 'GET',
      operation: 'read_get',
      signal,
    });
  }

  async getSavedShowsPage(
    role: AccountRole,
    offset = 0,
    limit = 50,
    signal?: AbortSignal
  ): Promise<
    SpotifyPagingResponse<{
      added_at?: string;
      show?: { id?: string; uri?: string; name?: string; publisher?: string } | null;
    }>
  > {
    return this.request(role, `/me/shows?limit=${limit}&offset=${offset}`, {
      method: 'GET',
      operation: 'read_get',
      signal,
    });
  }

  async getFollowedArtistsPage(
    role: AccountRole,
    afterCursor?: string,
    limit = 50,
    signal?: AbortSignal
  ): Promise<{
    artists: {
      items: Array<{ id?: string; uri?: string; name?: string }>;
      total: number;
      next: string | null;
      cursors?: { after?: string | null };
    };
  }> {
    const query = new URLSearchParams({ type: 'artist', limit: String(limit) });
    if (afterCursor) query.set('after', afterCursor);
    return this.request(role, `/me/following?${query.toString()}`, {
      method: 'GET',
      operation: 'read_get',
      signal,
    });
  }

  async getPlaylistsPage(
    role: AccountRole,
    offset = 0,
    limit = 50,
    signal?: AbortSignal
  ): Promise<SpotifyPagingResponse<RawPlaylistObject>> {
    return this.request(role, `/me/playlists?limit=${limit}&offset=${offset}`, {
      method: 'GET',
      operation: 'read_get',
      signal,
    });
  }

  async getPlaylistItemsPage(
    role: AccountRole,
    playlistId: string,
    offset = 0,
    limit = PLAYLIST_ITEMS_BATCH_LIMIT,
    signal?: AbortSignal
  ): Promise<SpotifyPagingResponse<RawPlaylistItemEntry>> {
    const safeId = encodeURIComponent(playlistId);
    return this.request(
      role,
      `/playlists/${safeId}/items?limit=${limit}&offset=${offset}&additional_types=track,episode`,
      {
        method: 'GET',
        operation: 'read_get',
        signal,
      }
    );
  }

  /**
   * Checks library membership in strict 40-URI chunks via GET /v1/me/library/contains.
   */
  async checkLibraryContainsBatch(
    role: AccountRole,
    uris: readonly string[],
    signal?: AbortSignal
  ): Promise<boolean[]> {
    if (uris.length === 0) return [];
    if (uris.length > LIBRARY_BATCH_LIMIT) {
      throw new Error(`checkLibraryContainsBatch accepts at most ${LIBRARY_BATCH_LIMIT} URIs.`);
    }
    const encoded = uris.map((u) => encodeURIComponent(u)).join(',');
    return this.request<boolean[]>(role, `/me/library/contains?uris=${encoded}`, {
      method: 'GET',
      operation: 'read_get',
      signal,
    });
  }

  /**
   * Saves items using Spotify's current unified PUT /v1/me/library?uris=... (max 40 URIs).
   * Never falls back to deprecated endpoints on 404/405.
   */
  async saveLibraryBatch(
    role: AccountRole,
    uris: readonly string[],
    signal?: AbortSignal
  ): Promise<void> {
    if (uris.length === 0) return;
    if (uris.length > LIBRARY_BATCH_LIMIT) {
      throw new Error(`saveLibraryBatch accepts at most ${LIBRARY_BATCH_LIMIT} URIs.`);
    }
    const encoded = uris.map((u) => encodeURIComponent(u)).join(',');
    await this.request<void>(role, `/me/library?uris=${encoded}`, {
      method: 'PUT',
      operation: 'idempotent_put',
      signal,
    });
  }

  /**
   * Creates a playlist via POST /v1/me/playlists. Defaults to explicit private (`public: false`).
   */
  async createPlaylist(
    role: AccountRole,
    params: { name: string; description?: string; isPublic?: boolean },
    signal?: AbortSignal
  ): Promise<CreatePlaylistResult> {
    return this.request<CreatePlaylistResult>(role, '/me/playlists', {
      method: 'POST',
      operation: 'create_playlist_post',
      body: {
        name: params.name,
        description: params.description ?? '',
        public: params.isPublic ?? false,
      },
      signal,
    });
  }

  /**
   * Appends up to 100 URIs via POST /v1/playlists/{id}/items.
   */
  async addPlaylistItemsBatch(
    role: AccountRole,
    playlistId: string,
    uris: readonly string[],
    signal?: AbortSignal
  ): Promise<{ snapshot_id?: string }> {
    if (uris.length === 0) return {};
    if (uris.length > PLAYLIST_ITEMS_BATCH_LIMIT) {
      throw new Error(
        `addPlaylistItemsBatch accepts at most ${PLAYLIST_ITEMS_BATCH_LIMIT} URIs.`
      );
    }
    const safeId = encodeURIComponent(playlistId);
    return this.request<{ snapshot_id?: string }>(role, `/playlists/${safeId}/items`, {
      method: 'POST',
      operation: 'append_playlist_post',
      body: { uris },
      signal,
    });
  }
}
