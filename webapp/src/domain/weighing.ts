/** Hora local del iPhone: desde las 07:00 hasta antes de las 12:00 del mediodía. */
export function isWeighInTime(date: Date): boolean {
  return date.getHours() >= 7 && date.getHours() < 12;
}
