import { MUSCLE_GROUPS } from "./catalog";
import { dateFromDayKey, dayKey, startOfWeek } from "./dates";
import { round } from "./numbers";
import type { BodyMetric, MuscleGroup } from "./types";

export interface WeeklyBodyMetric {
  week: string;
  weightKg: number;
  bodyFatPercent: number | null;
  count: number;
}

/** Media aritmética de todos los pesajes registrados, de lunes a domingo; sin rellenar días ausentes. */
export function weeklyBodyMetrics(metrics: readonly BodyMetric[]): WeeklyBodyMetric[] {
  const groups = new Map<string, BodyMetric[]>();
  for (const metric of metrics) {
    const week = dayKey(startOfWeek(dateFromDayKey(metric.day)));
    const items = groups.get(week) ?? [];
    items.push(metric);
    groups.set(week, items);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, items]) => {
    const fats = items.flatMap((item) => item.bodyFatPercent === null ? [] : [item.bodyFatPercent]);
    return {
      week,
      weightKg: items.reduce((sum, item) => sum + item.weightKg, 0) / items.length,
      bodyFatPercent: fats.length ? fats.reduce((sum, value) => sum + value, 0) / fats.length : null,
      count: items.length,
    };
  });
}

export interface SetSample {
  weightKg: number;
  reps: number;
  isRestPause: boolean;
}

/** Serie completada con el contexto necesario para las gráficas de EVOLUCIÓN. */
export interface ProgressRecord extends SetSample {
  sessionId: string;
  sessionDate: Date;
  movementKey: string;
  exerciseName: string;
  muscleGroup: MuscleGroup;
  usedAlternative: boolean;
}

export interface ChartPoint {
  date: Date;
  value: number;
}

export type ProgressPeriod = "4w" | "3m" | "6m" | "1y" | "all";

/** Periodos que se pueden elegir en EVOLUCIÓN; HISTÓRICO es todo el historial. */
export const PERIODS: { id: ProgressPeriod; label: string }[] = [
  { id: "3m", label: "3 M" },
  { id: "6m", label: "6 M" },
  { id: "1y", label: "1 AÑO" },
  { id: "all", label: "HISTÓRICO" },
];

export function periodStart(period: ProgressPeriod, now: Date): Date | null {
  const start = new Date(now);
  switch (period) {
    case "4w":
      start.setDate(start.getDate() - 28);
      return start;
    case "3m":
      start.setMonth(start.getMonth() - 3);
      return start;
    case "6m":
      start.setMonth(start.getMonth() - 6);
      return start;
    case "1y":
      start.setFullYear(start.getFullYear() - 1);
      return start;
    case "all":
      return null;
  }
}

/** Volumen = Σ(peso × repeticiones). */
export function volume(sets: readonly SetSample[]): number {
  return round(sets.reduce((total, set) => total + set.weightKg * set.reps, 0), 2);
}

/** Epley: peso × (1 + reps / 30). Es una estimación; necesita al menos una repetición. */
export function estimatedOneRepMax(weightKg: number, reps: number): number | null {
  if (reps < 1 || weightKg <= 0) return null;
  return round(weightKg * (1 + reps / 30), 2);
}

/** Las series rest-pause suman varios bloques, así que no sirven para estimar el 1RM. */
export function bestEstimatedOneRepMax(sets: readonly SetSample[]): number | null {
  let best: number | null = null;
  for (const set of sets) {
    if (set.isRestPause) continue;
    const estimate = estimatedOneRepMax(set.weightKg, set.reps);
    if (estimate !== null && (best === null || estimate > best)) best = estimate;
  }
  return best;
}

export function bestWeight(sets: readonly SetSample[]): number | null {
  let best: number | null = null;
  for (const set of sets) {
    if (set.reps >= 1 && (best === null || set.weightKg > best)) best = set.weightKg;
  }
  return best;
}

/** Conversión recreativa: la equivalencia de una foca la define el usuario. */
export function seals(kilograms: number, sealEquivalentKg: number): number | null {
  if (!(sealEquivalentKg > 0)) return null;
  return round(kilograms / sealEquivalentKg, 2);
}

function groupBy<T, K>(items: readonly T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const value = key(item);
    const group = groups.get(value);
    if (group) group.push(item);
    else groups.set(value, [item]);
  }
  return groups;
}

export function movements(records: readonly ProgressRecord[]): { key: string; name: string }[] {
  const names = new Map<string, string>();
  for (const record of records) {
    if (!record.usedAlternative && !names.has(record.movementKey)) names.set(record.movementKey, record.exerciseName);
  }
  return [...names.entries()]
    .map(([key, name]) => ({ key, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}

/** Mejor e1RM por sesión para un movimiento, sin mezclar la alternativa por dolor. */
export function strengthSeries(records: readonly ProgressRecord[], movementKey: string): ChartPoint[] {
  const relevant = records.filter((record) => record.movementKey === movementKey && !record.usedAlternative);
  const points: ChartPoint[] = [];
  for (const sets of groupBy(relevant, (record) => record.sessionId).values()) {
    const best = bestEstimatedOneRepMax(sets);
    const first = sets[0];
    if (best !== null && first) points.push({ date: first.sessionDate, value: best });
  }
  return points.sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function bestWeightForMovement(records: readonly ProgressRecord[], movementKey: string): number | null {
  return bestWeight(records.filter((record) => record.movementKey === movementKey && !record.usedAlternative));
}

export function sessionVolumes(records: readonly ProgressRecord[]): ChartPoint[] {
  const points: ChartPoint[] = [];
  for (const sets of groupBy(records, (record) => record.sessionId).values()) {
    const first = sets[0];
    if (first) points.push({ date: first.sessionDate, value: volume(sets) });
  }
  return points.sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** Volumen semanal (semana de lunes a domingo) de un grupo muscular. */
export function weeklyVolume(records: readonly ProgressRecord[], group: MuscleGroup): ChartPoint[] {
  const relevant = records.filter((record) => record.muscleGroup === group);
  const weeks = groupBy(relevant, (record) => startOfWeek(record.sessionDate).getTime());
  return [...weeks.entries()]
    .map(([time, sets]) => ({ date: new Date(time), value: volume(sets) }))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function trainedGroups(records: readonly ProgressRecord[]): MuscleGroup[] {
  const present = new Set(records.map((record) => record.muscleGroup));
  return MUSCLE_GROUPS.filter((group) => present.has(group));
}

/**
 * Volumen total (Σ peso × reps) de cada una de las últimas `weeks` semanas, de lunes a domingo,
 * terminando en la semana de `today`. Las semanas sin entrenar valen 0; se omiten las del
 * principio si aún no había datos.
 */
export function weeklyTotalVolume(records: readonly ProgressRecord[], today: Date, weeks = 12): ChartPoint[] {
  const current = startOfWeek(today);
  const totals = new Map<number, number>();
  for (const [time, sets] of groupBy(records, (record) => startOfWeek(record.sessionDate).getTime())) totals.set(time, volume(sets));
  const points = Array.from({ length: weeks }, (_, index) => {
    const date = new Date(current);
    date.setDate(date.getDate() - 7 * (weeks - 1 - index));
    return { date, value: totals.get(date.getTime()) ?? 0 };
  });
  const firstWithData = points.findIndex((point) => point.value > 0);
  return firstWithData < 0 ? [] : points.slice(firstWithData);
}
