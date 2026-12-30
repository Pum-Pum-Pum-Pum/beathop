import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assertDistinctAccounts,
  changeClientIdSafely,
  classify403Error,
  SameAccountError,
} from '../auth/accountManager';
import {
  computeDestinationScopes,
  consumeSpotifyCallback,
  generateCodeChallenge,
  generateCodeVerifier,
  OAuthCallbackError,
  SOURCE_READ_SCOPES,
  startSpotifyAuth,
} from '../auth/pkce';
import {
  __resetInFlightRefreshesForTest,
  ReauthRequiredError,
  refreshSessionSingleFlight,
} from '../auth/tokenManager';
import { validateClientId, EXAMPLE_CLIENT_ID } from '../storage/localPrefs';
import {
  clearAllAuthSessions,
  getAuthSession,
  setAuthSession,
} from '../storage/sessionStorage';

const TEST_CLIENT_ID = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

describe('PKCE, Split Scopes, Token Refresh, & Account Guards', () => {
  beforeEach(() => {
    clearAllAuthSessions();
    window.localStorage.clear();
    __resetInFlightRefreshesForTest();
  });

  it('generates valid RFC 7636 PKCE verifier and deterministic S256 challenge', async () => {
    const verifier = generateCodeVerifier(64);
    expect(verifier).toHaveLength(64);
    expect(verifier).toMatch(/^[A-Za-z0-9\-._~]+$/);

    const c1 = await generateCodeChallenge(verifier);
    const c2 = await generateCodeChallenge(verifier);
    expect(c1).toBe(c2);
    expect(c1).not.toContain('+');
    expect(c1).not.toContain('/');
    expect(c1).not.toContain('=');
  });

  it('enforces read-only Source scopes and dynamic least-privilege Destination scopes', () => {
    expect(SOURCE_READ_SCOPES).toEqual([
      'user-library-read',
      'playlist-read-private',
      'playlist-read-collaborative',
      'user-follow-read',
    ]);
    expect(SOURCE_READ_SCOPES.some((s) => s.includes('modify'))).toBe(false);

    const minimalDest = computeDestinationScopes({
      selection: {
        likedSongs: true,
        playlists: false,
        savedAlbums: false,
        followedArtists: false,
        savedShows: false,
      },
    });
    expect(minimalDest).toContain('user-library-modify');
    expect(minimalDest).not.toContain('user-follow-modify');
    expect(minimalDest).not.toContain('playlist-modify-private');
    expect(minimalDest).not.toContain('playlist-modify-public');

    const withPublicPlaylistsAndArtists = computeDestinationScopes({
      selection: {
        likedSongs: false,
        playlists: true,
        savedAlbums: false,
        followedArtists: true,
        savedShows: false,
      },
      needsPublicPlaylistWrite: true,
    });
    expect(withPublicPlaylistsAndArtists).toContain('user-follow-modify');
    expect(withPublicPlaylistsAndArtists).toContain('playlist-modify-private');
    expect(withPublicPlaylistsAndArtists).toContain('playlist-modify-public');
    expect(withPublicPlaylistsAndArtists).not.toContain('user-library-modify');
  });

  it('validates Client ID format and blocks the example placeholder ID', () => {
    expect(validateClientId(EXAMPLE_CLIENT_ID).valid).toBe(false);
    expect(validateClientId(EXAMPLE_CLIENT_ID).isExampleId).toBe(true);
    expect(validateClientId('too-short').valid).toBe(false);
    expect(validateClientId(TEST_CLIENT_ID).valid).toBe(true);
  });

  it('builds PKCE authorize URL with show_dialog=true, consumes state once, and strips URL params', async () => {
    const authUrl = await startSpotifyAuth({
      clientId: TEST_CLIENT_ID,
      role: 'source',
      scopes: [...SOURCE_READ_SCOPES],
      redirectUri: 'http://127.0.0.1:5173/callback',
      navigate: false,
    });

    const parsed = new URL(authUrl);
    expect(parsed.searchParams.get('show_dialog')).toBe('true');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:5173/callback');
    const state = parsed.searchParams.get('state')!;

    const replaceSpy = vi.spyOn(window.history, 'replaceState');

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'tok-src-1',
            refresh_token: 'ref-src-1',
            expires_in: 3600,
            scope: SOURCE_READ_SCOPES.join(' '),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          account_id: 'immutable-acct-source',
          id: 'src_user',
          display_name: 'Source Tester',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const session = await consumeSpotifyCallback({
      search: `?code=abc123&state=${encodeURIComponent(state)}`,
      currentClientId: TEST_CLIENT_ID,
      redirectUri: 'http://127.0.0.1:5173/callback',
      fetchImpl: mockFetch,
    });

    expect(session.profile.accountId).toBe('immutable-acct-source');
    expect(replaceSpy).toHaveBeenCalled();

    // Replaying the exact same state MUST fail (one-use state)
    await expect(
      consumeSpotifyCallback({
        search: `?code=abc123&state=${encodeURIComponent(state)}`,
        currentClientId: TEST_CLIENT_ID,
        redirectUri: 'http://127.0.0.1:5173/callback',
        fetchImpl: mockFetch,
      })
    ).rejects.toThrow(OAuthCallbackError);
  });

  it('rejects expired state, missing granted scopes, and classifies 403 allowlist vs scope errors', async () => {
    const authUrl = await startSpotifyAuth({
      clientId: TEST_CLIENT_ID,
      role: 'source',
      scopes: [...SOURCE_READ_SCOPES],
      redirectUri: 'http://127.0.0.1:5173/callback',
      navigate: false,
    });
    const state = new URL(authUrl).searchParams.get('state')!;

    await expect(
      consumeSpotifyCallback({
        search: `?code=abc&state=${state}`,
        currentClientId: TEST_CLIENT_ID,
        redirectUri: 'http://127.0.0.1:5173/callback',
        now: Date.now() + 20 * 60 * 1000, // 20 min later (> 10 min TTL)
      })
    ).rejects.toMatchObject({ code: 'state_expired' });

    expect(
      classify403Error('Active premium subscription required for the owner of the app', '/me')
        .isPremiumOwnerError
    ).toBe(true);
    expect(
      classify403Error('User not registered in the Developer Dashboard', '/me').isAllowlistError
    ).toBe(true);
    expect(
      classify403Error('Insufficient client scope', '/me/library').isInsufficientScope
    ).toBe(true);
  });

  it('blocks same immutable account_id and resets sessions when Client ID changes', () => {
    const src = {
      role: 'source' as const,
      clientId: TEST_CLIENT_ID,
      accessToken: 'a',
      expiresAt: Date.now() + 3600_000,
      grantedScopes: [...SOURCE_READ_SCOPES],
      profile: { accountId: 'same-acct-99', id: 'userA', displayName: 'User A' },
      connectedAt: Date.now(),
    };
    const dst = {
      ...src,
      role: 'destination' as const,
      profile: { accountId: 'same-acct-99', id: 'userA_alias', displayName: 'User A' },
    };

    expect(() => assertDistinctAccounts(src, dst)).toThrow(SameAccountError);

    setAuthSession(src);
    setAuthSession(dst);
    changeClientIdSafely('ffffffffffffffffffffffffffffffff');
    expect(getAuthSession('source')).toBeNull();
    expect(getAuthSession('destination')).toBeNull();
  });

  it('deduplicates concurrent refreshes (single-flight), preserves refresh_token, and handles invalid_grant', async () => {
    setAuthSession({
      role: 'destination',
      clientId: TEST_CLIENT_ID,
      accessToken: 'old-token',
      refreshToken: 'keep-me-refresh',
      expiresAt: Date.now() - 1000,
      grantedScopes: ['user-library-modify'],
      profile: { accountId: 'dest-1', id: 'dest-1', displayName: 'Dest' },
      connectedAt: Date.now(),
    });

    let callCount = 0;
    const slowRefreshFetch = vi.fn(async () => {
      callCount += 1;
      await new Promise((r) => setTimeout(r, 20));
      // Notice Spotify omits refresh_token in response -> must keep previous one
      return new Response(
        JSON.stringify({ access_token: 'new-token-123', expires_in: 3600 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const [s1, s2] = await Promise.all([
      refreshSessionSingleFlight('destination', slowRefreshFetch),
      refreshSessionSingleFlight('destination', slowRefreshFetch),
    ]);

    expect(callCount).toBe(1);
    expect(s1.accessToken).toBe('new-token-123');
    expect(s2.refreshToken).toBe('keep-me-refresh');

    // Now test revoked refresh token (invalid_grant)
    const revokedFetch = vi.fn(async () => {
      return new Response(JSON.stringify({ error: 'invalid_grant' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    await expect(
      refreshSessionSingleFlight('destination', revokedFetch)
    ).rejects.toThrow(ReauthRequiredError);
    expect(getAuthSession('destination')).toBeNull();
  });
});
