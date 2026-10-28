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
