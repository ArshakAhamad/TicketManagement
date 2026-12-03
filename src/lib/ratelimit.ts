// A very small in-memory limiter, enough to slow down password guessing on one server process.

const hits = new Map<string, { count: number; resetAt: number }>();

/** Returns true when the caller is over the limit. */
export function tooManyAttempts(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

export function clearAttempts(key: string): void {
  hits.delete(key);
}
