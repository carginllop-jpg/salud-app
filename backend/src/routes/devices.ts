import type { AuthenticatedContext } from "../context";
import { ApiError, json, noContent, toIso } from "../http";
import { UUID_PATTERN } from "../validation";

interface DeviceRow {
  id: string;
  name: string;
  created_at: number;
  last_seen_at: number | null;
  revoked_at: number | null;
}

export async function listDevices(ctx: AuthenticatedContext): Promise<Response> {
  const { results } = await ctx.env.DB.prepare(
    `SELECT id, name, created_at, last_seen_at, revoked_at FROM devices
      WHERE group_id = ?1 ORDER BY created_at ASC, id ASC`,
  )
    .bind(ctx.auth.groupId)
    .all<DeviceRow>();

  return json({
    devices: results.map((row) => ({
      id: row.id,
      name: row.name,
      createdAt: toIso(row.created_at),
      lastSeenAt: row.last_seen_at === null ? null : toIso(row.last_seen_at),
      revokedAt: row.revoked_at === null ? null : toIso(row.revoked_at),
      current: row.id === ctx.auth.deviceId,
    })),
  });
}

export async function revokeDevice(ctx: AuthenticatedContext, deviceIdParam: string): Promise<Response> {
  const { env, auth, now } = ctx;
  if (!UUID_PATTERN.test(deviceIdParam)) {
    throw notFound();
  }
  const deviceId = deviceIdParam.toLowerCase();
  const [revocation] = await env.DB.batch([
    env.DB.prepare(
      "UPDATE devices SET revoked_at = ?1 WHERE id = ?2 AND group_id = ?3 AND revoked_at IS NULL",
    ).bind(now, deviceId, auth.groupId),
    env.DB.prepare(
      `UPDATE pairing_codes SET expires_at = ?1
        WHERE created_by_device_id = ?2 AND group_id = ?3 AND used_at IS NULL AND expires_at > ?1`,
    ).bind(now, deviceId, auth.groupId),
  ]);
  if (revocation && revocation.meta.changes === 1) {
    return noContent();
  }
  const existing = await env.DB.prepare("SELECT id FROM devices WHERE id = ?1 AND group_id = ?2")
    .bind(deviceId, auth.groupId)
    .first<{ id: string }>();
  if (!existing) {
    throw notFound();
  }
  return noContent();
}

function notFound(): ApiError {
  return new ApiError(404, "not_found", "Dispositivo no encontrado en este grupo.");
}
