/** Token-bucket rate limit for one WebSocket connection. */

export interface RateLimitOptions {
  /** How many messages can arrive back-to-back before throttling. */
  capacity: number;
  /** Tokens restored per second once the burst is spent. */
  refillPerSec: number;
}

export const DEFAULT_RATE_LIMIT: RateLimitOptions = { capacity: 30, refillPerSec: 10 };

export class RateLimiter {
  private tokens: number;
  private lastRefill: number;

  constructor(private readonly options: RateLimitOptions = DEFAULT_RATE_LIMIT, now = Date.now()) {
    this.tokens = options.capacity;
    this.lastRefill = now;
  }

  /** Spend one token for a message arriving at `now`; false means slow down. */
  take(now = Date.now()): boolean {
    const elapsedSec = Math.max(0, now - this.lastRefill) / 1000;
    this.tokens = Math.min(this.options.capacity, this.tokens + elapsedSec * this.options.refillPerSec);
    this.lastRefill = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
