import { dayKey } from "../domain/dates";
import type { ProfileId } from "../domain/types";

// Comida que cada perfil se salta hoy. Solo vale para ese día: al siguiente, el plan vuelve a ser el normal.
// Se guarda en este iPhone, aparte de los registros: no va a la copia en la nube.
const STORAGE_KEY = "salud.skippedMeal";

export interface SkippedMeal {
  mealKey: string;
  /**
   * Comidas que quedaban al marcarla, entre las que se reparten sus calorías. Se fijan entonces: si se recalculasen
   * con la hora, al avanzar el día se volvería a repartir lo que ya se comió de más en una comida anterior.
   */
  sharedKeys: string[];
}

type SkippedMeals = Partial<Record<ProfileId, SkippedMeal & { day: string }>>;

function load(): SkippedMeals {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    return value !== null && typeof value === "object" ? (value as SkippedMeals) : {};
  } catch {
    return {};
  }
}

let skippedMeals = load();

export function skippedMeal(profileId: ProfileId, today: Date): SkippedMeal | null {
  const entry = skippedMeals[profileId];
  return entry && entry.day === dayKey(today) && Array.isArray(entry.sharedKeys) ? entry : null;
}

export function setSkippedMeal(profileId: ProfileId, meal: SkippedMeal | null, today: Date): void {
  skippedMeals = { ...skippedMeals, [profileId]: meal === null ? undefined : { ...meal, day: dayKey(today) } };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(skippedMeals));
  } catch {
    // Sin almacenamiento vale mientras la app siga abierta.
  }
}
