import { env } from "cloudflare:workers";
import worker from "../src/index";

export interface CallOptions {
  body?: unknown;
  rawBody?: string;
  token?: string;
  ip?: string;
  contentType?: string;
  origin?: string;
}

let ipCounter = 0;

/** IP distinta por llamada salvo que el test fije una, para que el rate limiting no interfiera. */
export function freshIp(): string {
  ipCounter += 1;
  return `test-client-${ipCounter}`;
}

export async function call(method: string, path: string, options: CallOptions = {}): Promise<Response> {
  const headers = new Headers();
  headers.set("cf-connecting-ip", options.ip ?? freshIp());
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.origin) headers.set("origin", options.origin);
  let body: string | undefined;
  if (options.rawBody !== undefined) {
    body = options.rawBody;
  } else if (options.body !== undefined) {
    body = JSON.stringify(options.body);
  }
  if (body !== undefined) headers.set("content-type", options.contentType ?? "application/json");
  const request = new Request<unknown, IncomingRequestCfProperties>(`https://sync.test${path}`, {
    method,
    headers,
    body,
  });
  return worker.fetch(request, env);
}

export async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

export interface Credentials {
  groupId: string;
  deviceId: string;
  token: string;
}

export async function createGroup(deviceName = "iPhone de prueba"): Promise<Credentials> {
  const response = await call("POST", "/v1/groups", { body: { deviceName } });
  if (response.status !== 201) throw new Error(`createGroup devolvió ${response.status}`);
  return readJson<Credentials>(response);
}

export async function pairNewDevice(owner: Credentials, deviceName = "Segundo iPhone"): Promise<Credentials> {
  const codeResponse = await call("POST", "/v1/pairing-codes", { token: owner.token });
  const { code } = await readJson<{ code: string }>(codeResponse);
  const redeem = await call("POST", "/v1/pairing-codes/redeem", { body: { code, deviceName } });
  if (redeem.status !== 201) throw new Error(`redeem devolvió ${redeem.status}`);
  return readJson<Credentials>(redeem);
}

export const PROFILE_ID = "6b1d6f0e-6f3a-5a52-9c8e-2f7d1b9a4c11";
export const TEMPLATE_ID = "0f4b7c2a-1d3e-5f60-8a9b-c0d1e2f3a4b5";

export function bodyMetricPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    profileId: PROFILE_ID,
    day: "2026-10-27",
    measuredAt: "2026-10-27T07:30:00Z",
    weightKg: "82.4",
    bodyFatPercent: "14.5",
    createdAt: "2026-10-27T07:30:00Z",
    updatedAt: "2026-10-27T07:30:00Z",
    ...overrides,
  };
}

export function setLogPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    exerciseLogId: "a1a1a1a1-b2b2-4c3c-8d4d-e5e5e5e5e5e5",
    sessionId: "c3c3c3c3-d4d4-4e5e-8f6f-a7a7a7a7a7a7",
    profileId: PROFILE_ID,
    exerciseTemplateId: TEMPLATE_ID,
    setNumber: 1,
    weightKg: "80.5",
    reps: 9,
    rir: 2,
    completed: true,
    createdAt: "2026-10-27T18:00:00Z",
    updatedAt: "2026-10-27T18:00:00Z",
    ...overrides,
  };
}

export interface MutationInput {
  idempotencyKey?: string;
  entity?: string;
  id: string;
  baseRevision?: number | null;
  deleted?: boolean;
  payload: Record<string, unknown>;
}

export function mutation(input: MutationInput): Record<string, unknown> {
  return {
    idempotencyKey: input.idempotencyKey ?? crypto.randomUUID(),
    entity: input.entity ?? "bodyMetric",
    id: input.id,
    baseRevision: input.baseRevision ?? null,
    deleted: input.deleted ?? false,
    payload: input.payload,
  };
}

export interface PushResultBody {
  results: Array<{
    idempotencyKey: string;
    entity: string;
    id: string;
    status: "applied" | "conflict" | "rejected";
    revision?: number;
    cursor?: number;
    server?: { revision: number; cursor: number; deleted: boolean; payload: Record<string, unknown> };
    error?: { code: string; message: string };
  }>;
}

export interface PullBody {
  changes: Array<{
    entity: string;
    id: string;
    revision: number;
    cursor: number;
    deleted: boolean;
    payload: Record<string, unknown>;
    updatedAt: string;
  }>;
  nextCursor: number;
  hasMore: boolean;
}

export async function pushMutations(token: string, mutations: Record<string, unknown>[]): Promise<PushResultBody> {
  const response = await call("POST", "/v1/sync/push", { token, body: { mutations } });
  if (response.status !== 200) throw new Error(`push devolvió ${response.status}: ${await response.text()}`);
  return readJson<PushResultBody>(response);
}

export async function pullChanges(token: string, cursor = 0, limit?: number): Promise<PullBody> {
  const query = limit === undefined ? `cursor=${cursor}` : `cursor=${cursor}&limit=${limit}`;
  const response = await call("GET", `/v1/sync/pull?${query}`, { token });
  if (response.status !== 200) throw new Error(`pull devolvió ${response.status}`);
  return readJson<PullBody>(response);
}
