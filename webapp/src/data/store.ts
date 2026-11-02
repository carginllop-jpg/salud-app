import { exerciseByKey, PROFILES, REST_WORKOUT_KEY, TRAINING, weekPlan } from "../domain/catalog";
import { buildSchedule, type ScheduleDay } from "../domain/schedule";
import { dateFromDayKey, dayKey, startOfWeek } from "../domain/dates";
import { suggestedWorkoutKey } from "../domain/planning";
import { weeklyBodyMetrics, type ProgressRecord, type WeeklyBodyMetric } from "../domain/progress";
import { isWeighInTime } from "../domain/weighing";
import type {
  BodyMetric,
  ExerciseLog,
  ProfileId,
  Session,
  SetEntry,
  SetLog,
  Settings,
  AccentColor, Theme,
  WeightUnit,
} from "../domain/types";
import {
  ValidationError,
  validateBodyFat,
  validateBodyWeight,
  validateBodyWeightChange,
  validateLiftedWeight,
  validateReps,
  validateRIR,
  validateSealEquivalent,
} from "../domain/validation";
import { openDatabase, readAll, writeAll, type DataStoreName, type Write } from "./db";
import { parseBackup, parseExerciseLog, parseMetric, parseSession, parseSet, type BackupFile } from "./backup";

export const DEFAULT_SEAL_EQUIVALENT_KG = 100;

export function exerciseLogId(sessionId: string, exerciseKey: string): string {
  return `${sessionId}|${exerciseKey}`;
}

export function setLogId(sessionId: string, exerciseKey: string, setNumber: number): string {
  return `${sessionId}|${exerciseKey}|${setNumber}`;
}

export function metricId(profileId: ProfileId, day: string): string {
  return `${profileId}|${day}`;
}

function byId<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

const WEEK_PATTERN = weekPlan().map((day) => day.workout?.key ?? null);

/** Días naturales entre dos claves `yyyy-MM-dd` (redondeado por los cambios de hora). */
function daysBetween(from: string, to: string): number {
  return Math.round((dateFromDayKey(to).getTime() - dateFromDayKey(from).getTime()) / 86_400_000);
}

/** Clave del lunes de la semana que contiene `day`. */
function weekOf(day: string): string {
  return dayKey(startOfWeek(dateFromDayKey(day)));
}

function weeksBetween(a: string, b: string): number {
  return Math.abs(Math.round(daysBetween(weekOf(a), weekOf(b)) / 7));
}

function hasData(set: SetLog): boolean {
  return set.weightKg !== null || set.reps !== null || set.rir !== null || set.completed;
}

/** Una serie está hecha cuando tiene peso y repeticiones; no hace falta marcarla aparte. */
export function isDone(set: Pick<SetLog, "weightKg" | "reps">): boolean {
  return set.weightKg !== null && set.reps !== null;
}

export interface StoreOptions {
  factory?: IDBFactory;
  name?: string;
  clock?: () => Date;
}

/**
 * Estado de la app en memoria con escritura inmediata en IndexedDB.
 * La interfaz lee de memoria (instantáneo) y cada cambio se persiste en una transacción.
 */
export class SaludStore {
  private readonly listeners = new Set<() => void>();
  private readonly writeListeners = new Set<(writes: readonly Write[]) => void>();
  // Índices calculados bajo demanda; se descartan en cada cambio (todos pasan por `persist`).
  // Evitan recorrer todas las series en cada consulta, que con meses de datos se notaría.
  private setsBySession: Map<string, readonly SetLog[]> | null = null;
  private readonly completedByProfile = new Map<ProfileId, readonly Session[]>();
  private pending: Promise<void> = Promise.resolve();
  saveError: string | null = null;

  private constructor(
    private readonly db: IDBDatabase,
    private readonly sessions: Map<string, Session>,
    private readonly exerciseLogs: Map<string, ExerciseLog>,
    private readonly sets: Map<string, SetLog>,
    private readonly metricsById: Map<string, BodyMetric>,
    private settingsRecord: Settings,
    private readonly clock: () => Date,
  ) {}

