import { DATA_STORES, type DataStoreName, type Write } from "./db";
import type { SaludStore } from "./store";

// Copia en la nube. Cada registro local (sesión, ejercicio, serie, medición) se guarda en el
// servicio como un `webRecord`. Los cambios hechos aquí esperan en `pending` hasta que el servicio
// los confirma; los de otros dispositivos llegan con `pull` desde el último cursor. Si el mismo
// registro cambió en dos sitios, gana el `updatedAt` más reciente.
//
// La clave de recuperación es el token del dispositivo: quien la tenga puede leer y escribir la
// copia, así que nunca se registra en logs ni sale de Ajustes.

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const PUSH_BATCH = 100;
const PULL_LIMIT = 500;
const SYNC_DELAY_MS = 2_000;
/** Los cambios pendientes se guardan agrupados, no en cada pulsación. */
const SAVE_DELAY_MS = 500;
/** Una petición que no responde en este tiempo se da por perdida (wifi colgada): nunca se queda «pensando». */
const REQUEST_TIMEOUT_MS = 20_000;
/** Si falla, se reintenta sola cada vez más espaciado: 15 s, 30 s, 1 min… hasta 5 min. */
const RETRY_MIN_MS = 15_000;
const RETRY_MAX_MS = 5 * 60_000;

interface Pending {
  store: DataStoreName;
  key: string;
  /** Momento del cambio local; para un borrado es la hora en que se borró. */
  at: string;
  seq: number;
}

interface SyncState {
  id: "state";
  token: string | null;
  cursor: number;
  /** Revisión del servicio por registro (`store:key`). */
  revisions: Record<string, number>;
  pending: Record<string, Pending>;
  lastSyncAt: string | null;
}

interface WebPayload {
  store: DataStoreName;
  key: string;
  data: unknown;
  updatedAt: string;
}

interface ServerRecord {
  revision: number;
  deleted: boolean;
  payload: WebPayload;
}

type PushResult =
  | { status: "applied"; revision: number }
  | { status: "conflict"; server: ServerRecord }
  | { status: "rejected"; error: { code: string } };

export type SyncStatus =
  | { kind: "off" }
  | { kind: "syncing" }
  | { kind: "ok" }
  | { kind: "offline" }
  | { kind: "error"; message: string };

export class SyncError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = "SyncError";
  }
}

function emptyState(token: string | null): SyncState {
  return { id: "state", token, cursor: 0, revisions: {}, pending: {}, lastSyncAt: null };
}

function isState(value: unknown): value is SyncState {
  const state = value as Partial<SyncState> | undefined;
  return (
    typeof state === "object" &&
    state !== null &&
    typeof state.cursor === "number" &&
    typeof state.revisions === "object" &&
    typeof state.pending === "object"
  );
}

const ref = (store: DataStoreName, key: string) => `${store}:${key}`;

