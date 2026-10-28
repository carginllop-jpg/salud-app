import { dayKey } from "./dates";

/**
 * Semana dinámica. El plan es un ciclo de 7 huecos (lunes a domingo en el PDF), cada uno con un
 * entrenamiento o descanso. El ciclo se ancla en el último entrenamiento hecho: los días siguientes
 * continúan el ciclo desde ese hueco. Un entrenamiento previsto en un día ya pasado que no se hizo
 * no se pierde: sigue pendiente y pasa al día siguiente, de modo que hoy coincide con lo sugerido.
 * Sin ningún entrenamiento hecho, el ciclo empieza hoy.
 */

export interface CompletedWorkout {
  sessionId: string;
  workoutKey: string;
  date: Date;
}

export interface ScheduleDay {
  date: Date;
  /** 0 = domingo, como `Date.getDay()`. */
  weekday: number;
  /** Entrenamiento hecho o previsto; `null` es descanso. */
  workoutKey: string | null;
  status: "done" | "past" | "today" | "planned";
  /** Sesión completada ese día, si la hay. */
  sessionId: string | null;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** Índice del hueco en un ciclo que empieza en lunes. */
function mondayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

/**
 * @param pattern 7 huecos de lunes a domingo: clave de entrenamiento o `null` para descanso.
 * @param completed sesiones completadas del perfil (en cualquier orden).
 */
export function buildWeekSchedule(today: Date, pattern: readonly (string | null)[], completed: readonly CompletedWorkout[]): ScheduleDay[] {
  const todayStart = startOfDay(today);
  const monday = addDays(todayStart, -mondayIndex(todayStart));
  const byDay = new Map<string, CompletedWorkout>();
  for (const item of [...completed].sort((a, b) => a.date.getTime() - b.date.getTime())) {
    byDay.set(dayKey(item.date), item);
  }
  const last = [...completed].sort((a, b) => b.date.getTime() - a.date.getTime())[0];

  /** Hueco del ciclo que toca en `target` (>= hoy) según el ancla. */
  const projectedSlot = (target: Date): number => {
    // Sin historial el ciclo empieza hoy por el primer hueco (Día 1).
    const fromToday = Math.round((target.getTime() - todayStart.getTime()) / 86_400_000) % pattern.length;
    if (!last) return fromToday;
    let slot = pattern.indexOf(last.workoutKey);
    if (slot < 0) return fromToday;
    for (let day = addDays(startOfDay(last.date), 1); day <= target; day = addDays(day, 1)) {
      const candidate = (slot + 1) % pattern.length;
      // Entrenamiento no hecho en un día ya pasado: queda pendiente para el día siguiente.
      if (day < todayStart && pattern[candidate] !== null) continue;
      slot = candidate;
    }
    return slot;
  };

  return Array.from({ length: 7 }, (_, offset) => {
    const date = addDays(monday, offset);
    const done = byDay.get(dayKey(date));
    if (done) {
      return { date, weekday: date.getDay(), workoutKey: done.workoutKey, status: "done", sessionId: done.sessionId };
    }
    if (date < todayStart) {
      return { date, weekday: date.getDay(), workoutKey: null, status: "past", sessionId: null };
    }
    return {
      date,
      weekday: date.getDay(),
      workoutKey: pattern[projectedSlot(date)] ?? null,
      status: date.getTime() === todayStart.getTime() ? "today" : "planned",
      sessionId: null,
    };
  });
}