  static async open(options: StoreOptions = {}): Promise<SaludStore> {
    const db = await openDatabase(options.factory ?? indexedDB, options.name);
    const [sessions, logs, sets, metrics, settings] = await Promise.all([
      readAll<Session>(db, "sessions"),
      readAll<ExerciseLog>(db, "exerciseLogs"),
      readAll<SetLog>(db, "sets"),
      readAll<BodyMetric>(db, "metrics"),
      readAll<Settings>(db, "settings"),
    ]);
    const clock = options.clock ?? (() => new Date());
    const stored = settings.find((record) => record.id === "app");
    const initialSettings: Settings = {
      id: "app",
      selectedProfileId: null,
      sealEquivalentKg: DEFAULT_SEAL_EQUIVALENT_KG,
      theme: "system",
      accent: "rojo",
      lastBackupAt: null,
      updatedAt: clock().toISOString(),
      // Lo guardado gana; los campos nuevos (p. ej. `theme`) toman su valor por defecto.
      ...stored,
      // El peso siempre en kg: ya no se puede elegir otra unidad.
      weightUnit: "kg",
    };
    return new SaludStore(db, byId(sessions), byId(logs), byId(sets), byId(metrics), initialSettings, clock);
  }

  // ---- Suscripción y persistencia ----

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  /** Avisa de cada cambio hecho en este dispositivo (no de los que llegan de la nube). */
  onLocalWrite(listener: (writes: readonly Write[]) => void): () => void {
    this.writeListeners.add(listener);
    return () => this.writeListeners.delete(listener);
  }

  /** Las escrituras se encadenan para que lleguen a disco en el mismo orden en que se hicieron. */
  private persist(writes: Write[], local = true): Promise<void> {
    this.setsBySession = null;
    this.completedByProfile.clear();
    this.notify();
    if (local) for (const listener of this.writeListeners) listener(writes);
    this.pending = this.pending
      .then(() => writeAll(this.db, writes))
      .then(
        () => {
          if (this.saveError !== null) {
            this.saveError = null;
            this.notify();
          }
        },
        () => {
          this.saveError = "No se pudo guardar en el dispositivo. Libera espacio y vuelve a intentarlo.";
          this.notify();
        },
      );
    return this.pending;
  }

  flush(): Promise<void> {
    return this.pending;
  }

  close(): void {
    this.db.close();
  }

  private now(): string {
    return this.clock().toISOString();
  }

  // ---- Ajustes ----

  get settings(): Settings {
    return this.settingsRecord;
  }

  private updateSettings(change: Partial<Omit<Settings, "id">>): Promise<void> {
    this.settingsRecord = { ...this.settingsRecord, ...change, updatedAt: this.now() };
    return this.persist([{ store: "settings", put: this.settingsRecord }]);
  }

  selectProfile(profileId: ProfileId | null): Promise<void> {
    return this.updateSettings({ selectedProfileId: profileId });
  }

  updateSealEquivalent(kilograms: number): Promise<void> {
    validateSealEquivalent(kilograms);
    return this.updateSettings({ sealEquivalentKg: kilograms });
  }

  updateWeightUnit(unit: WeightUnit): Promise<void> {
    return this.updateSettings({ weightUnit: unit });
  }

  updateTheme(theme: Theme): Promise<void> {
    return this.updateSettings({ theme });
  }

  updateAccent(accent: AccentColor): Promise<void> {
    return this.updateSettings({ accent });
  }

  // ---- Sesiones ----

  session(id: string): Session | undefined {
    return this.sessions.get(id);
  }

