import { LIMITS } from "../domain/validation";
import { isAccentColor } from "../theme";
import type { BodyMetric, ExerciseLog, ProfileId, Session, SetLog, Settings } from "../domain/types";

export interface BackupFile {
  format: "salud-backup";
  version: 1;
  exportedAt: string;
  sessions: Session[];
  exerciseLogs: ExerciseLog[];
  sets: SetLog[];
  metrics: BodyMetric[];
  settings: Settings;
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupError";
  }
}

type Json = Record<string, unknown>;

const PROFILE_IDS: readonly string[] = ["cristian", "carlos"];
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function fail(what: string): never {
  throw new BackupError(`La copia no es válida (${what}).`);
}

function object(value: unknown, what: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail(what);
  return value as Json;
}

function array(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) fail(what);
  return value;
}

function string(value: unknown, what: string): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 200) fail(what);
  return value;
}

function iso(value: unknown, what: string): string {
  const text = string(value, what);
  if (!ISO.test(text)) fail(what);
  return text;
}

function nullableIso(value: unknown, what: string): string | null {
  return value === null ? null : iso(value, what);
}

function profile(value: unknown, what: string): ProfileId {
  if (typeof value !== "string" || !PROFILE_IDS.includes(value)) fail(what);
  return value as ProfileId;
}

function number(value: unknown, what: string, min: number, max: number, integer = false): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) fail(what);
  if (integer && !Number.isInteger(value)) fail(what);
  return value;
}

function nullableNumber(value: unknown, what: string, min: number, max: number, integer = false): number | null {
  return value === null ? null : number(value, what, min, max, integer);
}

function bool(value: unknown, what: string): boolean {
  if (typeof value !== "boolean") fail(what);
  return value;
}

export function parseSession(item: unknown): Session {
  const value = object(item, "sesión");
  const status = value.status;
  if (status !== "inProgress" && status !== "completed") fail("estado de sesión");
  return {
    id: string(value.id, "id de sesión"),
    profileId: profile(value.profileId, "perfil de sesión"),
    workoutKey: string(value.workoutKey, "día de entrenamiento"),
    date: iso(value.date, "fecha de sesión"),
    status,
    startedAt: iso(value.startedAt, "inicio de sesión"),
    finishedAt: nullableIso(value.finishedAt, "fin de sesión"),
    createdAt: iso(value.createdAt, "creación de sesión"),
    updatedAt: iso(value.updatedAt, "actualización de sesión"),
  };
}

export function parseExerciseLog(item: unknown): ExerciseLog {
  const value = object(item, "registro de ejercicio");
  return {
    id: string(value.id, "id de registro"),
    sessionId: string(value.sessionId, "sesión del registro"),
    profileId: profile(value.profileId, "perfil del registro"),
    exerciseKey: string(value.exerciseKey, "ejercicio"),
    usedAlternative: bool(value.usedAlternative, "alternativa"),
    updatedAt: iso(value.updatedAt, "actualización de registro"),
  };
}

export function parseSet(item: unknown): SetLog {
  const value = object(item, "serie");
  return {
    id: string(value.id, "id de serie"),
    sessionId: string(value.sessionId, "sesión de la serie"),
    profileId: profile(value.profileId, "perfil de la serie"),
    exerciseKey: string(value.exerciseKey, "ejercicio de la serie"),
    setNumber: number(value.setNumber, "número de serie", 1, 30, true),
    weightKg: nullableNumber(value.weightKg, "peso", LIMITS.liftedWeightKg.min, LIMITS.liftedWeightKg.max),
    reps: nullableNumber(value.reps, "repeticiones", LIMITS.reps.min, LIMITS.reps.max, true),
    rir: nullableNumber(value.rir, "RIR", LIMITS.rir.min, LIMITS.rir.max, true),
    completed: bool(value.completed, "serie completada"),
    updatedAt: iso(value.updatedAt, "actualización de serie"),
  };
}

export function parseMetric(item: unknown): BodyMetric {
  const value = object(item, "métrica");
  const day = string(value.day, "día de métrica");
  if (!DAY.test(day)) fail("día de métrica");
  return {
    id: string(value.id, "id de métrica"),
    profileId: profile(value.profileId, "perfil de métrica"),
    day,
    weightKg: number(value.weightKg, "peso corporal", LIMITS.importedBodyWeightKg.min, LIMITS.importedBodyWeightKg.max),
    bodyFatPercent: nullableNumber(value.bodyFatPercent, "grasa corporal", LIMITS.bodyFatPercent.min, LIMITS.bodyFatPercent.max),
    measuredAt: iso(value.measuredAt, "fecha de métrica"),
    updatedAt: iso(value.updatedAt, "actualización de métrica"),
  };
}

/** Valida estrictamente una copia antes de mezclarla con los datos del dispositivo. */
export function parseBackup(raw: unknown): BackupFile {
  const root = object(raw, "formato");
  if (root.format !== "salud-backup" || root.version !== 1) fail("formato o versión");

  const sessions = array(root.sessions, "sesiones").map(parseSession);
  const exerciseLogs = array(root.exerciseLogs, "registros de ejercicio").map(parseExerciseLog);
  const sets = array(root.sets, "series").map(parseSet);
  const metrics = array(root.metrics, "métricas").map(parseMetric);

  const settingsValue = object(root.settings, "ajustes");
  const unit = settingsValue.weightUnit;
  if (unit !== "kg" && unit !== "lb") fail("unidad");
  const settings: Settings = {
    id: "app",
    selectedProfileId: settingsValue.selectedProfileId === null ? null : profile(settingsValue.selectedProfileId, "perfil seleccionado"),
    sealEquivalentKg: number(
      settingsValue.sealEquivalentKg,
      "equivalencia de foca",
      LIMITS.sealEquivalentKg.min,
      LIMITS.sealEquivalentKg.max,
    ),
    weightUnit: unit,
    // Las copias anteriores al selector de tema no lo incluyen.
    theme: settingsValue.theme === "light" || settingsValue.theme === "dark" ? settingsValue.theme : "system",
    // Las copias anteriores al selector de color no lo incluyen.
    accent: isAccentColor(settingsValue.accent) ? settingsValue.accent : "rojo",
    lastBackupAt: nullableIso(settingsValue.lastBackupAt ?? null, "última copia"),
    updatedAt: iso(settingsValue.updatedAt, "actualización de ajustes"),
  };

  return {
    format: "salud-backup",
    version: 1,
    exportedAt: iso(root.exportedAt, "fecha de exportación"),
    sessions,
    exerciseLogs,
    sets,
    metrics,
    settings,
  };
}
