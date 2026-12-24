/**
 * Retry delays in milliseconds for attempt 1, 2, 3, ...
 * 30 seconds, 2 minutes, 10 minutes, 30 minutes, then 1 hour for any later attempt.
 */
export const RETRY_DELAYS_MS = [30_000, 120_000, 600_000, 1_800_000, 3_600_000];

export function retryDelayMs(attempt: number): number {
  if (attempt < 1) return RETRY_DELAYS_MS[0];
  return RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length) - 1];
}
