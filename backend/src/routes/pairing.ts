import type { AuthenticatedContext, RequestContext } from "../context";
import {
  formatPairingCode,
  generateDeviceToken,
  generatePairingCode,
  hashPairingCode,
  hashToken,
  normalizePairingCode,
} from "../crypto";
import { ApiError, json, readJsonBody, SMALL_BODY_LIMIT_BYTES, toIso } from "../http";
import { enforceRateLimit, RATE_LIMITS } from "../rateLimit";
import { parseDeviceName, requireExactKeys } from "../validation";

export const PAIRING_CODE_TTL_MS = 10 * 60_000;

export async function createPairingCode(ctx: AuthenticatedContext): Promise<Response> {
  const { auth, env, now } = ctx;
  await enforceRateLimit(env.DB, `create-code:${auth.deviceId}`, RATE_LIMITS.createPairingCode, now);

  const code = generatePairingCode();
  const expiresAt = now + PAIRING_CODE_TTL_MS;
  await env.DB.prepare(
    `INSERT INTO pairing_codes (code_hash, group_id, created_by_device_id, created_at, expires_at)
     VALUES (?1, ?2, ?3, ?4, ?5)`,
  )
    .bind(await hashPairingCode(code), auth.groupId, auth.deviceId, now, expiresAt)
    .run();

  return json({ code: formatPairingCode(code), expiresAt: toIso(expiresAt) }, 201);
}

export async function redeemPairingCode(ctx: RequestContext): Promise<Response> {
  const { env, now } = ctx;
  await enforceRateLimit(env.DB, `redeem:${ctx.clientKey}`, RATE_LIMITS.redeemPairingCode, now);
  const body = requireExactKeys(await readJsonBody(ctx.request, SMALL_BODY_LIMIT_BYTES), ["code", "deviceName"]);
  const deviceName = parseDeviceName(body.deviceName);
  const normalized = typeof body.code === "string" ? normalizePairingCode(body.code) : null;
  if (normalized === null) {
    throw invalidCode();
  }
  const codeHash = await hashPairingCode(normalized);

  const target = await env.DB.prepare(
    `SELECT p.group_id AS group_id
       FROM pairing_codes p
       JOIN devices d ON d.id = p.created_by_device_id
      WHERE p.code_hash = ?1 AND p.used_at IS NULL AND p.expires_at > ?2 AND d.revoked_at IS NULL`,
  )
    .bind(codeHash, now)
    .first<{ group_id: string }>();
  if (!target) {
    throw invalidCode();
  }

  const deviceId = crypto.randomUUID();
  const token = generateDeviceToken();
  const tokenHash = await hashToken(token);
  const [claim] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE pairing_codes SET used_at = ?1, used_by_device_id = ?2
        WHERE code_hash = ?3 AND used_at IS NULL AND expires_at > ?1`,
    ).bind(now, deviceId, codeHash),
    env.DB.prepare(
      `INSERT INTO devices (id, group_id, name, token_hash, created_at, last_seen_at)
       SELECT ?1, group_id, ?2, ?3, ?4, ?4 FROM pairing_codes
        WHERE code_hash = ?5 AND used_by_device_id = ?1`,
    ).bind(deviceId, deviceName, tokenHash, now, codeHash),
  ]);
  if (!claim || claim.meta.changes !== 1) {
    throw invalidCode();
  }

  return json({ groupId: target.group_id, deviceId, token }, 201);
}

function invalidCode(): ApiError {
  return new ApiError(400, "invalid_pairing_code", "Código de vinculación incorrecto, usado o caducado.");
}