/** Id estable (con forma de UUID) para un registro local: el servicio solo admite UUID. */
async function remoteId(reference: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`salud-web:${reference}`)));
  digest[6] = (digest[6]! & 0x0f) | 0x80;
  digest[8] = (digest[8]! & 0x3f) | 0x80;
  const hex = [...digest.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function isDataStore(store: string): store is DataStoreName {
  return (DATA_STORES as readonly string[]).includes(store);
}

export class CloudSync {
  status: SyncStatus = { kind: "off" };
  private readonly listeners = new Set<() => void>();
  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private seq = 0;

  private constructor(
    private readonly store: SaludStore,
    private state: SyncState,
    private readonly api: string,
    private readonly fetcher: typeof fetch,
    private readonly now: () => Date,
    private readonly groupKey: string,
    private readonly timing: { requestTimeoutMs: number; retryMinMs: number },
  ) {
    store.onLocalWrite((writes) => this.track(writes));
    if (state.token) this.status = { kind: "ok" };
  }

  static async open(
    store: SaludStore,
    options: {
      api: string;
      groupKey?: string;
      fetcher?: typeof fetch;
      now?: () => Date;
      /** Solo para pruebas: esperas más cortas. */
      timing?: { requestTimeoutMs: number; retryMinMs: number };
    },
  ): Promise<CloudSync> {
    const saved = await store.loadSyncState();
    const state = isState(saved) ? saved : emptyState(null);
    return new CloudSync(
      store,
      state,
      options.api.replace(/\/+$/, ""),
      options.fetcher ?? fetch.bind(globalThis),
      options.now ?? (() => new Date()),
      options.groupKey ?? "",
      options.timing ?? { requestTimeoutMs: REQUEST_TIMEOUT_MS, retryMinMs: RETRY_MIN_MS },
    );
  }

  get available(): boolean {
    return this.api !== "";
  }

  get enabled(): boolean {
    return this.state.token !== null;
  }

  get recoveryKey(): string | null {
    return this.state.token;
  }

  get lastSyncAt(): string | null {
    return this.state.lastSyncAt;
  }

  get pendingCount(): number {
    return Object.keys(this.state.pending).length;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setStatus(status: SyncStatus): void {
    this.status = status;
    for (const listener of this.listeners) listener();
  }

  private activating: Promise<void> | null = null;

  /**
   * La copia en la nube se activa sola. Con una clave fija de la app (`groupKey`), todos los dispositivos usan la
   * misma copia: al conectarse, lo de este dispositivo se sube y lo de la nube se recupera, fusionado. Sin clave
   * fija, cada dispositivo crea la suya. Se hace una sola vez aunque se llame varias veces seguidas, y sin
   * conexión no falla: se reintenta al volver.
   */
  connect(): Promise<void> {
    if (this.groupKey && this.state.token !== this.groupKey) return this.once(() => this.recover(this.groupKey));
    if (this.enabled) return this.sync();
    return this.once(() => this.activate());
  }

  private once(action: () => Promise<void>): Promise<void> {
    this.activating ??= action()
      .catch(() => undefined)
      .finally(() => {
        this.activating = null;
      });
    return this.activating;
  }

  /** Crea la copia en la nube con todo lo que hay en este dispositivo. */
  async activate(): Promise<void> {
    const body = await this.request<{ token: string }>("POST", "/v1/groups", { deviceName: "Salud web" });
    await this.startWith(body.token);
  }

  /** Conecta este dispositivo a una copia existente; los datos de ambos lados se fusionan. */
  async recover(rawKey: string): Promise<void> {
    const key = rawKey.trim();
    if (!TOKEN_PATTERN.test(key)) throw new SyncError("La clave no tiene el formato correcto (43 caracteres).");
    await this.request("GET", "/v1/sync/pull?cursor=0&limit=1", undefined, key);
    await this.startWith(key);
  }

  /** Deja de sincronizar este dispositivo. Los datos siguen aquí y en la nube. */
  async disconnect(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.state = emptyState(null);
    await this.store.saveSyncState(this.state);
    this.setStatus({ kind: "off" });
  }

  private async startWith(token: string): Promise<void> {
    this.state = emptyState(token);
    const at = this.now().toISOString();
    for (const store of DATA_STORES) {
      for (const key of this.store.recordIds(store)) this.markPending(store, key, at);
    }
    await this.store.saveSyncState(this.state);
    await this.sync();
    if (this.status.kind === "error" || this.status.kind === "offline") {
      throw new SyncError(this.status.kind === "offline" ? "Sin conexión. Se subirá en cuanto haya internet." : this.status.message);
    }
  }

  private markPending(store: DataStoreName, key: string, at: string): void {
    this.seq += 1;
    this.state.pending[ref(store, key)] = { store, key, at, seq: this.seq };
  }

  private track(writes: readonly Write[]): void {
    if (!this.enabled) return;
    const now = this.now().toISOString();
    for (const write of writes) {
      if (!isDataStore(write.store)) continue;
      if ("put" in write) {
        const updatedAt = (write.put as { updatedAt?: string }).updatedAt ?? now;
        this.markPending(write.store, write.put.id, updatedAt);
      } else {
        this.markPending(write.store, write.delete, now);
      }
    }
    this.saveSoon();
    this.schedule();
  }

  private saveSoon(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.saveNow(), SAVE_DELAY_MS);
  }

  /** Guarda ya los cambios pendientes de subir (p. ej. al salir de la app). */
  saveNow(): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    return this.store.saveSyncState(this.state);
  }

  /** Sincroniza poco después del último cambio, para agrupar varias series en un envío. */
  schedule(delay = SYNC_DELAY_MS): void {
    if (!this.enabled || !this.available) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.sync();
    }, delay);
  }

  /** Descarga lo nuevo y sube lo pendiente. Las llamadas simultáneas se encadenan. */
  sync(): Promise<void> {
    if (!this.enabled || !this.available) return Promise.resolve();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        await this.runOnce();
      } while (this.again && this.enabled);
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async runOnce(): Promise<void> {
    this.setStatus({ kind: "syncing" });
    try {
      await this.pull();
      await this.push();
      this.state.lastSyncAt = this.now().toISOString();
      this.failures = 0;
      this.setStatus({ kind: "ok" });
    } catch (error) {
      this.failures += 1;
      this.schedule(Math.min(RETRY_MAX_MS, this.timing.retryMinMs * 2 ** (this.failures - 1)));
      if (error instanceof SyncError && error.status === 401) {
        this.setStatus({ kind: "error", message: "La clave ya no es válida. Desconecta y recupera con otra clave." });
      } else if (error instanceof SyncError && error.status === 0) {
        this.setStatus({ kind: "offline" });
      } else {
        this.setStatus({ kind: "error", message: error instanceof Error ? error.message : String(error) });
      }
    }
    await this.store.saveSyncState(this.state);
  }

  private async pull(): Promise<void> {
    for (;;) {
      const page = await this.request<{
        changes: { entity: string; revision: number; deleted: boolean; payload: WebPayload }[];
        nextCursor: number;
        hasMore: boolean;
      }>("GET", `/v1/sync/pull?cursor=${this.state.cursor}&limit=${PULL_LIMIT}`);
      const apply: { store: DataStoreName; id: string; record: unknown }[] = [];
      for (const change of page.changes) {
        if (change.entity !== "webRecord" || !isDataStore(change.payload.store)) continue;
        const reference = ref(change.payload.store, change.payload.key);
        const pending = this.state.pending[reference];
        // Un cambio local pendiente más reciente gana: se subirá sobre esta revisión.
        if (pending && pending.at >= change.payload.updatedAt) {
          this.state.revisions[reference] = change.revision;
          continue;
        }
        if (pending) delete this.state.pending[reference];
        this.state.revisions[reference] = change.revision;
        apply.push({ store: change.payload.store, id: change.payload.key, record: change.deleted ? null : change.payload.data });
      }
      await this.applyRemote(apply);
      this.state.cursor = page.nextCursor;
      if (!page.hasMore) return;
    }
  }

  private async applyRemote(changes: { store: DataStoreName; id: string; record: unknown }[]): Promise<void> {
    if (changes.length === 0) return;
    try {
      await this.store.applyRemote(changes);
    } catch {
      // Un registro inválido no debe bloquear el resto: se aplican uno a uno y se omiten los malos.
      for (const change of changes) {
        try {
          await this.store.applyRemote([change]);
        } catch {
          console.warn(JSON.stringify({ event: "sync_skip_invalid", store: change.store }));
        }
      }
    }
  }

  private async push(): Promise<void> {
    // Unas pocas rondas bastan: tras un conflicto se reenvía con la revisión del servicio.
    for (let round = 0; round < 3; round++) {
      const entries = Object.entries(this.state.pending);
      if (entries.length === 0) return;
      for (let start = 0; start < entries.length; start += PUSH_BATCH) {
        await this.pushBatch(entries.slice(start, start + PUSH_BATCH));
      }
    }
  }

  private async pushBatch(entries: [string, Pending][]): Promise<void> {
    const mutations = await Promise.all(
      entries.map(async ([reference, pending]) => {
        const record = this.store.record(pending.store, pending.key);
        const payload: WebPayload = { store: pending.store, key: pending.key, data: record ?? null, updatedAt: record?.updatedAt ?? pending.at };
        return {
          idempotencyKey: crypto.randomUUID(),
          entity: "webRecord",
          id: await remoteId(reference),
          baseRevision: this.state.revisions[reference] ?? null,
          deleted: record === undefined,
          payload,
        };
      }),
    );
    const body = await this.request<{ results: PushResult[] }>("POST", "/v1/sync/push", { mutations });
    const apply: { store: DataStoreName; id: string; record: unknown }[] = [];
    body.results.forEach((result, index) => {
      const [reference, sent] = entries[index]!;
      const current = this.state.pending[reference];
      const unchanged = current?.seq === sent.seq;
      if (result.status === "applied") {
        this.state.revisions[reference] = result.revision;
        if (unchanged) delete this.state.pending[reference];
      } else if (result.status === "conflict") {
        this.state.revisions[reference] = result.server.revision;
        if (unchanged && result.server.payload.updatedAt > sent.at) {
          delete this.state.pending[reference];
          apply.push({ store: sent.store, id: sent.key, record: result.server.deleted ? null : result.server.payload.data });
        }
      } else {
        console.warn(JSON.stringify({ event: "sync_rejected", store: sent.store, code: result.error.code }));
        if (unchanged) delete this.state.pending[reference];
      }
    });
    await this.applyRemote(apply);
  }

  private async request<T>(method: string, path: string, body?: unknown, token = this.state.token): Promise<T> {
    let response: Response;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timing.requestTimeoutMs);
    try {
      response = await this.fetcher(`${this.api}${path}`, {
        method,
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch {
      throw new SyncError("Sin conexión.", 0);
    } finally {
      clearTimeout(timeout);
    }
    if (response.status === 401) throw new SyncError("Clave no válida.", 401);
    if (!response.ok) throw new SyncError(`El servicio respondió ${response.status}. Se reintentará.`, response.status);
    return (await response.json()) as T;
  }
}
