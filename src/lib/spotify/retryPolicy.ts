export type OperationKind =
  | 'read_get'
  | 'idempotent_put'
  | 'create_playlist_post'
  | 'append_playlist_post';

export const MAX_ORDINARY_429_RETRIES = 3;
export const MAX_SAFE_TRANSIENT_RETRIES = 2;

export class SpotifyQuotaExceededError extends Error {
  readonly retryAfterSeconds: number | null;
  readonly endpoint: string;

  constructor(endpoint: string, retryAfterSeconds: number | null, message?: string) {
    super(
      message ||
        (retryAfterSeconds !== null
          ? `Spotify quota exceeded (QUOTA_EXCEEDED). Try again after ${retryAfterSeconds}s.`
          : 'Spotify quota exceeded (QUOTA_EXCEEDED). Wait time unavailable — try again later.')
    );
    this.name = 'SpotifyQuotaExceededError';
    this.endpoint = endpoint;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class UncertainWriteError extends Error {
  readonly operation: OperationKind;
  readonly endpoint: string;
  readonly status?: number;
  readonly causeError?: unknown;

  constructor(
    operation: OperationKind,
    endpoint: string,
    message: string,
    status?: number,
    causeError?: unknown
  ) {
    super(message);
    this.name = 'UncertainWriteError';
    this.operation = operation;
    this.endpoint = endpoint;
    this.status = status;
    this.causeError = causeError;
  }
}

export class SpotifyApiError extends Error {
  readonly status: number;
  readonly endpoint: string;
  readonly reason?: string;
  readonly isAllowlistError: boolean;
  readonly isInsufficientScope: boolean;

  constructor(params: {
    status: number;
    endpoint: string;
    message: string;
    reason?: string;
    isAllowlistError?: boolean;
    isInsufficientScope?: boolean;
  }) {
    super(params.message);
    this.name = 'SpotifyApiError';
    this.status = params.status;
    this.endpoint = params.endpoint;
    this.reason = params.reason;
    this.isAllowlistError = Boolean(params.isAllowlistError);
    this.isInsufficientScope = Boolean(params.isInsufficientScope);
  }
}

/**
 * Only GET and idempotent PUT may retry automatically on network errors or 5xx.
 * Non-idempotent POST operations MUST reconcile destination state before any retry.
 */
export function canAutoRetryTransientFailure(operation: OperationKind): boolean {
  return operation === 'read_get' || operation === 'idempotent_put';
}
