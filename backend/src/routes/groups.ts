import type { RequestContext } from "../context";
import { generateDeviceToken, hashToken } from "../crypto";
import { json, readJsonBody, SMALL_BODY_LIMIT_BYTES } from "../http";
import { enforceRateLimit, RATE_LIMITS } from "../rateLimit";
import { parseDeviceName, requireExactKeys } from "../validation";

export async function createGroup(ctx: RequestContext): Promise<Response> {
  await enforceRateLimit(ctx.env.DB, `create-group:${ctx.clientKey}`, RATE_LIMITS.createGroup, ctx.now);
  const body = requireExactKeys(await readJsonBody(ctx.request, SMALL_BODY_LIMIT_BYTES), ["deviceName"]);
  const deviceName = parseDeviceName(body.deviceName);

  const groupId = crypto.randomUUID();
  const deviceId = crypto.randomUUID();
  const token = generateDeviceToken();
  const tokenHash = await hashToken(token);
  const db = ctx.env.DB;

  await db.batch([
    db.prepare("INSERT INTO groups (id, created_at) VALUES (?1, ?2)").bind(groupId, ctx.now),
    db.prepare("INSERT INTO group_cursors (group_id, value) VALUES (?1, 0)").bind(groupId),
    db
      .prepare(
        `INSERT INTO devices (id, group_id, name, token_hash, created_at, last_seen_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?5)`,
      )
      .bind(deviceId, groupId, deviceName, tokenHash, ctx.now),
  ]);

  return json({ groupId, deviceId, token }, 201);
}
