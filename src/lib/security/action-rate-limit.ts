/**
 * Lightweight, Edge-safe per-user sliding-window rate limiter for sensitive
 * server actions and media ticket endpoints (checkout order creation, free
 * library DRM ticket issuance). Bounded in memory with automatic pruning.
 */

interface WindowBucket {
  timestamps: number[];
}

const MAX_BUCKETS = 5000;
const buckets = new Map<string, WindowBucket>();

function pruneBuckets(nowMs: number, maxWindowMs: number) {
  if (buckets.size < MAX_BUCKETS) return;
  const cutoff = nowMs - maxWindowMs;
  for (const [key, bucket] of buckets) {
    if (
      bucket.timestamps.length === 0 ||
      bucket.timestamps[bucket.timestamps.length - 1] < cutoff
    ) {
      buckets.delete(key);
    }
  }
  if (buckets.size >= MAX_BUCKETS) {
    const oldest = buckets.keys().next().value;
    if (oldest) buckets.delete(oldest);
  }
}

export interface SlidingRateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function consumeSlidingWindowRateLimit(params: {
  namespace: string;
  identifier: string;
  limit: number;
  windowSeconds: number;
  nowMs?: number;
}): SlidingRateLimitResult {
  const nowMs = params.nowMs ?? Date.now();
  const windowMs = Math.max(1000, params.windowSeconds * 1000);
  const key = `${params.namespace}:${params.identifier}`;

  pruneBuckets(nowMs, windowMs);

  const cutoff = nowMs - windowMs;
  const existing = buckets.get(key);
  const active = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

  if (active.length >= params.limit) {
    const retryMs = Math.max(1000, active[0] + windowMs - nowMs);
    buckets.set(key, { timestamps: active });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryMs / 1000),
    };
  }

  active.push(nowMs);
  buckets.set(key, { timestamps: active });

  return {
    allowed: true,
    remaining: Math.max(0, params.limit - active.length),
    retryAfterSeconds: 0,
  };
}

/** Test-only helper to clear in-memory sliding-window buckets. */
export function resetSlidingWindowRateLimits(): void {
  buckets.clear();
}
