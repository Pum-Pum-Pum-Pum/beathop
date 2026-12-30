import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SharedRateLimiter } from '../spotify/rateLimiter';
import {
  SpotifyApiError,
  SpotifyQuotaExceededError,
  UncertainWriteError,
} from '../spotify/retryPolicy';
import { SpotifyClient } from '../spotify/spotifyClient';
import { clearAllAuthSessions, setAuthSession } from '../storage/sessionStorage';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('SpotifyClient — 429, QUOTA_EXCEEDED, Operation Retry Policy, & Empty PUTs', () => {
  let rateLimiter: SharedRateLimiter;
  let client: SpotifyClient;

  beforeEach(() => {
    clearAllAuthSessions();
    setAuthSession({
      role: 'destination',
      clientId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
      accessToken: 'valid-dest-token',
      refreshToken: 'valid-refresh',
      expiresAt: Date.now() + 3_600_000,
      grantedScopes: ['user-library-modify', 'playlist-modify-private'],
      profile: { accountId: 'dest-acc', id: 'dest-acc', displayName: 'Dest' },
      connectedAt: Date.now(),
    });

    rateLimiter = new SharedRateLimiter();
    rateLimiter.setSleepScaleMs(1); // 1ms per second for instant deterministic tests
    client = new SpotifyClient({
      rateLimiter,
      transientBackoffBaseMs: 1,
    });
  });

  it('accepts empty 200 and 204 responses on PUT /v1/me/library without JSON parsing failure', async () => {
    let calls = 0;
    server.use(
      http.put('https://api.spotify.com/v1/me/library', () => {
        calls += 1;
        return calls === 1
          ? new HttpResponse(null, { status: 204 })
          : new HttpResponse('', { status: 200 });
      })
    );

    await expect(
      client.saveLibraryBatch('destination', ['spotify:track:1111111111111111111111'])
    ).resolves.toBeUndefined();
    await expect(
      client.saveLibraryBatch('destination', ['spotify:track:2222222222222222222222'])
    ).resolves.toBeUndefined();
    expect(calls).toBe(2);
  });

  it('retries ordinary 429 up to 3 times using Retry-After and succeeds when recovered', async () => {
    let attempts = 0;
    const notices: number[] = [];
    rateLimiter.subscribe((n) => {
      if (n) notices.push(n.attempt);
    });

    server.use(
      http.get('https://api.spotify.com/v1/me', () => {
        attempts += 1;
        if (attempts <= 3) {
          return HttpResponse.json(
            { error: { status: 429, message: 'Rate limited' } },
            { status: 429, headers: { 'Retry-After': '2' } }
          );
        }
        return HttpResponse.json({
          account_id: 'dest-acc',
          id: 'dest-acc',
          display_name: 'Dest',
        });
      })
    );

    const profile = await client.getCurrentProfile('destination');
    expect(profile.accountId).toBe('dest-acc');
    expect(attempts).toBe(4); // 1 initial + 3 retries
    expect(notices).toEqual([1, 2, 3]);
  });

  it('halts immediately with ZERO automatic retries on 429 QUOTA_EXCEEDED', async () => {
    let attempts = 0;
    server.use(
      http.put('https://api.spotify.com/v1/me/library', () => {
        attempts += 1;
        return HttpResponse.json(
          { error: { status: 429, message: 'Quota exceeded', reason: 'QUOTA_EXCEEDED' } },
          { status: 429, headers: { 'Retry-After': '1800' } }
        );
      })
    );

    await expect(
      client.saveLibraryBatch('destination', ['spotify:track:1111111111111111111111'])
    ).rejects.toMatchObject({
      name: 'SpotifyQuotaExceededError',
      retryAfterSeconds: 1800,
    });
    expect(attempts).toBe(1);
  });

  it('reports null retryAfterSeconds when QUOTA_EXCEEDED omits Retry-After header', async () => {
    server.use(
      http.put('https://api.spotify.com/v1/me/library', () =>
        HttpResponse.json(
          { error: { status: 429, message: 'Quota exceeded', reason: 'QUOTA_EXCEEDED' } },
          { status: 429 }
        )
      )
    );

    try {
      await client.saveLibraryBatch('destination', ['spotify:track:1111111111111111111111']);
      expect.fail('Expected SpotifyQuotaExceededError');
    } catch (err) {
      expect(err).toBeInstanceOf(SpotifyQuotaExceededError);
      expect((err as SpotifyQuotaExceededError).retryAfterSeconds).toBeNull();
    }
  });

  it('auto-retries transient 503 on GET, but NEVER blindly retries POST (throws UncertainWriteError)', async () => {
    let getCalls = 0;
    let postCalls = 0;

    server.use(
      http.get('https://api.spotify.com/v1/me', () => {
        getCalls += 1;
        if (getCalls === 1) return new HttpResponse(null, { status: 503 });
        return HttpResponse.json({ account_id: 'dest-acc', id: 'dest-acc', display_name: 'Dest' });
      }),
      http.post('https://api.spotify.com/v1/playlists/pl1/items', () => {
        postCalls += 1;
        return new HttpResponse(null, { status: 503 });
      })
    );

    const profile = await client.getCurrentProfile('destination');
    expect(profile.accountId).toBe('dest-acc');
    expect(getCalls).toBe(2);

    await expect(
      client.addPlaylistItemsBatch('destination', 'pl1', ['spotify:track:1111111111111111111111'])
    ).rejects.toThrow(UncertainWriteError);
    expect(postCalls).toBe(1); // Zero blind retries on POST!
  });

  it('never falls back to deprecated legacy endpoints when /me/library returns 404/405', async () => {
    let legacyCalled = false;
    server.use(
      http.put('https://api.spotify.com/v1/me/library', () =>
        HttpResponse.json({ error: { status: 404, message: 'Not found' } }, { status: 404 })
      ),
      http.put('https://api.spotify.com/v1/me/tracks', () => {
        legacyCalled = true;
        return new HttpResponse(null, { status: 200 });
      })
    );

    await expect(
      client.saveLibraryBatch('destination', ['spotify:track:1111111111111111111111'])
    ).rejects.toThrow(SpotifyApiError);
    expect(legacyCalled).toBe(false);
  });

  it('invokes fetch without binding `this` to SpotifyClient (prevents browser Illegal invocation)', async () => {
    const strictBrowserFetch = function (this: unknown) {
      if (this instanceof SpotifyClient) {
        throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({ account_id: 'dest-acc', id: 'dest-acc', display_name: 'Dest' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    } as unknown as typeof fetch;

    const strictClient = new SpotifyClient({
      fetchImpl: strictBrowserFetch,
      rateLimiter,
      transientBackoffBaseMs: 0,
    });
    const profile = await strictClient.getCurrentProfile('destination');
    expect(profile.accountId).toBe('dest-acc');
  });
});
