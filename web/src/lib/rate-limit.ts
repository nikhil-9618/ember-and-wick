import type { Store } from "./db";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/** Keeps one document small even under a sustained burst. */
const MAX_HITS_PER_KEY = 500;

/**
 * Sliding-window rate limiting backed by MongoDB.
 *
 * Each accepted request appends its timestamp to a list and drops entries older
 * than the window. The pipeline runs as one atomic document update, so two
 * concurrent requests cannot lose each other's hit (EW-R16). Unlike a fixed
 * window, a burst at the end of one window and the start of the next is counted
 * together, so an attacker cannot double their budget by timing the boundary.
 */
export async function checkRateLimit(
  db: Store,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const now = Math.floor(Date.now() / 1000);
  const since = now - windowSeconds + 1;

  const row = (await db.rate_limits.findOneAndUpdate(
    { _id: key },
    [
      {
        $set: {
          hits: {
            $slice: [
              {
                $filter: {
                  input: {
                    $concatArrays: [{ $ifNull: ["$hits", []] }, [now]],
                  },
                  as: "hit",
                  cond: { $gte: ["$$hit", since] },
                },
              },
              -MAX_HITS_PER_KEY,
            ],
          },
        },
      },
    ] as any,
    { upsert: true, returnDocument: "after" },
  )) as unknown as { hits?: number[] } | null;

  const hits = Array.isArray(row?.hits) ? row.hits : [];
  const count = hits.length;
  const oldest = count > 0 ? Math.min(...hits) : now;
  // The next slot frees when the oldest hit leaves the window.
  const retryAfterSeconds = Math.max(1, oldest + windowSeconds - now);

  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: count > limit ? retryAfterSeconds : windowSeconds,
  };
}

export async function pruneRateLimits(db: Store): Promise<void> {
  const cutoff = Math.floor(Date.now() / 1000) - 24 * 60 * 60;
  await db.rate_limits.deleteMany({
    $or: [{ hits: { $size: 0 } }, { hits: { $not: { $elemMatch: { $gte: cutoff } } } }],
  } as any);
}
