const buckets = new Map();

export function checkRateLimit(key = 'global', limit = 10, windowMs = 60_000, now = Date.now()) {
  const bucketKey = String(key || 'global');
  const existing = buckets.get(bucketKey) || [];
  const active = existing.filter((ts) => now - ts < windowMs);
  if (active.length >= limit) {
    buckets.set(bucketKey, active);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((windowMs - (now - active[0])) / 1000)),
    };
  }
  active.push(now);
  buckets.set(bucketKey, active);
  return {
    allowed: true,
    remaining: Math.max(0, limit - active.length),
    retryAfterSec: 0,
  };
}

export function resetRateLimits() {
  buckets.clear();
}
