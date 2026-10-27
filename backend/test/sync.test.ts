import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import worker from "../src/index";
import { MAX_MUTATIONS_PER_PUSH } from "../src/validation";
import {
  bodyMetricPayload,
  call,
  createGroup,
  mutation,
  pairNewDevice,
  pullChanges,
  pushMutations,
  readJson,
  setLogPayload,
} from "./helpers";

describe("push y pull", () => {
  it("aplica una mutación nueva y la entrega por pull a otro dispositivo", async () => {
    const owner = await createGroup();
    const other = await pairNewDevice(owner);
    const id = crypto.randomUUID();

    const pushed = await pushMutations(owner.token, [mutation({ id, payload: bodyMetricPayload() })]);
    expect(pushed.results).toHaveLength(1);
    expect(pushed.results[0]).toMatchObject({ id, status: "applied", revision: 1 });

    const pulled = await pullChanges(other.token);
    expect(pulled.changes).toHaveLength(1);
    expect(pulled.changes[0]).toMatchObject({ entity: "bodyMetric", id, revision: 1, deleted: false });
    expect(pulled.changes[0]?.payload.weightKg).toBe("82.4");
    expect(pulled.hasMore).toBe(false);
  });

  it("repetir la misma idempotencyKey no crea revisiones ni cambios nuevos", async () => {
    const owner = await createGroup();
    const id = crypto.randomUUID();
    const key = crypto.randomUUID();
    const first = await pushMutations(owner.token, [mutation({ idempotencyKey: key, id, payload: bodyMetricPayload() })]);
    const retry = await pushMutations(owner.token, [
      mutation({ idempotencyKey: key, id, payload: bodyMetricPayload({ weightKg: "90" }) }),
    ]);

    expect(retry.results[0]).toEqual(first.results[0]);
    const pulled = await pullChanges(owner.token);
    expect(pulled.changes).toHaveLength(1);
    expect(pulled.changes[0]?.revision).toBe(1);
    expect(pulled.changes[0]?.payload.weightKg).toBe("82.4");
  });

  it("reutilizar una idempotencyKey para otro registro se rechaza", async () => {
    const owner = await createGroup();
    const key = crypto.randomUUID();
    await pushMutations(owner.token, [mutation({ idempotencyKey: key, id: crypto.randomUUID(), payload: bodyMetricPayload() })]);
    const reused = await pushMutations(owner.token, [
      mutation({ idempotencyKey: key, id: crypto.randomUUID(), payload: bodyMetricPayload() }),
    ]);
    expect(reused.results[0]).toMatchObject({ status: "rejected", error: { code: "idempotency_key_reused" } });
  });

  it("el cursor es monotónico y la paginación no pierde cambios", async () => {
    const owner = await createGroup();
    const ids = Array.from({ length: 5 }, () => crypto.randomUUID());
    const pushed = await pushMutations(
      owner.token,
      ids.map((id) => mutation({ id, payload: bodyMetricPayload() })),
    );
    const cursors = pushed.results.map((result) => result.cursor ?? 0);
    expect([...cursors].sort((a, b) => a - b)).toEqual(cursors);
    expect(new Set(cursors).size).toBe(cursors.length);

    const firstPage = await pullChanges(owner.token, 0, 2);
    expect(firstPage.changes.map((change) => change.id)).toEqual(ids.slice(0, 2));
    expect(firstPage.hasMore).toBe(true);
    const secondPage = await pullChanges(owner.token, firstPage.nextCursor, 2);
    expect(secondPage.changes.map((change) => change.id)).toEqual(ids.slice(2, 4));
    const lastPage = await pullChanges(owner.token, secondPage.nextCursor, 2);
    expect(lastPage.changes.map((change) => change.id)).toEqual(ids.slice(4));
    expect(lastPage.hasMore).toBe(false);

    const empty = await pullChanges(owner.token, lastPage.nextCursor);
    expect(empty.changes).toHaveLength(0);
    expect(empty.nextCursor).toBe(lastPage.nextCursor);

    const update = await pushMutations(owner.token, [
      mutation({ id: ids[0]!, baseRevision: 1, payload: bodyMetricPayload({ weightKg: "81" }) }),
    ]);
    expect(update.results[0]?.cursor).toBeGreaterThan(lastPage.nextCursor);
    const incremental = await pullChanges(owner.token, lastPage.nextCursor);
    expect(incremental.changes.map((change) => change.id)).toEqual([ids[0]]);
    expect(incremental.changes[0]?.revision).toBe(2);
  });

  it("una edición concurrente sobre la misma revisión devuelve conflicto con el estado del servidor", async () => {
    const owner = await createGroup();
    const other = await pairNewDevice(owner);
    const id = crypto.randomUUID();
    await pushMutations(owner.token, [mutation({ entity: "setLog", id, payload: setLogPayload() })]);

    const fromOwner = await pushMutations(owner.token, [
      mutation({ entity: "setLog", id, baseRevision: 1, payload: setLogPayload({ reps: 10 }) }),
    ]);
    expect(fromOwner.results[0]).toMatchObject({ status: "applied", revision: 2 });

    const fromOther = await pushMutations(other.token, [
      mutation({ entity: "setLog", id, baseRevision: 1, payload: setLogPayload({ reps: 7 }) }),
    ]);
    expect(fromOther.results[0]?.status).toBe("conflict");
    expect(fromOther.results[0]?.server).toMatchObject({ revision: 2, deleted: false, payload: { reps: 10 } });

    const pulled = await pullChanges(other.token);
    expect(pulled.changes[0]?.payload.reps).toBe(10);
  });

  it("crear un id que ya existe sin baseRevision es un conflicto, no una sobrescritura", async () => {
    const owner = await createGroup();
    const other = await pairNewDevice(owner);
    const id = crypto.randomUUID();
    await pushMutations(owner.token, [mutation({ id, payload: bodyMetricPayload() })]);
    const duplicate = await pushMutations(other.token, [
      mutation({ id, payload: bodyMetricPayload({ weightKg: "70" }) }),
    ]);
    expect(duplicate.results[0]?.status).toBe("conflict");
    expect(duplicate.results[0]?.server?.payload.weightKg).toBe("82.4");
  });

  it("los borrados viajan como tombstones y pueden revertirse con la revisión correcta", async () => {
    const owner = await createGroup();
    const other = await pairNewDevice(owner);
    const id = crypto.randomUUID();
    await pushMutations(owner.token, [mutation({ id, payload: bodyMetricPayload() })]);
    const afterCreate = await pullChanges(other.token);

    const deletion = await pushMutations(owner.token, [
      mutation({ id, baseRevision: 1, deleted: true, payload: bodyMetricPayload() }),
    ]);
    expect(deletion.results[0]).toMatchObject({ status: "applied", revision: 2 });

    const tombstone = await pullChanges(other.token, afterCreate.nextCursor);
    expect(tombstone.changes).toHaveLength(1);
    expect(tombstone.changes[0]).toMatchObject({ id, deleted: true, revision: 2 });

    const restored = await pushMutations(other.token, [
      mutation({ id, baseRevision: 2, deleted: false, payload: bodyMetricPayload({ weightKg: "83" }) }),
    ]);
    expect(restored.results[0]).toMatchObject({ status: "applied", revision: 3 });
  });

  it("valida payloads por mutación sin bloquear el resto del lote", async () => {
    const owner = await createGroup();
    const valid = crypto.randomUUID();
    const result = await pushMutations(owner.token, [
      mutation({ entity: "setLog", id: crypto.randomUUID(), payload: setLogPayload({ weightKg: "1000.5" }) }),
      mutation({ entity: "setLog", id: crypto.randomUUID(), payload: setLogPayload({ reps: 101 }) }),
      mutation({ entity: "setLog", id: crypto.randomUUID(), payload: setLogPayload({ weightKg: "80,5" }) }),
      mutation({ id: crypto.randomUUID(), payload: bodyMetricPayload({ weightKg: "19.9" }) }),
      mutation({ id: crypto.randomUUID(), payload: bodyMetricPayload({ bodyFatPercent: "75.1" }) }),
      mutation({ id: crypto.randomUUID(), payload: bodyMetricPayload({ weightKg: null, bodyFatPercent: "15" }) }),
      mutation({ id: crypto.randomUUID(), payload: bodyMetricPayload({ admin: true }) }),
      mutation({ id: crypto.randomUUID(), payload: bodyMetricPayload({ day: "2026-02-30" }) }),
      mutation({ entity: "userProfile", id: crypto.randomUUID(), payload: {} }),
      mutation({ id: valid, payload: bodyMetricPayload() }),
    ]);
    const statuses = result.results.map((entry) => entry.status);
    expect(statuses.slice(0, 9)).toEqual(Array(9).fill("rejected"));
    expect(result.results[0]?.error?.code).toBe("invalid_payload");
    expect(result.results[9]).toMatchObject({ id: valid, status: "applied" });
  });

  it("acepta decimales y límites exactos de los rangos", async () => {
    const owner = await createGroup();
    const result = await pushMutations(owner.token, [
      mutation({ entity: "setLog", id: crypto.randomUUID(), payload: setLogPayload({ weightKg: "1000", reps: 100 }) }),
      mutation({ entity: "setLog", id: crypto.randomUUID(), payload: setLogPayload({ weightKg: "0", reps: 0, rir: null }) }),
      mutation({ id: crypto.randomUUID(), payload: bodyMetricPayload({ weightKg: "20", bodyFatPercent: "1" }) }),
      mutation({ id: crypto.randomUUID(), payload: bodyMetricPayload({ weightKg: "400", bodyFatPercent: null }) }),
      mutation({
        entity: "preferences",
        id: crypto.randomUUID(),
        payload: { sealEquivalentKg: "100", updatedAt: "2026-10-27T10:00:00.123Z" },
      }),
    ]);
    expect(result.results.every((entry) => entry.status === "applied")).toBe(true);
  });

  it("rechaza sobres mal formados, lotes vacíos o demasiado grandes", async () => {
    const owner = await createGroup();
    const push = (body: unknown) => call("POST", "/v1/sync/push", { token: owner.token, body });

    expect((await push({})).status).toBe(400);
    expect((await push({ mutations: [] })).status).toBe(400);
    expect((await push({ mutations: [{ id: "x" }] })).status).toBe(400);
    expect((await push({ mutations: [], extra: 1 })).status).toBe(400);

    const duplicatedKey = crypto.randomUUID();
    const duplicated = await push({
      mutations: [
        mutation({ idempotencyKey: duplicatedKey, id: crypto.randomUUID(), payload: bodyMetricPayload() }),
        mutation({ idempotencyKey: duplicatedKey, id: crypto.randomUUID(), payload: bodyMetricPayload() }),
      ],
    });
    expect(duplicated.status).toBe(400);

    const tooMany = Array.from({ length: MAX_MUTATIONS_PER_PUSH + 1 }, () =>
      mutation({ id: crypto.randomUUID(), payload: bodyMetricPayload() }),
    );
    expect((await push({ mutations: tooMany })).status).toBe(400);

    const huge = await call("POST", "/v1/sync/push", {
      token: owner.token,
      rawBody: JSON.stringify({ mutations: [], padding: "x".repeat(600 * 1024) }),
    });
    expect(huge.status).toBe(413);
    expect((await readJson<{ error: { code: string } }>(huge)).error.code).toBe("payload_too_large");

    const bigPayload = await pushMutations(owner.token, [
      mutation({ id: crypto.randomUUID(), payload: bodyMetricPayload({ note: "x".repeat(5000) }) }),
    ]);
    expect(bigPayload.results[0]?.status).toBe("rejected");

    expect((await call("GET", "/v1/sync/pull?cursor=-1", { token: owner.token })).status).toBe(400);
    expect((await call("GET", "/v1/sync/pull?limit=501", { token: owner.token })).status).toBe(400);
  });

  it("aísla completamente los registros entre grupos", async () => {
    const groupA = await createGroup("A");
    const groupB = await createGroup("B");
    const sharedId = crypto.randomUUID();

    await pushMutations(groupA.token, [mutation({ id: sharedId, payload: bodyMetricPayload({ weightKg: "80" }) })]);
    const pushB = await pushMutations(groupB.token, [
      mutation({ id: sharedId, payload: bodyMetricPayload({ weightKg: "95" }) }),
    ]);
    expect(pushB.results[0]).toMatchObject({ status: "applied", revision: 1 });

    const pullA = await pullChanges(groupA.token);
    const pullB = await pullChanges(groupB.token);
    expect(pullA.changes).toHaveLength(1);
    expect(pullB.changes).toHaveLength(1);
    expect(pullA.changes[0]?.payload.weightKg).toBe("80");
    expect(pullB.changes[0]?.payload.weightKg).toBe("95");

    const key = crypto.randomUUID();
    await pushMutations(groupA.token, [mutation({ idempotencyKey: key, id: crypto.randomUUID(), payload: bodyMetricPayload() })]);
    const sameKeyOtherGroup = await pushMutations(groupB.token, [
      mutation({ idempotencyKey: key, id: crypto.randomUUID(), payload: bodyMetricPayload() }),
    ]);
    expect(sameKeyOtherGroup.results[0]?.status).toBe("applied");
  });
});

