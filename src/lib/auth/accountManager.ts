import type { AuthSession, SpotifyUserProfile } from '../../types/spotify';
import { redactSensitiveStrings } from '../backup/csvSanitizer';
import { clearAllAuthSessions } from '../storage/sessionStorage';
import { saveClientId, validateClientId } from '../storage/localPrefs';
import { OAuthCallbackError } from './pkce';

const SPOTIFY_ME_URL = 'https://api.spotify.com/v1/me';

export class SameAccountError extends Error {
  readonly accountId: string;

  constructor(accountId: string) {
    super(
      'Source and destination accounts are the same Spotify account. Sign out of Spotify and connect a different destination account in this tab.'
    );
    this.name = 'SameAccountError';
    this.accountId = accountId;
  }
}

export function classify403Error(
  rawMessage: string,
  endpoint: string
): {
  isPremiumOwnerError: boolean;
  isAllowlistError: boolean;
  isInsufficientScope: boolean;
  friendlyMessage: string;
  safeDetail?: string;
} {
  const safeDetail = rawMessage
    ? redactSensitiveStrings(rawMessage).trim().slice(0, 220)
    : undefined;
  const lower = (safeDetail ?? '').toLowerCase();

  const isPremiumOwnerError = lower.includes('premium');
  const isInsufficientScope =
    !isPremiumOwnerError &&
    (lower.includes('insufficient client scope') || lower.includes('scope'));
  const isAllowlistError =
    !isPremiumOwnerError &&
    !isInsufficientScope &&
    (lower.includes('not registered') ||
      lower.includes('user may not be registered') ||
      lower.includes('allowlist') ||
      endpoint === '/me' ||
      endpoint === SPOTIFY_ME_URL);

  if (isPremiumOwnerError) {
    return {
      isPremiumOwnerError: true,
      isAllowlistError: false,
      isInsufficientScope: false,
      safeDetail,
      friendlyMessage:
        'Spotify’s Personal Web API tier requires the Spotify account that owns the Developer Dashboard app to have an active Spotify Premium subscription. Create the Developer Dashboard app under whichever of your two accounts has Spotify Premium, add the other account in User Management, and paste that app’s Client ID into BeatHop.',
    };
  }

  if (isAllowlistError) {
    return {
      isPremiumOwnerError: false,
      isAllowlistError: true,
      isInsufficientScope: false,
      safeDetail,
      friendlyMessage:
        'Spotify rejected this account with 403 Forbidden. Double-check two things in developer.spotify.com/dashboard: (1) the email in User Management matches this Spotify account’s exact Account Profile email (watch out for Google/Apple login aliases), and (2) the app owner account has an active Spotify Premium subscription.',
    };
  }

  if (isInsufficientScope) {
    return {
      isPremiumOwnerError: false,
      isAllowlistError: false,
      isInsufficientScope: true,
      safeDetail,
      friendlyMessage:
        'Missing Spotify permission scope for this action. Reconnect the account and accept all requested permissions.',
    };
  }

  return {
    isPremiumOwnerError: false,
    isAllowlistError: false,
    isInsufficientScope: false,
    safeDetail,
    friendlyMessage: safeDetail || 'Spotify denied access (HTTP 403).',
  };
}

export function parseSpotifyProfile(raw: unknown): SpotifyUserProfile {
  if (!raw || typeof raw !== 'object') {
    throw new OAuthCallbackError(
      'invalid_profile',
      'Spotify returned an unexpected profile response.'
    );
  }
  const obj = raw as Record<string, unknown>;
  const accountIdRaw =
    typeof obj.account_id === 'string' && obj.account_id.trim()
      ? obj.account_id.trim()
      : typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : '';

  if (!accountIdRaw) {
    throw new OAuthCallbackError(
      'invalid_profile',
      'Spotify profile did not include a valid account identifier.'
    );
  }

  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : accountIdRaw;
  const displayName =
    typeof obj.display_name === 'string' && obj.display_name.trim()
      ? obj.display_name.trim()
      : id;

  return {
    accountId: accountIdRaw,
    id,
    displayName,
  };
}

export async function verifyAccountConnection(
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<SpotifyUserProfile> {
  const res = await fetchImpl(SPOTIFY_ME_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    let rawMsg = '';
    try {
      const text = await res.text();
      if (text) {
        try {
          const parsed = JSON.parse(text) as { error?: { message?: string } };
          rawMsg = parsed.error?.message ?? text;
        } catch {
          rawMsg = text;
        }
      }
    } catch {
      // ignore body read error
    }

    if (res.status === 403) {
      const classified = classify403Error(rawMsg, '/me');
      if (classified.isPremiumOwnerError) {
        throw new OAuthCallbackError(
          'premium_owner_required',
          classified.friendlyMessage,
          undefined,
          classified.safeDetail
        );
      }
      if (classified.isAllowlistError) {
        throw new OAuthCallbackError(
          'allowlist_rejected',
          classified.friendlyMessage,
          undefined,
          classified.safeDetail
        );
      }
      if (classified.isInsufficientScope) {
        throw new OAuthCallbackError(
          'missing_scope',
          classified.friendlyMessage,
          undefined,
          classified.safeDetail
        );
      }
    }

    throw new OAuthCallbackError(
      'invalid_profile',
      `Connected token failed profile verification (HTTP ${res.status}${rawMsg ? `: ${rawMsg}` : ''}).`
    );
  }

  const json = await res.json();
  return parseSpotifyProfile(json);
}

export function assertDistinctAccounts(
  source: AuthSession | null,
  destination: AuthSession | null
): void {
  if (!source?.profile?.accountId || !destination?.profile?.accountId) {
    throw new Error('Both source and destination accounts must have verified account identifiers.');
  }
  if (source.profile.accountId === destination.profile.accountId) {
    throw new SameAccountError(source.profile.accountId);
  }
}

export function changeClientIdSafely(rawClientId: string): string {
  const validation = validateClientId(rawClientId);
  if (!validation.valid) {
    throw new Error(validation.error ?? 'Invalid Spotify Client ID.');
  }
  saveClientId(validation.normalized);
  // Changing Client ID always invalidates both OAuth sessions
  clearAllAuthSessions();
  return validation.normalized;
}
