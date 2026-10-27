import type { Env } from "./env";

const DAY = 24 * 60 * 60_000;
export const PAIRING_CODE_RETENTION_MS = DAY;
export const MUTATION_RESULT_RETENTION_MS = 30 * DAY;
export const RATE_LIMIT_RETENTION_MS = DAY;

/** Limpieza periódica. Los registros y sus tombstones se conservan para no romper cursores antiguos. */
export async function runMaintenance(env: Env, now: number): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM pairing_codes WHERE expires_at < ?1").bind(now - PAIRING_CODE_RETENTION_MS),
    env.DB.prepare("DELETE FROM mutation_results WHERE created_at < ?1").bind(now - MUTATION_RESULT_RETENTION_MS),
    env.DB.prepare("DELETE FROM rate_limits WHERE window_start < ?1").bind(now - RATE_LIMIT_RETENTION_MS),
  ]);
}
