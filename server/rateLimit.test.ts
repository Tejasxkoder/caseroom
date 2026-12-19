import { describe, expect, it } from 'vitest';
import { DEFAULT_RATE_LIMIT, RateLimiter } from './rateLimit';

describe('rate limiter', () => {
  it('allows a full burst then rejects until tokens refill', () => {
    const limiter = new RateLimiter({ capacity: 3, refillPerSec: 2 }, 1000);
    expect(limiter.take(1000)).toBe(true);
    expect(limiter.take(1000)).toBe(true);
    expect(limiter.take(1000)).toBe(true);
    expect(limiter.take(1000)).toBe(false);

    // Half a second restores one token at 2/sec.
    expect(limiter.take(1500)).toBe(true);
    expect(limiter.take(1500)).toBe(false);
    expect(limiter.take(2000)).toBe(true);
  });

  it('never accumulates more than the burst capacity', () => {
    const limiter = new RateLimiter({ capacity: 2, refillPerSec: 100 }, 0);
    expect(limiter.take(0)).toBe(true);
    expect(limiter.take(0)).toBe(true);
    expect(limiter.take(10_000)).toBe(true);
    expect(limiter.take(10_000)).toBe(true);
    expect(limiter.take(10_000)).toBe(false);
  });

  it('defaults to a burst-friendly budget for interactive play', () => {
    expect(DEFAULT_RATE_LIMIT.capacity).toBeGreaterThanOrEqual(20);
    expect(DEFAULT_RATE_LIMIT.refillPerSec).toBeGreaterThan(0);
    const limiter = new RateLimiter(DEFAULT_RATE_LIMIT, 0);
    expect(limiter.take(0)).toBe(true);
  });
});
