import type { AccountRole, AuthSession } from '../../types/spotify';
import {
  clearAuthSession,
  getAuthSession,
  setAuthSession,
} from '../storage/sessionStorage';
import { SPOTIFY_TOKEN_URL } from './pkce';

const REFRESH_BUFFER_MS = 120_000; // Refresh if < 2 minutes left

export class ReauthRequiredError extends Error {
  readonly role: AccountRole;
  readonly reason: 'missing_session' | 'no_refresh_token' | 'invalid_grant' | 'refresh_failed';

  constructor(
    role: AccountRole,
    reason: ReauthRequiredError['reason'],
    message: string
  ) {
    super(message);
    this.name = 'ReauthRequiredError';
    this.role = role;
    this.reason = reason;
  }
}

/** Ensures only one token refresh is in flight per account role at any time. */
const inFlightRefreshes = new Map<AccountRole, Promise<AuthSession>>();

export function __resetInFlightRefreshesForTest(): void {
  inFlightRefreshes.clear();
}

export async function refreshSessionSingleFlight(
  role: AccountRole,
  fetchImpl: typeof fetch = fetch
): Promise<AuthSession> {
  const existing = inFlightRefreshes.get(role);
  if (existing) {
    return existing;
  }

  const refreshPromise = (async (): Promise<AuthSession> => {
    const session = getAuthSession(role);
    if (!session) {
      throw new ReauthRequiredError(
        role,
        'missing_session',
        `The ${role} Spotify account is not connected. Please sign in again.`
      );
    }
    if (!session.refreshToken) {
      clearAuthSession(role);
      throw new ReauthRequiredError(
        role,
        'no_refresh_token',
        `The ${role} session expired and no refresh token is available. Reconnect the ${role} account.`
      );
    }

    const body = new URLSearchParams({
      client_id: session.clientId,
      grant_type: 'refresh_token',
      refresh_token: session.refreshToken,
    });

    const response = await fetchImpl(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) {
      let errCode = '';
      try {
        const parsed = (await response.json()) as { error?: string };
        errCode = parsed.error ?? '';
      } catch {
        // ignore parse errors
      }
      if (errCode === 'invalid_grant' || response.status === 400 || response.status === 401) {
        clearAuthSession(role);
        throw new ReauthRequiredError(
          role,
          'invalid_grant',
          `Your ${role} Spotify authorization expired or was revoked. Reconnect the ${role} account to resume safely.`
        );
      }
      throw new ReauthRequiredError(
        role,
        'refresh_failed',
        `Could not refresh the ${role} Spotify token (HTTP ${response.status}).`
      );
    }

    const data = (await response.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };

    if (!data.access_token) {
      throw new ReauthRequiredError(
        role,
        'refresh_failed',
        `Spotify refresh response for ${role} did not contain an access token.`
      );
    }

    // Preserve previous refreshToken when Spotify omits a replacement
    const updated: AuthSession = {
      ...session,
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? session.refreshToken,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
      grantedScopes: data.scope
        ? data.scope.split(/\s+/).filter(Boolean)
        : session.grantedScopes,
    };

    setAuthSession(updated);
    return updated;
  })();

  inFlightRefreshes.set(role, refreshPromise);
  try {
    return await refreshPromise;
  } finally {
    inFlightRefreshes.delete(role);
  }
}

export async function getValidSession(
  role: AccountRole,
  fetchImpl: typeof fetch = fetch
): Promise<AuthSession> {
  const session = getAuthSession(role);
  if (!session) {
    throw new ReauthRequiredError(
      role,
      'missing_session',
      `Please connect your ${role} Spotify account first.`
    );
  }
  if (session.expiresAt - Date.now() > REFRESH_BUFFER_MS) {
    return session;
  }
  return refreshSessionSingleFlight(role, fetchImpl);
}
