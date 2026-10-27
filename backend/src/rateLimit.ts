import { ApiError } from "./http";

export interface RateLimitRule {
  limit: number;
  windowMs: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const RATE_LIMITS = {
  ipGlobal: { limit: 300, windowMs: MINUTE },
  createGroup: { limit: 10, windowMs: HOUR },
  redeemPairingCode: { limit: 10, windowMs: 15 * MINUTE },
  createPairingCode: { limit: 10, windowMs: HOUR },
  device: { limit: 120, windowMs: MINUTE },
} satisfies Record<string, RateLimitRule>;

/** Ventana fija almacenada en D1. Lanza 429 con Retry-After cuando se supera el límite. */
export async function enforceRateLimit(
  db: D1Database,
  bucket: string,
  rule: RateLimitRule,
  now: number,
): Promise<void> {
  const windowStart = Math.floor(now / rule.windowMs) * rule.windowMs;
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (bucket, window_start, count) VALUES (?1, ?2, 1)
       ON CONFLICT(bucket, window_start) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(bucket, windowStart)
    .first<{ count: number }>();
  const count = row?.count ?? 1;
  if (count > rule.limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((windowStart + rule.windowMs - now) / 1000));
    throw new ApiError(429, "rate_limited", "Demasiadas peticiones. Reintenta más tarde.", {
      "retry-after": String(retryAfterSeconds),
    });
  }
}
