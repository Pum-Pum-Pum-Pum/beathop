import type { AccountRole, AuthSession, CategorySelection, PendingAuthState } from '../../types/spotify';
import { setAuthSession, setPendingAuthState, takePendingAuthState } from '../storage/sessionStorage';
import { verifyAccountConnection } from './accountManager';

export const SPOTIFY_AUTH_URL = 'https://accounts.spotify.com/authorize';
export const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
export const AUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

/** Source account strictly uses read-only scopes to protect the original library. */
export const SOURCE_READ_SCOPES = [
  'user-library-read',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-follow-read',
] as const;

export const DESTINATION_BASE_READ_SCOPES = [...SOURCE_READ_SCOPES] as const;

export interface DestinationScopeOptions {
  selection: CategorySelection;
  /** Needed when following public/external playlists via /me/library or creating public playlists. */
  needsPublicPlaylistWrite?: boolean;
}

export function computeDestinationScopes(options: DestinationScopeOptions): string[] {
  const scopes = new Set<string>(DESTINATION_BASE_READ_SCOPES);
  const { selection, needsPublicPlaylistWrite } = options;

  if (selection.likedSongs || selection.savedAlbums || selection.savedShows) {
    scopes.add('user-library-modify');
  }
  if (selection.followedArtists) {
    scopes.add('user-follow-modify');
  }
  if (selection.playlists) {
    scopes.add('playlist-modify-private');
    if (needsPublicPlaylistWrite) {
      scopes.add('playlist-modify-public');
    }
  }

  return Array.from(scopes);
}

export function checkGrantedScopes(
  grantedScopes: string[],
  requiredScopes: string[]
): { ok: boolean; missing: string[] } {
  const grantedSet = new Set(grantedScopes);
  const missing = requiredScopes.filter((scope) => !grantedSet.has(scope));
  return { ok: missing.length === 0, missing };
}

export function getRedirectUri(): string {
  if (typeof window === 'undefined') {
    const site = (import.meta.env?.VITE_SITE_URL || 'https://beathop.pages.dev').replace(/\/+$/, '');
    return `${site}/callback`;
  }
  const cleanOrigin = window.location.origin.replace(/\/+$/, '');
  return `${cleanOrigin}/callback`;
}

export function isLocalhostOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hostname === 'localhost';
}

