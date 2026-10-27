import type { AuthContext } from "../auth";
import type { AuthenticatedContext } from "../context";
import { ApiError, json, readJsonBody, toIso } from "../http";
import { MAX_PUSH_BODY_BYTES, parsePushRequest, type EntityName, type Mutation } from "../validation";

export const DEFAULT_PULL_LIMIT = 200;
export const MAX_PULL_LIMIT = 500;
const MAX_APPLY_ATTEMPTS = 3;

interface RecordRow {
  entity: EntityName;
  id: string;
  revision: number;
  cursor: number;
  deleted: number;
  payload: string;
  updated_at: number;
}

interface ServerRecord {
  revision: number;
  cursor: number;
  deleted: boolean;
  payload: unknown;
  updatedAt: string;
}

type PushResult =
  | { idempotencyKey: string; entity: string; id: string; status: "applied"; revision: number; cursor: number }
  | { idempotencyKey: string; entity: string; id: string; status: "conflict"; server: ServerRecord }
  | {
      idempotencyKey: string;
      entity: string;
      id: string;
      status: "rejected";
      error: { code: string; message: string };
    };

export async function push(ctx: AuthenticatedContext): Promise<Response> {
  const parsed = parsePushRequest(await readJsonBody(ctx.request, MAX_PUSH_BODY_BYTES));
  const results: PushResult[] = [];
  for (const item of parsed) {
    if (!item.valid) {
      results.push({
        idempotencyKey: item.idempotencyKey,
        entity: item.entity,
        id: item.id,
        status: "rejected",
        error: { code: "invalid_payload", message: item.message },
      });
      continue;
    }
    results.push(await applyMutation(ctx.env.DB, ctx.auth, item.mutation, ctx.now));
  }
  return json({ results, serverTime: toIso(ctx.now) });
}

export async function pull(ctx: AuthenticatedContext): Promise<Response> {
  const cursor = parseIntegerParam(ctx.url.searchParams.get("cursor"), 0, 0, Number.MAX_SAFE_INTEGER, "cursor");
  const limit = parseIntegerParam(ctx.url.searchParams.get("limit"), DEFAULT_PULL_LIMIT, 1, MAX_PULL_LIMIT, "limit");

  const { results } = await ctx.env.DB.prepare(
    `SELECT entity, id, revision, cursor, deleted, payload, updated_at FROM records
      WHERE group_id = ?1 AND cursor > ?2 ORDER BY cursor ASC LIMIT ?3`,
  )
    .bind(ctx.auth.groupId, cursor, limit + 1)
    .all<RecordRow>();

  const hasMore = results.length > limit;
  const page = results.slice(0, limit);
  const nextCursor = page.length > 0 ? page[page.length - 1]!.cursor : cursor;

  return json({
    changes: page.map((row) => ({ entity: row.entity, id: row.id, ...toServerRecord(row) })),
    nextCursor,
    hasMore,
    serverTime: toIso(ctx.now),
  });
}

/**
 * Aplica una mutación con control optimista de concurrencia.
 * D1 no admite transacciones interactivas, así que cada escritura es un `batch` atómico
 * protegido por la revisión esperada; si otra petición gana la carrera se vuelve a evaluar.
 */
