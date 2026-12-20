import { dayKey } from "../domain/dates";
import type { ProfileId } from "../domain/types";

// Comida que cada perfil se salta hoy. Solo vale para ese día: al siguiente, el plan vuelve a ser el normal.
// Se guarda en este iPhone, aparte de los registros: no va a la copia en la nube.
const STORAGE_KEY = "salud.skippedMeal";

type SkippedMeals = Partial<Record<ProfileId, { day: string; mealKey: string }>>;

function load(): SkippedMeals {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    return value !== null && typeof value === "object" ? (value as SkippedMeals) : {};
  } catch {
    return {};
  }
}

let skippedMeals = load();

export function skippedMeal(profileId: ProfileId, today: Date): string | null {
  const entry = skippedMeals[profileId];
  return entry && entry.day === dayKey(today) ? entry.mealKey : null;
}

export function setSkippedMeal(profileId: ProfileId, mealKey: string | null, today: Date): void {
  skippedMeals = { ...skippedMeals, [profileId]: mealKey === null ? undefined : { day: dayKey(today), mealKey } };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(skippedMeals));
  } catch {
    // Sin almacenamiento vale mientras la app siga abierta.
  }
}