describe("mantenimiento programado", () => {
  it("elimina códigos caducados y resultados de idempotencia antiguos", async () => {
    const owner = await createGroup();
    await call("POST", "/v1/pairing-codes", { token: owner.token });
    await pushMutations(owner.token, [mutation({ id: crypto.randomUUID(), payload: bodyMetricPayload() })]);
    const old = Date.now() - 40 * 24 * 60 * 60_000;
    await env.DB.batch([
      env.DB.prepare("UPDATE pairing_codes SET expires_at = ?1").bind(old),
      env.DB.prepare("UPDATE mutation_results SET created_at = ?1").bind(old),
    ]);

    const waits: Promise<unknown>[] = [];
    await worker.scheduled(createScheduledController(), env, {
      waitUntil: (promise: Promise<unknown>) => waits.push(promise),
      passThroughOnException: () => undefined,
      props: {},
    } as unknown as ExecutionContext);
    await Promise.all(waits);

    const codes = await env.DB.prepare("SELECT COUNT(*) AS count FROM pairing_codes").first<{ count: number }>();
    const results = await env.DB.prepare("SELECT COUNT(*) AS count FROM mutation_results").first<{ count: number }>();
    const records = await env.DB.prepare("SELECT COUNT(*) AS count FROM records").first<{ count: number }>();
    expect(codes?.count).toBe(0);
    expect(results?.count).toBe(0);
    expect(records?.count).toBe(1);
  });
});
