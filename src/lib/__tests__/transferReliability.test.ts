import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AuthSession, CategorySelection } from '../../types/spotify';
import { SOURCE_READ_SCOPES } from '../auth/pkce';
import { SharedRateLimiter } from '../spotify/rateLimiter';
import { SpotifyClient } from '../spotify/spotifyClient';
import {
  __resetDbConnectionForTest,
  __setForceFailIndexedDbForTest,
  CheckpointPersistenceError,
  clearAllCheckpoints,
} from '../storage/indexedDb';
import { clearAllAuthSessions, setAuthSession } from '../storage/sessionStorage';
import { buildComparisonPlan } from '../transfer/comparisonEngine';
import { scanSourceLibrary } from '../transfer/libraryScanner';
import { __clearAllTransferLocksForTest, acquireTransferLock } from '../transfer/tabLock';
import {
  ResumeBlockedError,
  runTransfer,
  TransferLockConflictError,
} from '../transfer/transferEngine';
import { verifyTransferResult } from '../transfer/verificationEngine';

const CLIENT_ID = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

const ALL_DEST_SCOPES = [
  ...SOURCE_READ_SCOPES,
  'user-library-modify',
  'user-follow-modify',
  'playlist-modify-private',
  'playlist-modify-public',
];

function makeSession(role: 'source' | 'destination', accountId: string): AuthSession {
  return {
    role,
    clientId: CLIENT_ID,
    accessToken: `tok-${role}-${accountId}`,
    refreshToken: `ref-${role}-${accountId}`,
    expiresAt: Date.now() + 3_600_000,
    grantedScopes: role === 'source' ? [...SOURCE_READ_SCOPES] : [...ALL_DEST_SCOPES],
    profile: { accountId, id: accountId, displayName: `${role} ${accountId}` },
    connectedAt: Date.now(),
  };
}

function makeTrackUri(n: number): string {
  return `spotify:track:${String(n).padStart(22, '0')}`;
}

function makeEpisodeUri(n: number): string {
  return `spotify:episode:${String(n).padStart(22, '0')}`;
}

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(async () => {
  server.resetHandlers();
  __setForceFailIndexedDbForTest(false);
  __clearAllTransferLocksForTest();
  await clearAllCheckpoints();
});
afterAll(async () => {
  server.close();
  await __resetDbConnectionForTest();
});

