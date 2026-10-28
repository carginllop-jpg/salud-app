import { dayKey } from "./dates";

/**
 * Semana dinámica. El plan es un ciclo de 7 huecos (lunes a domingo en el PDF), cada uno con un
 * entrenamiento o descanso. El ciclo se ancla en el último entrenamiento hecho y HOY lleva siempre
 * el siguiente entrenamiento (los descansos se saltan), o el que esté EN CURSO. Los días
 * siguientes continúan el ciclo desde hoy, descansos incluidos. Un entrenamiento previsto en un
 * día ya pasado que no se hizo no se pierde: queda pendiente. Sin historial, hoy es el Día 1.
 * Los días anteriores sin sesión muestran lo que precede a hoy en el ciclo (p. ej. PULL, DESCANSO, PIERNA).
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

/** Días que se muestran antes de hoy; hoy queda en medio de la lista. */
export const DAYS_BEFORE_TODAY = 2;

/**
 * Siete días seguidos: los dos anteriores a hoy, hoy y los cuatro siguientes.
 * @param pattern 7 huecos de lunes a domingo: clave de entrenamiento o `null` para descanso.
 * @param completed sesiones completadas del perfil (en cualquier orden).
 * @param current entrenamiento EN CURSO (con datos y sin ACABADO), que pasa a ser el de hoy.
 */
export function buildSchedule(
  today: Date,
  pattern: readonly (string | null)[],
  completed: readonly CompletedWorkout[],
  current: string | null = null,
): ScheduleDay[] {
  const todayStart = startOfDay(today);
  const first = addDays(todayStart, -DAYS_BEFORE_TODAY);
  const byDay = new Map<string, CompletedWorkout>();
  for (const item of [...completed].sort((a, b) => a.date.getTime() - b.date.getTime())) {
    byDay.set(dayKey(item.date), item);
  }
  const last = [...completed].sort((a, b) => b.date.getTime() - a.date.getTime())[0];

  const todayDone = completed.some((item) => startOfDay(item.date).getTime() === todayStart.getTime());
  const currentSlot = current ? pattern.indexOf(current) : -1;
  const anchor = last ? pattern.indexOf(last.workoutKey) : -1;
  const hasWorkouts = pattern.some((key) => key !== null);

  /** Hueco del ciclo que toca en `target` (>= hoy) según el ancla. */
  const projectedSlot = (target: Date): number => {
    let slot = anchor;
    const from = last && anchor >= 0 ? addDays(startOfDay(last.date), 1) : todayStart;
    for (let day = from; day <= target; day = addDays(day, 1)) {
      if (day.getTime() === todayStart.getTime() && !todayDone) {
        if (currentSlot >= 0) {
          slot = currentSlot;
          continue;
        }
        // Hoy toca el siguiente entrenamiento, aunque el plan marque descanso.
        do slot = (slot + 1) % pattern.length;
        while (hasWorkouts && pattern[slot] === null);
        continue;
      }
      const candidate = (slot + 1) % pattern.length;
      // Entrenamiento no hecho en un día ya pasado: queda pendiente.
      if (day < todayStart && pattern[candidate] !== null) continue;
      slot = candidate;
    }
    return slot;
  };

  const todayDoneKey = byDay.get(dayKey(todayStart))?.workoutKey;
  const todaySlot = todayDoneKey !== undefined && pattern.indexOf(todayDoneKey) >= 0 ? pattern.indexOf(todayDoneKey) : projectedSlot(todayStart);
  const slotBefore = (daysBefore: number) => (((todaySlot - daysBefore) % pattern.length) + pattern.length) % pattern.length;

  return Array.from({ length: 7 }, (_, offset) => {
    const date = addDays(first, offset);
    const done = byDay.get(dayKey(date));
    if (done) {
      return { date, weekday: date.getDay(), workoutKey: done.workoutKey, status: "done", sessionId: done.sessionId };
    }
    if (date < todayStart) {
      const workoutKey = pattern[slotBefore(DAYS_BEFORE_TODAY - offset)] ?? null;
      return { date, weekday: date.getDay(), workoutKey, status: "past", sessionId: null };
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
