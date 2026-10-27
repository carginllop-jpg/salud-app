import type { Env } from "./env";
import { hashToken, TOKEN_PATTERN } from "./crypto";
import { ApiError } from "./http";

export interface AuthContext {
  deviceId: string;
  groupId: string;
}

interface DeviceAuthRow {
  id: string;
  group_id: string;
  last_seen_at: number | null;
  revoked_at: number | null;
}

const LAST_SEEN_RESOLUTION_MS = 60_000;

export async function authenticate(request: Request, env: Env, now: number): Promise<AuthContext> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer (\S+)$/.exec(header);
  const token = match?.[1];
  if (!token || !TOKEN_PATTERN.test(token)) {
    throw unauthorized();
  }
  const row = await env.DB.prepare(
    "SELECT id, group_id, last_seen_at, revoked_at FROM devices WHERE token_hash = ?1",
  )
    .bind(await hashToken(token))
    .first<DeviceAuthRow>();
  if (!row || row.revoked_at !== null) {
    throw unauthorized();
  }
  if (row.last_seen_at === null || now - row.last_seen_at >= LAST_SEEN_RESOLUTION_MS) {
    await env.DB.prepare("UPDATE devices SET last_seen_at = ?1 WHERE id = ?2").bind(now, row.id).run();
  }
  return { deviceId: row.id, groupId: row.group_id };
}

function unauthorized(): ApiError {
  return new ApiError(401, "unauthorized", "Token de dispositivo ausente, inválido o revocado.", {
    "www-authenticate": "Bearer",
  });
}