describe('BeatHop Transfer Reliability & Mandatory Failure Scenarios', () => {
  let client: SpotifyClient;
  let sourceSession: AuthSession;
  let destSession: AuthSession;

  beforeEach(() => {
    clearAllAuthSessions();
    sourceSession = makeSession('source', 'acct_source_1');
    destSession = makeSession('destination', 'acct_dest_2');
    setAuthSession(sourceSession);
    setAuthSession(destSession);

    const limiter = new SharedRateLimiter();
    limiter.setSleepScaleMs(0);
    client = new SpotifyClient({ rateLimiter: limiter, transientBackoffBaseMs: 0 });
  });

  it('splits 41 missing library URIs (40+1) in reversed order, splits 101 playlist items (100+1), creates private playlists by default, and repeat run causes zero writes', async () => {
    const sourceTracks = Array.from({ length: 41 }, (_, i) => makeTrackUri(i + 1)); // newest = 1, oldest = 41
    const playlistTracks = Array.from({ length: 101 }, (_, i) => makeTrackUri(500 + i));

    const destSavedLibrary = new Set<string>();
    const destPlaylists: Array<{
      id: string;
      name: string;
      public: boolean;
      items: string[];
      snapshot_id: string;
    }> = [];
    const putBatchSizes: number[] = [];
    const writtenLibraryOrder: string[] = [];
    const postBatchSizes: number[] = [];

    server.use(
      http.get('https://api.spotify.com/v1/me/tracks', ({ request }) => {
        const auth = request.headers.get('authorization');
        const url = new URL(request.url);
        const offset = Number(url.searchParams.get('offset') ?? 0);
        const limit = Number(url.searchParams.get('limit') ?? 50);
        const list = auth?.includes('source') ? sourceTracks : Array.from(destSavedLibrary);
        const slice = list.slice(offset, offset + limit);
        return HttpResponse.json({
          items: slice.map((uri) => ({ track: { id: uri.split(':')[2], uri, name: uri } })),
          total: list.length,
          limit,
          offset,
          next: offset + slice.length < list.length ? 'next' : null,
        });
      }),
      http.get('https://api.spotify.com/v1/me/library/contains', ({ request }) => {
        const uris = (new URL(request.url).searchParams.get('uris') ?? '')
          .split(',')
          .filter(Boolean);
        return HttpResponse.json(uris.map((u) => destSavedLibrary.has(u)));
      }),
      http.put('https://api.spotify.com/v1/me/library', ({ request }) => {
        const uris = (new URL(request.url).searchParams.get('uris') ?? '')
          .split(',')
          .filter(Boolean);
        putBatchSizes.push(uris.length);
        for (const u of uris) {
          destSavedLibrary.add(u);
          writtenLibraryOrder.push(u);
        }
        return new HttpResponse(null, { status: 204 });
      }),
      http.get('https://api.spotify.com/v1/me/playlists', ({ request }) => {
        const auth = request.headers.get('authorization');
        if (auth?.includes('source')) {
          return HttpResponse.json({
            items: [
              {
                id: 'src-pl-101',
                uri: 'spotify:playlist:src-pl-101',
                name: 'Big Mix',
                description: '101 tracks',
                public: true,
                collaborative: false,
                snapshot_id: 'snap-src',
                owner: { id: 'acct_source_1', display_name: 'Source' },
                items: { total: 101 },
              },
            ],
            total: 1,
            limit: 50,
            offset: 0,
            next: null,
          });
        }
        return HttpResponse.json({
          items: destPlaylists.map((p) => ({
            id: p.id,
            uri: `spotify:playlist:${p.id}`,
            name: p.name,
            public: p.public,
            collaborative: false,
            snapshot_id: p.snapshot_id,
            owner: { id: 'acct_dest_2' },
            items: { total: p.items.length },
          })),
          total: destPlaylists.length,
          limit: 50,
          offset: 0,
          next: null,
        });
      }),
      http.get('https://api.spotify.com/v1/playlists/:id/items', ({ params, request }) => {
        const url = new URL(request.url);
        const offset = Number(url.searchParams.get('offset') ?? 0);
        const limit = Number(url.searchParams.get('limit') ?? 100);
        const id = String(params.id);
        const list =
          id === 'src-pl-101'
            ? playlistTracks
            : (destPlaylists.find((p) => p.id === id)?.items ?? []);
        const slice = list.slice(offset, offset + limit);
        return HttpResponse.json({
          items: slice.map((uri) => ({
            is_local: false,
            item: { id: uri.split(':')[2], uri, name: uri, type: 'track' },
          })),
          total: list.length,
          limit,
          offset,
          next: offset + slice.length < list.length ? 'next' : null,
        });
      }),
      http.post('https://api.spotify.com/v1/me/playlists', async ({ request }) => {
        const body = (await request.json()) as { name: string; public: boolean };
        const id = `dest-pl-${destPlaylists.length + 1}`;
        destPlaylists.push({
          id,
          name: body.name,
          public: body.public,
          items: [],
          snapshot_id: 'snap-0',
        });
        return HttpResponse.json({
          id,
          uri: `spotify:playlist:${id}`,
          name: body.name,
          public: body.public,
          snapshot_id: 'snap-0',
        });
      }),
      http.post('https://api.spotify.com/v1/playlists/:id/items', async ({ params, request }) => {
        const body = (await request.json()) as { uris: string[] };
        postBatchSizes.push(body.uris.length);
        const target = destPlaylists.find((p) => p.id === String(params.id))!;
        target.items.push(...body.uris);
        target.snapshot_id = `snap-${target.items.length}`;
        return HttpResponse.json({ snapshot_id: target.snapshot_id }, { status: 201 });
      })
    );

    const selection: CategorySelection = {
      likedSongs: true,
      playlists: true,
      savedAlbums: false,
      followedArtists: false,
      savedShows: false,
    };

    const scanned = await scanSourceLibrary(client, sourceSession.profile, selection);
    const plan = await buildComparisonPlan(client, scanned, destSession.profile, selection);

    const result = await runTransfer({
      client,
      clientId: CLIENT_ID,
      sourceSession,
      destinationSession: destSession,
      selection,
      plan,
    });

    expect(result.completed).toBe(true);
    expect(putBatchSizes).toEqual([40, 1]);
    // Reversed order: oldest track (41) written first, newest (1) written last
    expect(writtenLibraryOrder[0]).toBe(makeTrackUri(41));
    expect(writtenLibraryOrder[40]).toBe(makeTrackUri(1));

    // Playlist created private by default & split 100 + 1
    expect(destPlaylists).toHaveLength(1);
    expect(destPlaylists[0].public).toBe(false);
    expect(postBatchSizes).toEqual([100, 1]);
    expect(destPlaylists[0].items).toEqual(playlistTracks);

    // Post-transfer verification confirms all items
    const verified = await verifyTransferResult(
      client,
      plan,
      result.checkpoint,
      selection
    );
    expect(verified.report.status).toBe('verified');
    expect(verified.report.categories.likedSongs.verifiedAdded).toBe(41);
    expect(verified.report.categories.playlists.verifiedAdded).toBe(1);

    // Repeat library transfer: destination already has all 41 liked songs -> ZERO writes!
    const likedOnlySel: CategorySelection = {
      likedSongs: true,
      playlists: false,
      savedAlbums: false,
      followedArtists: false,
      savedShows: false,
    };
    const plan2 = await buildComparisonPlan(client, scanned, destSession.profile, likedOnlySel);
    expect(plan2.categories.likedSongs.alreadyExistsCount).toBe(41);
    expect(plan2.categories.likedSongs.toTransferCount).toBe(0);

    const writesBefore = putBatchSizes.length;
    await runTransfer({
      client,
      clientId: CLIENT_ID,
      sourceSession,
      destinationSession: destSession,
      selection: likedOnlySel,
      plan: plan2,
    });
    expect(putBatchSizes.length).toBe(writesBefore); // Zero unnecessary writes!
  });

  it('reconciles lost response after 100-item POST append succeeds server-side and appends only item 101 (zero duplicates)', async () => {
    const playlistTracks = Array.from({ length: 101 }, (_, i) => makeTrackUri(900 + i));
    const destItems: string[] = [];
    let appendPostAttempts = 0;

    server.use(
      http.get('https://api.spotify.com/v1/me/playlists', ({ request }) => {
        if (request.headers.get('authorization')?.includes('source')) {
          return HttpResponse.json({
            items: [
              {
                id: 'src-pl-drop',
                uri: 'spotify:playlist:src-pl-drop',
                name: 'Drop Resilience',
                owner: { id: 'acct_source_1' },
                items: { total: 101 },
              },
            ],
            total: 1,
            limit: 50,
            offset: 0,
            next: null,
          });
        }
        return HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0, next: null });
      }),
      http.get('https://api.spotify.com/v1/playlists/:id/items', ({ params, request }) => {
        const url = new URL(request.url);
        const offset = Number(url.searchParams.get('offset') ?? 0);
        const limit = Number(url.searchParams.get('limit') ?? 100);
        const list = String(params.id) === 'src-pl-drop' ? playlistTracks : destItems;
        const slice = list.slice(offset, offset + limit);
        return HttpResponse.json({
          items: slice.map((uri) => ({
            is_local: false,
            item: { id: uri.split(':')[2], uri, name: uri, type: 'track' },
          })),
          total: list.length,
          limit,
          offset,
          next: offset + slice.length < list.length ? 'next' : null,
        });
      }),
      http.post('https://api.spotify.com/v1/me/playlists', () =>
        HttpResponse.json({
          id: 'dest-pl-drop',
          uri: 'spotify:playlist:dest-pl-drop',
          name: 'Drop Resilience',
          public: false,
          snapshot_id: 's0',
        })
      ),
      http.post('https://api.spotify.com/v1/playlists/dest-pl-drop/items', async ({ request }) => {
        appendPostAttempts += 1;
        const body = (await request.json()) as { uris: string[] };
        destItems.push(...body.uris);
        if (appendPostAttempts === 1) {
          // Spotify APPLIED all 100 items, then the response was lost (502 / connection drop)!
          return new HttpResponse(null, { status: 502 });
        }
        return HttpResponse.json({ snapshot_id: `s-${destItems.length}` }, { status: 201 });
      })
    );

    const selection: CategorySelection = {
      likedSongs: false,
      playlists: true,
      savedAlbums: false,
      followedArtists: false,
      savedShows: false,
    };

    const scanned = await scanSourceLibrary(client, sourceSession.profile, selection);
    const plan = await buildComparisonPlan(client, scanned, destSession.profile, selection);
    const result = await runTransfer({
      client,
      clientId: CLIENT_ID,
      sourceSession,
      destinationSession: destSession,
      selection,
      plan,
    });

    expect(result.completed).toBe(true);
    // Attempt 1 (100 applied + 502 lost response) -> Reconcile confirmed -> Attempt 2 (only item 101!)
    expect(appendPostAttempts).toBe(2);
    expect(destItems).toHaveLength(101);
    expect(destItems).toEqual(playlistTracks);
  });

  it('pauses for manual resolution on lost POST /me/playlists response when two playlists share the same name', async () => {
    let createCalls = 0;
    const destPlaylists = [
      { id: 'existing-dup-1', name: 'Workout', items: [] as string[] },
      { id: 'existing-dup-2', name: 'Workout', items: [] as string[] },
    ];

    server.use(
      http.get('https://api.spotify.com/v1/me/playlists', ({ request }) => {
        if (request.headers.get('authorization')?.includes('source')) {
          return HttpResponse.json({
            items: [
              {
                id: 'src-workout',
                uri: 'spotify:playlist:src-workout',
                name: 'Workout',
                owner: { id: 'acct_source_1' },
                items: { total: 1 },
              },
            ],
            total: 1,
            limit: 50,
            offset: 0,
            next: null,
          });
        }
        return HttpResponse.json({
          items: destPlaylists.map((p) => ({
            id: p.id,
            uri: `spotify:playlist:${p.id}`,
            name: p.name,
            public: false,
            owner: { id: 'acct_dest_2' },
            items: { total: p.items.length },
          })),
          total: destPlaylists.length,
          limit: 50,
          offset: 0,
          next: null,
        });
      }),
      http.get('https://api.spotify.com/v1/playlists/:id/items', () =>
        HttpResponse.json({
          items: [{ is_local: false, item: { uri: makeTrackUri(1), name: 'Song 1', type: 'track' } }],
          total: 1,
          limit: 100,
          offset: 0,
          next: null,
        })
      ),
      http.post('https://api.spotify.com/v1/me/playlists', () => {
        createCalls += 1;
        // Lost response on create!
        return new HttpResponse(null, { status: 503 });
      })
    );

    const selection: CategorySelection = {
      likedSongs: false,
      playlists: true,
      savedAlbums: false,
      followedArtists: false,
      savedShows: false,
    };

    const scanned = await scanSourceLibrary(client, sourceSession.profile, selection);
    const plan = await buildComparisonPlan(client, scanned, destSession.profile, selection);

    // Confirm name collision detected without auto-merging
    expect(plan.playlists[0].conflictCandidates).toHaveLength(2);

    const res = await runTransfer({
      client,
      clientId: CLIENT_ID,
      sourceSession,
      destinationSession: destSession,
      selection,
      plan,
    });

    expect(res.completed).toBe(false);
    expect(createCalls).toBe(1); // Did NOT blindly create a second copy!
    expect(res.checkpoint.status).toBe('reconcile_needed');
    expect(res.checkpoint.reconcilePrompt?.kind).toBe('ambiguous_playlist_create');
  });

  it('preserves [A, B, A, episode] in exact order, logs local & null skips, and handles editorial 404 without creating empty clones', async () => {
    const uriA = makeTrackUri(10);
    const uriB = makeTrackUri(20);
    const uriEp = makeEpisodeUri(30);
    const createdPlaylists: string[] = [];
    const followedUris: string[] = [];
    const destAppended: string[] = [];

    server.use(
      http.get('https://api.spotify.com/v1/me/playlists', ({ request }) => {
        if (request.headers.get('authorization')?.includes('source')) {
          return HttpResponse.json({
            items: [
              {
                id: 'pl-mixed',
                uri: 'spotify:playlist:pl-mixed',
                name: 'Mixed Repeats & Podcast',
                owner: { id: 'acct_source_1' },
                items: { total: 6 },
              },
              {
                id: 'pl-editorial',
                uri: 'spotify:playlist:pl-editorial',
                name: 'Today’s Top Hits',
                owner: { id: 'spotify' },
                items: { total: 50 },
              },
            ],
            total: 2,
            limit: 50,
            offset: 0,
            next: null,
          });
        }
        return HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0, next: null });
      }),
      http.get('https://api.spotify.com/v1/playlists/pl-mixed/items', () =>
        HttpResponse.json({
          items: [
            { is_local: false, item: { uri: uriA, name: 'Track A', type: 'track' } },
            { is_local: false, item: { uri: uriB, name: 'Track B', type: 'track' } },
            { is_local: false, item: { uri: uriA, name: 'Track A', type: 'track' } },
            { is_local: false, item: { uri: uriEp, name: 'Episode 1', type: 'episode' } },
            { is_local: true, item: { uri: 'spotify:local:::demo:120', name: 'My Local MP3' } },
            { is_local: false, item: null },
          ],
          total: 6,
          limit: 100,
          offset: 0,
          next: null,
        })
      ),
      http.get('https://api.spotify.com/v1/playlists/pl-editorial/items', () =>
        HttpResponse.json({ error: { status: 404, message: 'Not found' } }, { status: 404 })
      ),
      http.post('https://api.spotify.com/v1/me/playlists', async ({ request }) => {
        const body = (await request.json()) as { name: string };
        createdPlaylists.push(body.name);
        return HttpResponse.json({
          id: 'dest-mixed',
          uri: 'spotify:playlist:dest-mixed',
          name: body.name,
          public: false,
          snapshot_id: 's1',
        });
      }),
      http.post('https://api.spotify.com/v1/playlists/dest-mixed/items', async ({ request }) => {
        const body = (await request.json()) as { uris: string[] };
        destAppended.push(...body.uris);
        return HttpResponse.json({ snapshot_id: 's2' }, { status: 201 });
      }),
      http.put('https://api.spotify.com/v1/me/library', ({ request }) => {
        const uris = (new URL(request.url).searchParams.get('uris') ?? '').split(',');
        followedUris.push(...uris);
        return new HttpResponse(null, { status: 204 });
      })
    );

    server.use(
      http.get('https://api.spotify.com/v1/playlists/pl-mixed/items', () =>
        HttpResponse.json({
          items: [
            { is_local: false, item: { uri: uriA, name: 'Track A', type: 'track' } },
            { is_local: false, item: { uri: uriB, name: 'Track B', type: 'track' } },
            { is_local: false, item: { uri: uriA, name: 'Track A', type: 'track' } },
            { is_local: false, item: { uri: uriA, name: 'Track A', type: 'track' } },
            { is_local: false, item: { uri: uriEp, name: 'Episode 1', type: 'episode' } },
            { is_local: true, item: { uri: 'spotify:local:::demo:120', name: 'My Local MP3' } },
            { is_local: false, item: null },
          ],
          total: 7,
          limit: 100,
          offset: 0,
          next: null,
        })
      )
    );

    const selection: CategorySelection = {
      likedSongs: false,
      playlists: true,
      savedAlbums: false,
      followedArtists: false,
      savedShows: false,
    };

    const scanned = await scanSourceLibrary(client, sourceSession.profile, selection);
    const plan = await buildComparisonPlan(client, scanned, destSession.profile, selection);
    const res = await runTransfer({
      client,
      clientId: CLIENT_ID,
      sourceSession,
      destinationSession: destSession,
      selection,
      plan,
    });

    expect(res.completed).toBe(true);
    // Exact ordered preservation including triple-repeated Track A and podcast episode
    expect(destAppended).toEqual([uriA, uriB, uriA, uriA, uriEp]);
    // Editorial playlist was NOT cloned as an empty playlist — followed instead!
    expect(createdPlaylists).toEqual(['Mixed Repeats & Podcast']);
    expect(followedUris).toEqual(['spotify:playlist:pl-editorial']);
    // 2 skipped items in pl-mixed + 1 editorial explanation recorded
    expect(
      res.checkpoint.skippedItems.filter((s) => s.containerName === 'Mixed Repeats & Podcast')
    ).toHaveLength(2);
  });

  it('enforces single-tab lock, fails closed on IndexedDB write failure, blocks wrong destination on resume, and marks verification pending on QUOTA_EXCEEDED', async () => {
    const uri1 = makeTrackUri(77);
    let putCalls = 0;

    server.use(
      http.get('https://api.spotify.com/v1/me/tracks', () =>
        HttpResponse.json({
          items: [{ track: { id: '77', uri: uri1, name: 'Track 77' } }],
          total: 1,
          limit: 50,
          offset: 0,
          next: null,
        })
      ),
      http.get('https://api.spotify.com/v1/me/library/contains', () =>
        HttpResponse.json([false])
      ),
      http.put('https://api.spotify.com/v1/me/library', () => {
        putCalls += 1;
        return new HttpResponse(null, { status: 204 });
      })
    );

    const selection: CategorySelection = {
      likedSongs: true,
      playlists: false,
      savedAlbums: false,
      followedArtists: false,
      savedShows: false,
    };
    const scanned = await scanSourceLibrary(client, sourceSession.profile, selection);
    const plan = await buildComparisonPlan(client, scanned, destSession.profile, selection);

    // 1. Two tabs competing -> second tab blocked immediately with zero writes
    const activeLock = await acquireTransferLock('tab-A');
    expect(activeLock.acquired).toBe(true);
    await expect(
      runTransfer({
        client,
        clientId: CLIENT_ID,
        sourceSession,
        destinationSession: destSession,
        selection,
        plan,
        lockOwnerId: 'tab-B',
      })
    ).rejects.toThrow(TransferLockConflictError);
    expect(putCalls).toBe(0);
    if (activeLock.acquired) activeLock.release();

    // 2. IndexedDB persistence failure -> fails closed BEFORE any write to Spotify!
    __setForceFailIndexedDbForTest(true);
    await expect(
      runTransfer({
        client,
        clientId: CLIENT_ID,
        sourceSession,
        destinationSession: destSession,
        selection,
        plan,
      })
    ).rejects.toThrow(CheckpointPersistenceError);
    expect(putCalls).toBe(0);
    __setForceFailIndexedDbForTest(false);

    // 3. Normal transfer succeeds, then verification hits QUOTA_EXCEEDED -> pending_verification
    const runRes = await runTransfer({
      client,
      clientId: CLIENT_ID,
      sourceSession,
      destinationSession: destSession,
      selection,
      plan,
    });
    expect(runRes.completed).toBe(true);

    // 4. Attempting to resume with a DIFFERENT destination account_id -> blocked!
    const wrongDest = makeSession('destination', 'acct_wrong_999');
    await expect(
      runTransfer({
        client,
        clientId: CLIENT_ID,
        sourceSession,
        destinationSession: wrongDest,
        selection,
        plan,
        existingCheckpoint: runRes.checkpoint,
      })
    ).rejects.toThrow(ResumeBlockedError);

    // 5. Verification hits QUOTA_EXCEEDED -> gracefully marked pending_verification
    server.use(
      http.get('https://api.spotify.com/v1/me/library/contains', () =>
        HttpResponse.json(
          { error: { status: 429, message: 'Quota hit', reason: 'QUOTA_EXCEEDED' } },
          { status: 429, headers: { 'Retry-After': '900' } }
        )
      )
    );
    const verified = await verifyTransferResult(
      client,
      plan,
      runRes.checkpoint,
      selection
    );
    expect(verified.report.status).toBe('pending_verification');
    expect(verified.checkpoint.status).toBe('pending_verification');
  });

  it('recovers cleanly from abrupt browser close with pending IndexedDB append, blocks on source drift, and pauses cleanly on revoked refresh token', async () => {
    const uri1 = makeTrackUri(301);
    const uri2 = makeTrackUri(302);
    const destItems = [uri1]; // Simulate batch 0 (uri1) already applied before tab crashed!
    const appendedOnResume: string[] = [];

    server.use(
      http.get('https://api.spotify.com/v1/me/playlists', ({ request }) => {
        if (request.headers.get('authorization')?.includes('source')) {
          return HttpResponse.json({
            items: [
              {
                id: 'pl-crash',
                uri: 'spotify:playlist:pl-crash',
                name: 'Crash Recovery',
                owner: { id: 'acct_source_1' },
                items: { total: 2 },
              },
            ],
            total: 1,
            limit: 50,
            offset: 0,
            next: null,
          });
        }
        return HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0, next: null });
      }),
      http.get('https://api.spotify.com/v1/playlists/:id/items', ({ params, request }) => {
        const url = new URL(request.url);
        const offset = Number(url.searchParams.get('offset') ?? 0);
        const list = String(params.id) === 'pl-crash' ? [uri1, uri2] : destItems;
        const slice = list.slice(offset, offset + 100);
        return HttpResponse.json({
          items: slice.map((uri) => ({
            is_local: false,
            item: { uri, name: uri, type: 'track' },
          })),
          total: list.length,
          limit: 100,
          offset,
          next: null,
        });
      }),
      http.post('https://api.spotify.com/v1/playlists/dest-crash/items', async ({ request }) => {
        const body = (await request.json()) as { uris: string[] };
        appendedOnResume.push(...body.uris);
        destItems.push(...body.uris);
        return HttpResponse.json({ snapshot_id: 'snap-resumed' }, { status: 201 });
      })
    );

    const selection: CategorySelection = {
      likedSongs: false,
      playlists: true,
      savedAlbums: false,
      followedArtists: false,
      savedShows: false,
    };

    const scanned = await scanSourceLibrary(client, sourceSession.profile, selection);
    const plan = await buildComparisonPlan(client, scanned, destSession.profile, selection);

    // Simulated checkpoint persisted right before browser closed mid-append of [uri1]
    const crashedCheckpoint = {
      jobId: 'job-crashed-1',
      clientId: CLIENT_ID,
      sourceAccountId: sourceSession.profile.accountId,
      destinationAccountId: destSession.profile.accountId,
      status: 'running' as const,
      category: 'playlists' as const,
      sourcePlaylistId: 'pl-crash',
      destinationPlaylistId: 'dest-crash',
      playlistIdMap: { 'pl-crash': 'dest-crash' },
      libraryCursor: { likedSongs: 0, savedAlbums: 0, followedArtists: 0, savedShows: 0 },
      playlistItemCursor: { 'pl-crash': 0 },
      completedPlaylistIds: [],
      lastConfirmedIndex: 0,
      pendingOperation: {
        kind: 'append_playlist_items' as const,
        sourcePlaylistId: 'pl-crash',
        destinationPlaylistId: 'dest-crash',
        playlistName: 'Crash Recovery',
        expectedPosition: 0,
        batchStartIndex: 0,
        batchUris: [uri1],
        batchDigest: 'digest-1',
        createdAt: Date.now() - 5000,
      },
      transferPlanHash: plan.planHash,
      confirmedCounts: {
        likedSongs: 0,
        playlists: 0,
        savedAlbums: 0,
        followedArtists: 0,
        savedShows: 0,
      },
      alreadyPresentCounts: {
        likedSongs: 0,
        playlists: 0,
        savedAlbums: 0,
        followedArtists: 0,
        savedShows: 0,
      },
      skippedItems: [],
      failedItems: [],
      createdAt: Date.now() - 10_000,
      updatedAt: Date.now() - 5000,
      expiresAt: Date.now() + 60_000,
    };

    // 1. Source plan drift -> blocked before writing!
    await expect(
      runTransfer({
        client,
        clientId: CLIENT_ID,
        sourceSession,
        destinationSession: destSession,
        selection,
        plan: { ...plan, planHash: 'different-source-hash' },
        existingCheckpoint: crashedCheckpoint,
      })
    ).rejects.toMatchObject({ code: 'source_plan_changed' });

    // 2. Valid resume reconciles [uri1] as already present and writes ONLY [uri2]
    const resumed = await runTransfer({
      client,
      clientId: CLIENT_ID,
      sourceSession,
      destinationSession: destSession,
      selection,
      plan,
      existingCheckpoint: crashedCheckpoint,
    });
    expect(resumed.completed).toBe(true);
    expect(appendedOnResume).toEqual([uri2]);
    expect(destItems).toEqual([uri1, uri2]);

    // 3. Mid-transfer revoked refresh token (invalid_grant) -> pauses cleanly in reauth_required
    const expiredDest: AuthSession = {
      ...destSession,
      expiresAt: Date.now() - 5000,
      refreshToken: 'revoked-refresh-token',
    };
    setAuthSession(expiredDest);
    server.use(
      http.post('https://accounts.spotify.com/api/token', () =>
        HttpResponse.json({ error: 'invalid_grant' }, { status: 400 })
      )
    );

    const reauthEvents: string[] = [];
    const reauthRes = await runTransfer({
      client,
      clientId: CLIENT_ID,
      sourceSession,
      destinationSession: expiredDest,
      selection,
      plan,
      callbacks: {
        onReauthRequired: (role) => reauthEvents.push(role),
      },
    });
    expect(reauthRes.completed).toBe(false);
    expect(reauthRes.checkpoint.status).toBe('reauth_required');
    expect(reauthEvents).toEqual(['destination']);
  });
});