export function getLoopbackUrlForCurrentLocation(): string {
  if (typeof window === 'undefined') return 'http://127.0.0.1:5173';
  const url = new URL(window.location.href);
  url.hostname = '127.0.0.1';
  return url.toString();
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const VERIFIER_CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';

export function generateCodeVerifier(length = 64): string {
  const safeLength = Math.max(43, Math.min(128, length));
  const randomBytes = new Uint8Array(safeLength);
  crypto.getRandomValues(randomBytes);
  let output = '';
  for (let i = 0; i < safeLength; i += 1) {
    output += VERIFIER_CHARSET[randomBytes[i] % VERIFIER_CHARSET.length];
  }
  return output;
}

export async function generateCodeChallenge(verifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return bytesToBase64Url(new Uint8Array(digest));
}

export function generateStateNonce(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export interface StartAuthParams {
  clientId: string;
  role: AccountRole;
  scopes: string[];
  redirectUri?: string;
  navigate?: boolean;
}

export async function startSpotifyAuth(params: StartAuthParams): Promise<string> {
  const { clientId, role, scopes } = params;
  const redirectUri = params.redirectUri ?? getRedirectUri();
  const codeVerifier = generateCodeVerifier(64);
  const codeChallenge = await generateCodeChallenge(codeVerifier);
  const state = generateStateNonce();
  const now = Date.now();

  const pending: PendingAuthState = {
    state,
    role,
    clientId,
    redirectUri,
    codeVerifier,
    requestedScopes: scopes,
    createdAt: now,
    expiresAt: now + AUTH_STATE_TTL_MS,
  };

  setPendingAuthState(pending);

  const authUrl = new URL(SPOTIFY_AUTH_URL);
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('scope', scopes.join(' '));
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('show_dialog', 'true');

  const finalUrl = authUrl.toString();
  if (params.navigate !== false && typeof window !== 'undefined') {
    window.location.assign(finalUrl);
  }
  return finalUrl;
}

export class OAuthCallbackError extends Error {
  readonly code:
    | 'access_denied'
    | 'missing_params'
    | 'state_mismatch'
    | 'state_expired'
    | 'client_id_mismatch'
    | 'redirect_uri_mismatch'
    | 'token_exchange_failed'
    | 'premium_owner_required'
    | 'allowlist_rejected'
    | 'missing_scope'
    | 'invalid_profile';
  readonly missingScopes?: string[];
  readonly spotifyDetail?: string;

  constructor(
    code: OAuthCallbackError['code'],
    message: string,
    missingScopes?: string[],
    spotifyDetail?: string
  ) {
    super(message);
    this.name = 'OAuthCallbackError';
    this.code = code;
    this.missingScopes = missingScopes;
    this.spotifyDetail = spotifyDetail;
  }
}

export interface ConsumeCallbackParams {
  search: string;
  currentClientId: string;
  redirectUri?: string;
  fetchImpl?: typeof fetch;
  now?: number;
}

export async function consumeSpotifyCallback(
  params: ConsumeCallbackParams
): Promise<AuthSession> {
  const fetchFn = params.fetchImpl ?? fetch;
  const now = params.now ?? Date.now();
  const redirectUri = params.redirectUri ?? getRedirectUri();
  const searchParams = new URLSearchParams(params.search);

  // Immediately strip sensitive query parameters (?code=...&state=...) from browser history
  if (typeof window !== 'undefined' && window.history?.replaceState) {
    window.history.replaceState({}, document.title, window.location.pathname || '/callback');
  }

  const oauthError = searchParams.get('error');
  const code = searchParams.get('code');
  const returnedState = searchParams.get('state');

  // Consume one-use state atomically so replays are impossible
  const pending = takePendingAuthState();

  if (oauthError) {
    throw new OAuthCallbackError(
      'access_denied',
      oauthError === 'access_denied'
        ? 'Spotify authorization was cancelled before granting access.'
        : `Spotify authorization returned an error: ${oauthError}`
    );
  }

  if (!code || !returnedState) {
    throw new OAuthCallbackError(
      'missing_params',
      'Missing authorization code or state in callback URL. Start sign-in again from BeatHop.'
    );
  }

  if (!pending || pending.state !== returnedState) {
    throw new OAuthCallbackError(
      'state_mismatch',
      'This login callback is invalid or was already consumed. Start a fresh sign-in from the same BeatHop tab.'
    );
  }

  if (now > pending.expiresAt) {
    throw new OAuthCallbackError(
      'state_expired',
      'This Spotify login session expired before completing. Please sign in again.'
    );
  }

  if (pending.clientId !== params.currentClientId) {
    throw new OAuthCallbackError(
      'client_id_mismatch',
      'Your Spotify Client ID changed during sign-in. Reconnect with the current Client ID.'
    );
  }

  if (pending.redirectUri !== redirectUri) {
    throw new OAuthCallbackError(
      'redirect_uri_mismatch',
      'The callback origin did not match the redirect URI that initiated sign-in.'
    );
  }

  const body = new URLSearchParams({
    client_id: pending.clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: pending.redirectUri,
    code_verifier: pending.codeVerifier,
  });

  const tokenRes = await fetchFn(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!tokenRes.ok) {
    let detail = `HTTP ${tokenRes.status}`;
    try {
      const errJson = (await tokenRes.json()) as { error_description?: string; error?: string };
      if (errJson.error_description || errJson.error) {
        detail = errJson.error_description ?? errJson.error ?? detail;
      }
    } catch {
      // ignore unparseable body
    }
    throw new OAuthCallbackError(
      'token_exchange_failed',
      `Failed to exchange PKCE code for a Spotify token (${detail}). Verify your Client ID and Redirect URI (${pending.redirectUri}) in the Spotify Developer Dashboard.`
    );
  }

  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  if (!tokenData.access_token) {
    throw new OAuthCallbackError(
      'token_exchange_failed',
      'Spotify token response did not include an access token.'
    );
  }

  const grantedScopes = (tokenData.scope ?? '').split(/\s+/).filter(Boolean);
  const scopeCheck = checkGrantedScopes(grantedScopes, pending.requestedScopes);
  if (!scopeCheck.ok) {
    throw new OAuthCallbackError(
      'missing_scope',
      `Spotify did not grant all requested permissions (missing: ${scopeCheck.missing.join(', ')}). Reconnect and accept the requested permissions.`,
      scopeCheck.missing
    );
  }

  // Test the connection immediately with GET /v1/me to confirm allowlist & immutable account_id
  const profile = await verifyAccountConnection(tokenData.access_token, fetchFn);

  const session: AuthSession = {
    role: pending.role,
    clientId: pending.clientId,
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    expiresAt: now + (tokenData.expires_in ?? 3600) * 1000,
    grantedScopes,
    profile,
    connectedAt: now,
  };

  setAuthSession(session);
  return session;
}
