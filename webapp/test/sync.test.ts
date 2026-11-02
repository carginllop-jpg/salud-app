import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { SaludStore } from "../src/data/store";
import { CloudSync } from "../src/data/sync";

/** Imita el protocolo del Worker: grupos, revisiones con control optimista y cursor. */
class FakeServer {
  online = true;
  private readonly groups = new Map<string, { cursor: number; records: Map<string, Stored> }>();
  private readonly tokens = new Map<string, string>();

  fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    if (!this.online) throw new TypeError("Failed to fetch");
    const url = new URL(String(input));
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.pathname === "/v1/groups") {
      const token = randomToken();
      this.tokens.set(token, crypto.randomUUID());
      return json({ groupId: "g", deviceId: "d", token }, 201);
    }
    const token = /^Bearer (.+)$/.exec(new Headers(init.headers).get("authorization") ?? "")?.[1];
    const groupId = token ? this.tokens.get(token) : undefined;
    if (!groupId) return json({ error: { code: "unauthorized" } }, 401);
    const group = this.groups.get(groupId) ?? { cursor: 0, records: new Map() };
    this.groups.set(groupId, group);

    if (url.pathname === "/v1/sync/pull") {
      const cursor = Number(url.searchParams.get("cursor") ?? 0);
      const limit = Number(url.searchParams.get("limit") ?? 200);
      const changes = [...group.records.entries()]
        .filter(([, record]) => record.cursor > cursor)
        .sort((a, b) => a[1].cursor - b[1].cursor);
      const page = changes.slice(0, limit);
      return json({
        changes: page.map(([id, record]) => ({ entity: "webRecord", id, ...record })),
        nextCursor: page.at(-1)?.[1].cursor ?? cursor,
        hasMore: changes.length > limit,
      });
    }
    const { mutations } = JSON.parse(String(init.body)) as { mutations: Mutation[] };
    const results = mutations.map((mutation) => {
      const current = group.records.get(mutation.id);
      if (current && current.revision !== mutation.baseRevision) {
        return { status: "conflict", server: current };
      }
      group.cursor += 1;
      const stored = { revision: (current?.revision ?? 0) + 1, cursor: group.cursor, deleted: mutation.deleted, payload: mutation.payload };
      group.records.set(mutation.id, stored);
      return { status: "applied", revision: stored.revision, cursor: stored.cursor };
    });
    return json({ results });
  };
}

interface Stored {
  revision: number;
  cursor: number;
  deleted: boolean;
  payload: unknown;
}

interface Mutation {
  id: string;
  baseRevision: number | null;
  deleted: boolean;
  payload: unknown;
}

