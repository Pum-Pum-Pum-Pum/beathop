import type { RateLimitNotice } from '../../types/spotify';

export type RateLimitListener = (notice: RateLimitNotice | null) => void;

export function parseRetryAfterSeconds(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const parsed = Math.ceil(Number(trimmed));
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    const delta = Math.ceil((dateMs - Date.now()) / 1000);
    return Math.max(0, delta);
  }
  return null;
}

export function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Coordinates rate-limit waits across BOTH Source and Destination requests,
 * because Spotify Personal quotas & rolling windows are shared per developer account.
 */
export class SharedRateLimiter {
  private pausedUntil = 0;
  private listeners = new Set<RateLimitListener>();
  private sleepScaleMs = 1000;

  /** Allows tests to speed up Retry-After sleeps while still exercising full retry logic. */
  setSleepScaleMs(scaleMs: number): void {
    this.sleepScaleMs = Math.max(0, scaleMs);
  }

  subscribe(listener: RateLimitListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(notice: RateLimitNotice | null): void {
    for (const listener of this.listeners) {
      listener(notice);
    }
  }

  async waitForWindow(signal?: AbortSignal): Promise<void> {
    const remaining = this.pausedUntil - Date.now();
    if (remaining > 0) {
      await sleepAbortable(remaining, signal);
    }
  }

  async handleOrdinaryRateLimit(
    retryAfterSeconds: number,
    attempt: number,
    maxRetries: number,
    signal?: AbortSignal
  ): Promise<void> {
    const safeSeconds = Math.max(1, retryAfterSeconds);
    const durationMs = safeSeconds * this.sleepScaleMs;
    const retryAfterUntil = Date.now() + durationMs;
    this.pausedUntil = Math.max(this.pausedUntil, retryAfterUntil);

    this.emit({
      retryAfterSeconds: safeSeconds,
      attempt,
      maxRetries,
      retryAfterUntil,
    });

    try {
      await sleepAbortable(durationMs, signal);
    } finally {
      if (Date.now() >= this.pausedUntil) {
        this.emit(null);
      }
    }
  }

  reset(): void {
    this.pausedUntil = 0;
    this.emit(null);
  }
}

export const sharedRateLimiter = new SharedRateLimiter();
