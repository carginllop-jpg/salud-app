import { ApiError, isPlainObject } from "./http";

export const UUID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL_PATTERN = /^\d{1,4}(\.\d{1,3})?$/;

export const MAX_MUTATIONS_PER_PUSH = 100;
export const MAX_PAYLOAD_BYTES = 4 * 1024;
export const MAX_PUSH_BODY_BYTES = 512 * 1024;
export const DEVICE_NAME_MAX_LENGTH = 60;

export const ENTITY_NAMES = ["workoutSession", "exerciseLog", "setLog", "bodyMetric", "preferences", "webRecord"] as const;
export type EntityName = (typeof ENTITY_NAMES)[number];

type FieldRule = (value: unknown) => boolean;

const uuid: FieldRule = (value) => typeof value === "string" && UUID_PATTERN.test(value);
const timestamp: FieldRule = (value) =>
  typeof value === "string" && TIMESTAMP_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
const day: FieldRule = (value) => {
  if (typeof value !== "string" || !DAY_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
};
const bool: FieldRule = (value) => typeof value === "boolean";
const nullable =
  (rule: FieldRule): FieldRule =>
  (value) =>
    value === null || rule(value);
const decimal =
  (min: number, max: number): FieldRule =>
  (value) => {
    if (typeof value !== "string" || !DECIMAL_PATTERN.test(value)) return false;
    const number = Number(value);
    return number >= min && number <= max;
  };
const integer =
  (min: number, max: number): FieldRule =>
  (value) =>
    typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const text =
  (max: number): FieldRule =>
  (value) =>
    typeof value === "string" && value.length > 0 && value.length <= max;
const plainObject: FieldRule = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const oneOf =
  (...allowed: string[]): FieldRule =>
  (value) =>
    typeof value === "string" && allowed.includes(value);

type Schema = Record<string, FieldRule>;

const ENTITY_SCHEMAS: Record<EntityName, Schema> = {
  workoutSession: {
    profileId: uuid,
    workoutTemplateId: uuid,
    date: timestamp,
    status: oneOf("inProgress", "completed"),
    startedAt: nullable(timestamp),
    finishedAt: nullable(timestamp),
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  exerciseLog: {
    sessionId: uuid,
    profileId: uuid,
    exerciseTemplateId: uuid,
    usedAlternative: bool,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  setLog: {
    exerciseLogId: uuid,
    sessionId: uuid,
    profileId: uuid,
    exerciseTemplateId: uuid,
    setNumber: integer(1, 30),
    weightKg: nullable(decimal(0, 1000)),
    reps: nullable(integer(0, 100)),
    rir: nullable(integer(0, 10)),
    completed: bool,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  bodyMetric: {
    profileId: uuid,
    day,
    measuredAt: timestamp,
    weightKg: decimal(20, 400),
    bodyFatPercent: nullable(decimal(1, 75)),
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  preferences: {
    sealEquivalentKg: decimal(1, 5000),
    updatedAt: timestamp,
  },
  // La app web guarda cada registro tal cual (la propia app lo valida al recibirlo);
  // el tamaño total sigue limitado por MAX_PAYLOAD_BYTES.
  webRecord: {
    store: oneOf("sessions", "exerciseLogs", "sets", "metrics"),
    key: text(200),
    data: nullable(plainObject),
    updatedAt: timestamp,
  },
};

const CROSS_FIELD_RULES: Partial<Record<EntityName, (payload: Record<string, unknown>) => string | null>> = {
  workoutSession: (payload) =>
    payload.status === "completed" && payload.finishedAt === null
      ? "Una sesión completada necesita finishedAt."
      : null,
};

export interface Mutation {
  idempotencyKey: string;
  entity: EntityName;
  id: string;
  baseRevision: number | null;
  deleted: boolean;
  payload: Record<string, unknown>;
}

export type ParsedMutation =
  | { valid: true; mutation: Mutation }
  | { valid: false; idempotencyKey: string; entity: string; id: string; message: string };

const ENVELOPE_KEYS = ["idempotencyKey", "entity", "id", "baseRevision", "deleted", "payload"];

export function isEntityName(value: unknown): value is EntityName {
  return typeof value === "string" && (ENTITY_NAMES as readonly string[]).includes(value);
}

/**
 * Valida la forma de la petición completa. Los sobres mal formados invalidan toda la petición
 * porque el cliente no podría correlacionar la respuesta; un payload inválido solo rechaza esa mutación.
 */
export function parsePushRequest(body: unknown): ParsedMutation[] {
  if (!isPlainObject(body) || Object.keys(body).some((key) => key !== "mutations")) {
    throw invalid("El cuerpo debe ser {\"mutations\": [...]}.");
  }
  const { mutations } = body;
  if (!Array.isArray(mutations) || mutations.length === 0 || mutations.length > MAX_MUTATIONS_PER_PUSH) {
    throw invalid(`mutations debe contener entre 1 y ${MAX_MUTATIONS_PER_PUSH} elementos.`);
  }
  const seenKeys = new Set<string>();
  return mutations.map((raw, index) => {
    const parsed = parseMutation(raw, index);
    const key = parsed.valid ? parsed.mutation.idempotencyKey : parsed.idempotencyKey;
    if (seenKeys.has(key)) {
      throw invalid(`idempotencyKey duplicada en la posición ${index}.`);
    }
    seenKeys.add(key);
    return parsed;
  });
}

function parseMutation(raw: unknown, index: number): ParsedMutation {
  if (!isPlainObject(raw)) {
    throw invalid(`La mutación ${index} no es un objeto.`);
  }
  const unknownKey = Object.keys(raw).find((key) => !ENVELOPE_KEYS.includes(key));
  if (unknownKey !== undefined) {
    throw invalid(`La mutación ${index} contiene el campo desconocido ${unknownKey}.`);
  }
  const { idempotencyKey, entity, id, baseRevision, deleted, payload } = raw;
  if (!uuid(idempotencyKey) || typeof entity !== "string" || !uuid(id)) {
    throw invalid(`La mutación ${index} necesita idempotencyKey, entity e id válidos.`);
  }
  const key = (idempotencyKey as string).toLowerCase();
  const recordId = (id as string).toLowerCase();
  const reject = (message: string): ParsedMutation => ({
    valid: false,
    idempotencyKey: key,
    entity,
    id: recordId,
    message,
  });

  if (!isEntityName(entity)) return reject(`Entidad desconocida: ${entity}.`);
  if (!(baseRevision === null || integer(1, Number.MAX_SAFE_INTEGER)(baseRevision))) {
    return reject("baseRevision debe ser null o un entero positivo.");
  }
  if (!bool(deleted)) return reject("deleted debe ser booleano.");
  if (!isPlainObject(payload)) return reject("payload debe ser un objeto.");
  if (new TextEncoder().encode(JSON.stringify(payload)).byteLength > MAX_PAYLOAD_BYTES) {
    return reject(`payload supera ${MAX_PAYLOAD_BYTES} bytes.`);
  }
  const payloadError = validatePayload(entity, payload);
  if (payloadError !== null) return reject(payloadError);

  return {
    valid: true,
    mutation: {
      idempotencyKey: key,
      entity,
      id: recordId,
      baseRevision: baseRevision as number | null,
      deleted: deleted as boolean,
      payload: normalizePayload(payload),
    },
  };
}

export function validatePayload(entity: EntityName, payload: Record<string, unknown>): string | null {
  const schema = ENTITY_SCHEMAS[entity];
  for (const key of Object.keys(payload)) {
    if (!(key in schema)) return `Campo desconocido en ${entity}: ${key}.`;
  }
  for (const [field, rule] of Object.entries(schema)) {
    if (!(field in payload)) return `Falta el campo ${field} en ${entity}.`;
    if (!rule(payload[field])) return `Valor inválido para ${entity}.${field}.`;
  }
  return CROSS_FIELD_RULES[entity]?.(payload) ?? null;
}

/** Los UUID se guardan en minúsculas para que la comparación sea estable entre plataformas. */
function normalizePayload(payload: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    normalized[key] = typeof value === "string" && UUID_PATTERN.test(value) ? value.toLowerCase() : value;
  }
  return normalized;
}

export function parseDeviceName(value: unknown): string {
  if (typeof value !== "string") {
    throw invalid("deviceName es obligatorio.");
  }
  const name = value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (name.length === 0 || name.length > DEVICE_NAME_MAX_LENGTH) {
    throw invalid(`deviceName debe tener entre 1 y ${DEVICE_NAME_MAX_LENGTH} caracteres.`);
  }
  return name;
}

export function requireExactKeys(body: unknown, keys: string[]): Record<string, unknown> {
  if (!isPlainObject(body)) {
    throw invalid("El cuerpo debe ser un objeto JSON.");
  }
  const unknownKey = Object.keys(body).find((key) => !keys.includes(key));
  if (unknownKey !== undefined) {
    throw invalid(`Campo desconocido: ${unknownKey}.`);
  }
  return body;
}

function invalid(message: string): ApiError {
  return new ApiError(400, "invalid_request", message);
}