function randomToken(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  return Array.from({ length: 43 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

class Clock {
  time = new Date("2026-10-27T08:00:00Z").getTime();
  now = () => new Date(this.time);
  advance(minutes: number) {
    this.time += minutes * 60_000;
  }
}

async function device(server: FakeServer, clock: Clock) {
  const store = await SaludStore.open({ factory: new IDBFactory(), name: "test", clock: clock.now });
  const cloud = await CloudSync.open(store, { api: "https://sync.test", fetcher: server.fetch, now: clock.now });
  return { store, cloud };
}

describe("copia en la nube", () => {
  it("activar sube lo existente y otro dispositivo lo recupera con la clave", async () => {
    const server = new FakeServer();
    const clock = new Clock();
    const a = await device(server, clock);
    await a.store.saveMetric("carlos", "2026-10-27", 85, 18);
    await a.cloud.activate();
    expect(a.cloud.status.kind).toBe("ok");
    expect(a.cloud.pendingCount).toBe(0);

    const b = await device(server, clock);
    await b.store.saveMetric("cristian", "2026-10-27", 80, null);
    await b.cloud.recover(a.cloud.recoveryKey!);
    expect(b.store.metric("carlos", "2026-10-27")?.weightKg).toBe(85);

    await a.cloud.sync();
    expect(a.store.metric("cristian", "2026-10-27")?.weightKg).toBe(80);
  });

  it("los cambios y borrados llegan al otro dispositivo", async () => {
    const server = new FakeServer();
    const clock = new Clock();
    const a = await device(server, clock);
    await a.cloud.activate();
    const b = await device(server, clock);
    await b.cloud.recover(a.cloud.recoveryKey!);

    clock.advance(1);
    await a.store.saveMetric("carlos", "2026-10-27", 85, null);
    await a.cloud.sync();
    await b.cloud.sync();
    expect(b.store.metric("carlos", "2026-10-27")?.weightKg).toBe(85);

    clock.advance(1);
    await b.store.deleteMetric("carlos", b.store.metric("carlos", "2026-10-27")!.id);
    await b.cloud.sync();
    await a.cloud.sync();
    expect(a.store.metric("carlos", "2026-10-27")).toBeUndefined();
  });

  it("si el mismo dato cambia en los dos, gana el más reciente", async () => {
    const server = new FakeServer();
    const clock = new Clock();
    const a = await device(server, clock);
    await a.store.saveMetric("carlos", "2026-10-27", 85, null);
    await a.cloud.activate();
    const b = await device(server, clock);
    await b.cloud.recover(a.cloud.recoveryKey!);

    server.online = false;
    clock.advance(1);
    await a.store.saveMetric("carlos", "2026-10-27", 86, null, a.store.metric("carlos", "2026-10-27")!.id);
    clock.advance(1);
    await b.store.saveMetric("carlos", "2026-10-27", 87, null, b.store.metric("carlos", "2026-10-27")!.id);
    server.online = true;

    await b.cloud.sync();
    await a.cloud.sync();
    await b.cloud.sync();
    expect(a.store.metric("carlos", "2026-10-27")?.weightKg).toBe(87);
    expect(b.store.metric("carlos", "2026-10-27")?.weightKg).toBe(87);
  });

  it("dos iPhones conservan todos los pesajes de la misma semana y del mismo día", async () => {
    const server = new FakeServer();
    const clock = new Clock();
    const a = await device(server, clock);
    await a.cloud.activate();
    const b = await device(server, clock);
    await b.cloud.recover(a.cloud.recoveryKey!);
    await a.store.saveMetric("carlos", "2026-10-26", 74, null);
    await b.store.saveMetric("carlos", "2026-10-28", 74.2, null);
    await a.store.saveMetric("carlos", "2026-10-28", 74.4, 18);
    await b.cloud.sync();
    await a.cloud.sync();
    await b.cloud.sync();
    for (const { store } of [a, b]) {
      expect(store.metrics("carlos")).toHaveLength(3);
      expect(store.weeklyMetrics("carlos")[0]!.weightKg).toBeCloseTo(74.2);
      expect(store.weeklyMetrics("carlos")[0]!.count).toBe(3);
    }
  });

  it("sin conexión guarda lo pendiente y lo sube al volver", async () => {
    const server = new FakeServer();
    const clock = new Clock();
    const a = await device(server, clock);
    await a.cloud.activate();
    server.online = false;
    await a.store.saveMetric("carlos", "2026-10-27", 85, null);
    await a.cloud.sync();
    expect(a.cloud.status.kind).toBe("offline");
    expect(a.cloud.pendingCount).toBe(1);

    server.online = true;
    await a.cloud.sync();
    expect(a.cloud.status.kind).toBe("ok");
    expect(a.cloud.pendingCount).toBe(0);
  });

  it("el estado de la nube sobrevive a cerrar la app", async () => {
    const server = new FakeServer();
    const clock = new Clock();
    const factory = new IDBFactory();
    const store = await SaludStore.open({ factory, name: "test", clock: clock.now });
    const cloud = await CloudSync.open(store, { api: "https://sync.test", fetcher: server.fetch, now: clock.now });
    await cloud.activate();
    const key = cloud.recoveryKey;
    store.close();

    const reopened = await SaludStore.open({ factory, name: "test", clock: clock.now });
    const again = await CloudSync.open(reopened, { api: "https://sync.test", fetcher: server.fetch, now: clock.now });
    expect(again.enabled).toBe(true);
    expect(again.recoveryKey).toBe(key);
  });

  it("con la clave fija de la app, cada dispositivo recupera solo los datos de los demás al conectarse", async () => {
    const server = new FakeServer();
    const clock = new Clock();
    const first = await device(server, clock);
    await first.cloud.activate();
    const groupKey = first.cloud.recoveryKey!;

    // Un iPhone que ya tenía su propia copia pasa a la de la app sin perder nada.
    const a = await device(server, clock);
    await a.store.saveMetric("carlos", "2026-10-27", 85, 18);
    await a.cloud.activate();
    const fixedA = await CloudSync.open(a.store, { api: "https://sync.test", groupKey, fetcher: server.fetch, now: clock.now });
    await fixedA.connect();
    expect(fixedA.recoveryKey).toBe(groupKey);

    // Un iPhone nuevo, sin hacer nada más que abrir la app, recupera los datos.
    const b = await device(server, clock);
    const fixedB = await CloudSync.open(b.store, { api: "https://sync.test", groupKey, fetcher: server.fetch, now: clock.now });
    await fixedB.connect();
    expect(b.store.metric("carlos", "2026-10-27")?.weightKg).toBe(85);
  });

  it("una petición colgada no deja la app «pensando»: pasa a sin conexión y se reintenta sola", async () => {
    const server = new FakeServer();
    const clock = new Clock();
    const a = await device(server, clock);
    await a.cloud.activate();
    await a.store.saveMetric("carlos", "2026-10-28", 76, null);

    // La wifi se cuelga: las peticiones no responden nunca (salvo que se cancelen).
    let hang = true;
    const fetcher = (input: RequestInfo | URL, init: RequestInit = {}) =>
      hang
        ? new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("abort", "AbortError"))))
        : server.fetch(input, init);
    const timing = { requestTimeoutMs: 50, retryMinMs: 100 };
    const cloud = await CloudSync.open(a.store, { api: "https://sync.test", fetcher, now: clock.now, timing });
    await cloud.sync();
    expect(cloud.status.kind).toBe("offline");

    // Vuelve la conexión: el reintento automático sube lo pendiente sin hacer nada.
    hang = false;
    await vi.waitFor(() => expect(cloud.status.kind).toBe("ok"), { timeout: 2_000 });
    expect(cloud.pendingCount).toBe(0);
  });

  it("una clave incorrecta no conecta", async () => {
    const server = new FakeServer();
    const a = await device(server, new Clock());
    await expect(a.cloud.recover("corta")).rejects.toThrow("formato");
    await expect(a.cloud.recover("A".repeat(43))).rejects.toThrow("Clave no válida");
    expect(a.cloud.enabled).toBe(false);
  });
});