async function applyMutation(db: D1Database, auth: AuthContext, mutation: Mutation, now: number): Promise<PushResult> {
  const base = { idempotencyKey: mutation.idempotencyKey, entity: mutation.entity, id: mutation.id };

  for (let attempt = 0; attempt < MAX_APPLY_ATTEMPTS; attempt++) {
    const previous = await db
      .prepare(
        `SELECT entity, record_id, revision, cursor FROM mutation_results
          WHERE group_id = ?1 AND idempotency_key = ?2`,
      )
      .bind(auth.groupId, mutation.idempotencyKey)
      .first<{ entity: string; record_id: string; revision: number; cursor: number }>();
    if (previous) {
      if (previous.record_id !== mutation.id || previous.entity !== mutation.entity) {
        return {
          ...base,
          status: "rejected",
          error: { code: "idempotency_key_reused", message: "La idempotencyKey ya se usó para otro registro." },
        };
      }
      return { ...base, status: "applied", revision: previous.revision, cursor: previous.cursor };
    }

    const current = await db
      .prepare(
        `SELECT entity, id, revision, cursor, deleted, payload, updated_at FROM records
          WHERE group_id = ?1 AND id = ?2`,
      )
      .bind(auth.groupId, mutation.id)
      .first<RecordRow>();

    if (current && current.entity !== mutation.entity) {
      return {
        ...base,
        status: "rejected",
        error: { code: "entity_mismatch", message: "El id ya pertenece a otra entidad." },
      };
    }
    if (current && mutation.baseRevision !== current.revision) {
      return { ...base, status: "conflict", server: toServerRecord(current) };
    }

    const payloadText = JSON.stringify(mutation.payload);
    const deleted = mutation.deleted ? 1 : 0;
    const write = current
      ? db
          .prepare(
            `UPDATE records
                SET revision = revision + 1,
                    cursor = (SELECT value FROM group_cursors WHERE group_id = ?1),
                    deleted = ?3, payload = ?4, updated_at = ?5, updated_by_device_id = ?6, last_mutation_key = ?7
              WHERE group_id = ?1 AND id = ?2 AND revision = ?8`,
          )
          .bind(auth.groupId, mutation.id, deleted, payloadText, now, auth.deviceId, mutation.idempotencyKey, current.revision)
      : db
          .prepare(
            `INSERT INTO records
               (group_id, entity, id, revision, cursor, deleted, payload, updated_at, updated_by_device_id, last_mutation_key)
             VALUES (?1, ?2, ?3, 1, (SELECT value FROM group_cursors WHERE group_id = ?1), ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(group_id, id) DO NOTHING`,
          )
          .bind(auth.groupId, mutation.entity, mutation.id, deleted, payloadText, now, auth.deviceId, mutation.idempotencyKey);

    const [, written] = await db.batch([
      db.prepare("UPDATE group_cursors SET value = value + 1 WHERE group_id = ?1").bind(auth.groupId),
      write,
      db
        .prepare(
          `INSERT OR IGNORE INTO mutation_results (group_id, idempotency_key, entity, record_id, revision, cursor, created_at)
           SELECT group_id, last_mutation_key, entity, id, revision, cursor, ?3 FROM records
            WHERE group_id = ?1 AND id = ?2 AND last_mutation_key = ?4`,
        )
        .bind(auth.groupId, mutation.id, now, mutation.idempotencyKey),
    ]);

    if (written && written.meta.changes === 1) {
      const stored = await db
        .prepare("SELECT revision, cursor FROM mutation_results WHERE group_id = ?1 AND idempotency_key = ?2")
        .bind(auth.groupId, mutation.idempotencyKey)
        .first<{ revision: number; cursor: number }>();
      if (stored) {
        return { ...base, status: "applied", revision: stored.revision, cursor: stored.cursor };
      }
    }
  }
  throw new ApiError(503, "service_unavailable", "Contención al escribir. Reintenta la sincronización.", {
    "retry-after": "1",
  });
}

function toServerRecord(row: RecordRow): ServerRecord {
  return {
    revision: row.revision,
    cursor: row.cursor,
    deleted: row.deleted === 1,
    payload: JSON.parse(row.payload) as unknown,
    updatedAt: toIso(row.updated_at),
  };
}

function parseIntegerParam(raw: string | null, fallback: number, min: number, max: number, name: string): number {
  if (raw === null || raw === "") return fallback;
  if (!/^\d{1,16}$/.test(raw)) {
    throw new ApiError(400, "invalid_request", `${name} debe ser un entero no negativo.`);
  }
  const value = Number(raw);
  if (value < min || value > max) {
    throw new ApiError(400, "invalid_request", `${name} fuera de rango (${min}-${max}).`);
  }
  return value;
}
