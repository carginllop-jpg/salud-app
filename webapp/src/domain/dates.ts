/** Día natural local en formato `yyyy-MM-dd`. */
export function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function dateFromDayKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

/** Lunes de la semana local que contiene `date`, a las 00:00. */
export function startOfWeek(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const weekday = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - weekday);
  return start;
}

const shortDay = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" });
const dayTime = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const tinyDay = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" });
const time = new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit" });

export function formatTime(date: Date): string {
  return time.format(date);
}

export function formatShortDay(date: Date): string {
  return shortDay.format(date);
}

const weekday = new Intl.DateTimeFormat("es-ES", { weekday: "long" });
const monthName = new Intl.DateTimeFormat("es-ES", { month: "long" });

/** "miércoles 28 octubre". */
export function formatLongDay(date: Date): string {
  return `${weekday.format(date)} ${date.getDate()} ${monthName.format(date)}`;
}

export function formatDayTime(date: Date): string {
  return dayTime.format(date);
}

export function formatTinyDay(date: Date): string {
  return tinyDay.format(date);
}

/** Número de semana del año (ISO 8601: la semana 1 es la que contiene el primer jueves). */
export function isoWeek(date: Date): number {
  const day = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  // El jueves de esa semana decide a qué año y semana pertenece.
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  return Math.ceil(((day.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

/** Semana del año con su año ISO, p. ej. «S44 - 2026» (a finales de diciembre puede ser la S1 del año siguiente). */
export function weekLabel(date: Date): string {
  const thursday = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 3 - ((date.getDay() + 6) % 7));
  return `S${isoWeek(date)} - ${thursday.getFullYear()}`;
}