  /** Sesiones terminadas, de la más reciente a la más antigua. No modificar el resultado. */
  completedSessions(profileId: ProfileId): readonly Session[] {
    let cached = this.completedByProfile.get(profileId);
    if (!cached) {
      cached = [...this.sessions.values()]
        .filter((session) => session.profileId === profileId && session.status === "completed")
        .sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? ""));
      this.completedByProfile.set(profileId, cached);
    }
    return cached;
  }

  lastCompletedSession(profileId: ProfileId, workoutKey?: string): Session | undefined {
    return this.completedSessions(profileId).find((session) => workoutKey === undefined ? session.workoutKey !== REST_WORKOUT_KEY : session.workoutKey === workoutKey);
  }

  draftSession(profileId: ProfileId, workoutKey: string): Session | undefined {
    return [...this.sessions.values()]
      .filter((s) => s.profileId === profileId && s.workoutKey === workoutKey && s.status === "inProgress")
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  }

  /** Hay un entrenamiento empezado (con algún dato anotado) y sin ACABADO. */
  hasDraftWithData(profileId: ProfileId, workoutKey: string): boolean {
    const draft = this.draftSession(profileId, workoutKey);
    return draft !== undefined && this.setsForSession(draft.id).some(hasData);
  }

  /** Entrenamiento EN CURSO: el borrador con datos tocado más recientemente. */
  currentWorkoutKey(profileId: ProfileId): string | null {
    let best: { key: string; at: string } | null = null;
    for (const session of this.sessions.values()) {
      if (session.profileId !== profileId || session.status !== "inProgress" || session.workoutKey === REST_WORKOUT_KEY) continue;
      for (const set of this.setsForSession(session.id)) {
        if (hasData(set) && (best === null || set.updatedAt > best.at)) best = { key: session.workoutKey, at: set.updatedAt };
      }
    }
    return best?.key ?? null;
  }

  /** Los dos días anteriores, hoy y los cuatro siguientes del perfil. */
  schedule(profileId: ProfileId): ScheduleDay[] {
    const completed = this.completedSessions(profileId).filter((session) => session.workoutKey !== REST_WORKOUT_KEY).map((session) => ({
      sessionId: session.id,
      workoutKey: session.workoutKey,
      date: new Date(session.date),
    }));
    return buildSchedule(new Date(this.now()), WEEK_PATTERN, completed, this.currentWorkoutKey(profileId));
  }

  suggestedWorkoutKey(profileId: ProfileId): string | null {
    return suggestedWorkoutKey(TRAINING.workouts, this.lastCompletedSession(profileId)?.workoutKey ?? null);
  }

  /** Recupera el borrador de ese día o crea una sesión nueva. */
  openSession(profileId: ProfileId, workoutKey: string): Session {
    const now = this.now();
    const draft = this.draftSession(profileId, workoutKey);
    if (draft) {
      if (!this.setsForSession(draft.id).some(hasData)) {
        const refreshed: Session = { ...draft, date: now, startedAt: now, updatedAt: now };
        this.sessions.set(refreshed.id, refreshed);
        void this.persist([{ store: "sessions", put: refreshed }]);
        return refreshed;
      }
      return draft;
    }
    const session: Session = {
      id: crypto.randomUUID(),
      profileId,
      workoutKey,
      date: now,
      status: "inProgress",
      startedAt: now,
      finishedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.sessions.set(session.id, session);
    void this.persist([{ store: "sessions", put: session }]);
    return session;
  }

  /** Abdomen se registra por perfil y día, incluso tras cerrar o sincronizar la app. */
  restSession(profileId: ProfileId, day: string): Session | undefined {
    return this.sessions.get(`rest|${profileId}|${day}`);
  }

  openRestSession(profileId: ProfileId, day: string): Session {
    const existing = this.restSession(profileId, day);
    if (existing) return existing;
    const date = dateFromDayKey(day);
    if (dayKey(date) !== day) throw new ValidationError("Día no válido.");
    date.setHours(12);
    const now = this.now();
    const session: Session = {
      id: `rest|${profileId}|${day}`, profileId, workoutKey: REST_WORKOUT_KEY,
      date: date.toISOString(), status: "inProgress", startedAt: now, finishedAt: null,
      createdAt: now, updatedAt: now,
    };
    this.sessions.set(session.id, session);
    void this.persist([{ store: "sessions", put: session }]);
    return session;
  }

  /** Series de la sesión ordenadas por número. No modificar el resultado. */
  setsForSession(sessionId: string): readonly SetLog[] {
    if (!this.setsBySession) {
      const index = new Map<string, SetLog[]>();
      for (const set of this.sets.values()) {
        const list = index.get(set.sessionId);
        if (list) list.push(set);
        else index.set(set.sessionId, [set]);
      }
      for (const list of index.values()) list.sort((a, b) => a.setNumber - b.setNumber);
      this.setsBySession = index;
    }
    return this.setsBySession.get(sessionId) ?? [];
  }

  exerciseLog(sessionId: string, exerciseKey: string): ExerciseLog | undefined {
    return this.exerciseLogs.get(exerciseLogId(sessionId, exerciseKey));
  }

  private ensureExerciseLog(session: Session, exerciseKey: string, writes: Write[]): ExerciseLog {
    const id = exerciseLogId(session.id, exerciseKey);
    const existing = this.exerciseLogs.get(id);
    if (existing) return existing;
    const log: ExerciseLog = {
      id,
      sessionId: session.id,
      profileId: session.profileId,
      exerciseKey,
      usedAlternative: false,
      updatedAt: this.now(),
    };
    this.exerciseLogs.set(id, log);
    writes.push({ store: "exerciseLogs", put: log });
    return log;
  }

  saveSet(sessionId: string, exerciseKey: string, setNumber: number, entry: SetEntry): Promise<void> {
    validateLiftedWeight(entry.weightKg);
    validateReps(entry.reps);
    validateRIR(entry.rir);
    const session = this.requireSession(sessionId);
    const writes: Write[] = [];
    this.ensureExerciseLog(session, exerciseKey, writes);
    const id = setLogId(sessionId, exerciseKey, setNumber);
    const set: SetLog = {
      id,
      sessionId,
      profileId: session.profileId,
      exerciseKey,
      setNumber,
      weightKg: entry.weightKg,
      reps: entry.reps,
      rir: entry.rir,
      completed: isDone(entry),
      updatedAt: this.now(),
    };
    this.sets.set(id, set);
    writes.push({ store: "sets", put: set });
    return this.persist(writes);
  }

  setUsedAlternative(sessionId: string, exerciseKey: string, used: boolean): Promise<void> {
    const session = this.requireSession(sessionId);
    const writes: Write[] = [];
    const log = this.ensureExerciseLog(session, exerciseKey, writes);
    const updated: ExerciseLog = { ...log, usedAlternative: used, updatedAt: this.now() };
    this.exerciseLogs.set(updated.id, updated);
    writes.push({ store: "exerciseLogs", put: updated });
    return this.persist(writes);
  }

  /** Series de la sesión completada más reciente del mismo perfil, ejercicio y variante. */
  previousSets(profileId: ProfileId, exerciseKey: string, usedAlternative: boolean, excludingSessionId: string | null): SetLog[] {
    const current = excludingSessionId ? this.sessions.get(excludingSessionId) : undefined;
    const before = current?.status === "completed" ? current.finishedAt : null;
    for (const session of this.completedSessions(profileId)) {
      if (session.id === excludingSessionId) continue;
      if (before && (session.finishedAt ?? "") >= before) continue;
      const log = this.exerciseLog(session.id, exerciseKey);
      if (!log || log.usedAlternative !== usedAlternative) continue;
      const sets = this.setsForSession(session.id).filter(
        (set) => set.exerciseKey === exerciseKey && (set.weightKg !== null || set.reps !== null),
      );
      if (sets.length > 0) return sets;
    }
    return [];
  }

  /** Exige al menos una serie con peso y repeticiones, y ninguna serie a medias. */
  finishSession(sessionId: string): Promise<void> {
    const session = this.requireSession(sessionId);
    const sets = this.setsForSession(sessionId);
    const partial = sets.find((set) => (set.weightKg === null) !== (set.reps === null));
    if (partial) {
      const name = exerciseByKey(partial.exerciseKey)?.name ?? partial.exerciseKey;
      throw new ValidationError(`${name}: a la serie ${partial.setNumber} le falta peso o repeticiones.`);
    }
    if (!sets.some(isDone)) throw new ValidationError("Anota peso y repeticiones en al menos una serie.");
    const now = this.now();
    const finished: Session = {
      ...session,
      status: "completed",
      finishedAt: session.finishedAt ?? now,
      updatedAt: now,
    };
    this.sessions.set(finished.id, finished);
    return this.persist([{ store: "sessions", put: finished }]);
  }

  deleteSession(sessionId: string): Promise<void> {
    const writes: Write[] = [];
    for (const set of this.setsForSession(sessionId)) {
      this.sets.delete(set.id);
      writes.push({ store: "sets", delete: set.id });
    }
    for (const log of [...this.exerciseLogs.values()].filter((item) => item.sessionId === sessionId)) {
      this.exerciseLogs.delete(log.id);
      writes.push({ store: "exerciseLogs", delete: log.id });
    }
    this.sessions.delete(sessionId);
    writes.push({ store: "sessions", delete: sessionId });
    return this.persist(writes);
  }

  private requireSession(sessionId: string): Session {
    const session = this.sessions.get(sessionId);
    if (!session) throw new ValidationError("La sesión ya no existe.");
    return session;
  }

  // ---- Métricas corporales ----

  /** Todos los pesajes del perfil, incluidos los de una misma semana o día. */
  metrics(profileId: ProfileId): BodyMetric[] {
    return [...this.metricsById.values()]
      .filter((metric) => metric.profileId === profileId)
      .sort((a, b) => a.day.localeCompare(b.day) || a.measuredAt.localeCompare(b.measuredAt) || a.id.localeCompare(b.id));
  }

  /** Último pesaje de un día, sin ocultar los anteriores del historial. */
  metric(profileId: ProfileId, day: string): BodyMetric | undefined {
    return this.metrics(profileId).filter((metric) => metric.day === day).at(-1);
  }

  weeklyMetrics(profileId: ProfileId): WeeklyBodyMetric[] {
    return weeklyBodyMetrics(this.metrics(profileId));
  }

  /** Aviso dentro de la app los lunes, miércoles, viernes y sábados hasta registrar un pesaje ese día. */
  metricReminderDue(profileId: ProfileId): boolean {
    const today = new Date(this.now());
    return [1, 3, 5, 6].includes(today.getDay()) && !this.metric(profileId, dayKey(today));
  }

  /** Cada guardado crea un pesaje. Solo indicar `existingId` cuando se está corrigiendo uno concreto. */
  saveMetric(profileId: ProfileId, day: string, weightKg: number, bodyFatPercent: number | null, existingId?: string): Promise<void> {
    if (!existingId && !isWeighInTime(new Date(this.now()))) {
      throw new ValidationError("Los nuevos pesajes se guardan de 07:00 a 12:00 del mediodía.");
    }
    validateBodyWeight(weightKg);
    validateBodyFat(bodyFatPercent);
    const existing = existingId ? this.metricsById.get(existingId) : undefined;
    if (existingId && (!existing || existing.profileId !== profileId || existing.day !== day)) {
      throw new ValidationError("El pesaje ya no existe o pertenece a otro perfil.");
    }
    for (const other of this.metrics(profileId)) {
      if (other.id !== existingId) validateBodyWeightChange(weightKg, other.weightKg, weeksBetween(other.day, day));
    }
    const id = existingId ?? `${metricId(profileId, day)}|${crypto.randomUUID()}`;
    const now = this.now();
    const previousTime = this.metric(profileId, day)?.measuredAt;
    const measuredAt = existing?.measuredAt ?? new Date(Math.max(
      Date.parse(now), previousTime ? Date.parse(previousTime) + 1 : 0,
    )).toISOString();
    const metric: BodyMetric = {
      id,
      profileId,
      day,
      weightKg,
      bodyFatPercent,
      measuredAt,
      updatedAt: now,
    };
    this.metricsById.set(id, metric);
    return this.persist([{ store: "metrics", put: metric }]);
  }

  deleteMetric(profileId: ProfileId, id: string): Promise<void> {
    if (this.metricsById.get(id)?.profileId !== profileId) return Promise.resolve();
    this.metricsById.delete(id);
    return this.persist([{ store: "metrics", delete: id }]);
  }

  // ---- Nube ----

  private map(store: DataStoreName): Map<string, { id: string; updatedAt: string }> {
    if (store === "sessions") return this.sessions;
    if (store === "exerciseLogs") return this.exerciseLogs;
    if (store === "sets") return this.sets;
    return this.metricsById;
  }

  /** Estado guardado de la copia en la nube, o `undefined` si nunca se activó. */
  async loadSyncState(): Promise<unknown> {
    return (await readAll<{ id: string }>(this.db, "sync")).find((record) => record.id === "state");
  }

  saveSyncState(state: { id: "state" }): Promise<void> {
    return writeAll(this.db, [{ store: "sync", put: state }]);
  }

  /** Registro local tal cual, para enviarlo a la nube. */
  record(store: DataStoreName, id: string): { id: string; updatedAt: string } | undefined {
    return this.map(store).get(id);
  }

  /** Todos los ids locales, para la primera subida a la nube. */
  recordIds(store: DataStoreName): string[] {
    return [...this.map(store).keys()];
  }

  /**
   * Aplica cambios recibidos de la nube. Un registro solo sustituye al local si es más reciente;
   * `null` lo borra. Estas escrituras no se vuelven a enviar a la nube.
   */
  applyRemote(changes: readonly { store: DataStoreName; id: string; record: unknown }[]): Promise<void> {
    const parsers: Record<DataStoreName, (raw: unknown) => { id: string; updatedAt: string }> = {
      sessions: parseSession,
      exerciseLogs: parseExerciseLog,
      sets: parseSet,
      metrics: parseMetric,
    };
    const writes: Write[] = [];
    for (const change of changes) {
      const map = this.map(change.store);
      if (change.record === null) {
        if (!map.has(change.id)) continue;
        map.delete(change.id);
        writes.push({ store: change.store, delete: change.id });
        continue;
      }
      const record = parsers[change.store](change.record);
      if (record.id !== change.id) continue;
      const existing = map.get(record.id);
      if (existing && existing.updatedAt >= record.updatedAt) continue;
      map.set(record.id, record);
      writes.push({ store: change.store, put: record });
    }
    return writes.length > 0 ? this.persist(writes, false) : Promise.resolve();
  }

  // ---- Progreso ----

  progressRecords(profileId: ProfileId, since: Date | null): ProgressRecord[] {
    const records: ProgressRecord[] = [];
    for (const session of this.completedSessions(profileId)) {
      const date = new Date(session.date);
      if (since !== null && date < since) continue;
      for (const set of this.setsForSession(session.id)) {
        if (set.weightKg === null || set.reps === null) continue;
        const exercise = exerciseByKey(set.exerciseKey);
        if (!exercise) continue;
        records.push({
          sessionId: session.id,
          sessionDate: date,
          movementKey: exercise.movementKey,
          exerciseName: exercise.name,
          muscleGroup: exercise.muscleGroup,
          weightKg: set.weightKg,
          reps: set.reps,
          isRestPause: exercise.targets[set.setNumber - 1]?.type === "restPause",
          usedAlternative: this.exerciseLog(session.id, set.exerciseKey)?.usedAlternative ?? false,
        });
      }
    }
    return records;
  }

  // ---- Copias de seguridad ----

  counts(): { sessions: number; sets: number; metrics: number } {
    return { sessions: this.sessions.size, sets: this.sets.size, metrics: this.metricsById.size };
  }

  exportBackup(): BackupFile {
    return {
      format: "salud-backup",
      version: 1,
      exportedAt: this.now(),
      sessions: [...this.sessions.values()],
      exerciseLogs: [...this.exerciseLogs.values()],
      sets: [...this.sets.values()],
      metrics: [...this.metricsById.values()],
      settings: this.settingsRecord,
    };
  }

  markBackupDone(): Promise<void> {
    return this.updateSettings({ lastBackupAt: this.now() });
  }

  /**
   * Fusiona una copia con los datos actuales: por cada registro gana la versión con `updatedAt`
   * más reciente. Nunca borra nada que no esté en la copia.
   */
  async importBackup(raw: unknown): Promise<{ sessions: number; sets: number; metrics: number }> {
    const backup = parseBackup(raw);
    const writes: Write[] = [];
    const merge = <T extends { id: string; updatedAt: string }>(
      incoming: readonly T[],
      target: Map<string, T>,
      store: Write["store"],
    ): number => {
      let changed = 0;
      for (const item of incoming) {
        const current = target.get(item.id);
        if (current && current.updatedAt >= item.updatedAt) continue;
        target.set(item.id, item);
        writes.push({ store, put: item });
        changed += 1;
      }
      return changed;
    };
    const sessions = merge(backup.sessions, this.sessions, "sessions");
    merge(backup.exerciseLogs, this.exerciseLogs, "exerciseLogs");
    const sets = merge(backup.sets, this.sets, "sets");
    const metrics = merge(backup.metrics, this.metricsById, "metrics");
    if (backup.settings.updatedAt > this.settingsRecord.updatedAt) {
      this.settingsRecord = {
        ...this.settingsRecord,
        sealEquivalentKg: backup.settings.sealEquivalentKg,
        weightUnit: backup.settings.weightUnit,
        theme: backup.settings.theme,
        accent: backup.settings.accent,
      };
      writes.push({ store: "settings", put: this.settingsRecord });
    }
    await this.persist(writes);
    return { sessions, sets, metrics };
  }
}

export function profileById(id: ProfileId) {
  return PROFILES.find((profile) => profile.id === id);
}
