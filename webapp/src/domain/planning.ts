import type { FoodSeed, SetTarget } from "./catalog";
import { formatNumber, round } from "./numbers";

/** Ciclo 1 → 2 → 3 → 4 → 1 basado en la última sesión completada, no en el calendario. */
export function suggestedWorkoutKey(
  workouts: readonly { key: string; dayIndex: number }[],
  lastCompletedWorkoutKey: string | null,
): string | null {
  const ordered = [...workouts].sort((a, b) => a.dayIndex - b.dayIndex);
  const first = ordered[0];
  if (!first) return null;
  const index = lastCompletedWorkoutKey === null ? -1 : ordered.findIndex((w) => w.key === lastCompletedWorkoutKey);
  if (index < 0) return first.key;
  return ordered[(index + 1) % ordered.length]?.key ?? first.key;
}

const REST_PAUSE = "rest-pause";

/** `compact` abrevia rest-pause a "R-P" para la columna estrecha de cada serie. */
export function repsLabel(target: SetTarget, compact = false): string {
  if (target.type === "restPause") return compact ? "R-P" : REST_PAUSE;
  const { repsMin, repsMax } = target;
  if (repsMin !== null && repsMax !== null && repsMin !== repsMax) return `${repsMin}–${repsMax}`;
  if (repsMin !== null) return String(repsMin);
  if (repsMax !== null) return String(repsMax);
  return "—";
}

/** "1×7–9 · 2×10–12 · 1 rest-pause", agrupando series consecutivas iguales. */
export function targetSummary(targets: readonly SetTarget[]): string {
  const groups: { count: number; label: string }[] = [];
  for (const target of [...targets].sort((a, b) => a.setNumber - b.setNumber)) {
    const label = repsLabel(target);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.count += 1;
    else groups.push({ count: 1, label });
  }
  return groups
    .map((group) => (group.label === REST_PAUSE ? `${group.count} ${group.label}` : `${group.count}×${group.label}`))
    .join(" · ");
}

// ---- Equivalencias domésticas ----

export interface HouseholdApproximation {
  amount: number;
  unit: "tablespoon" | "teaspoon";
}

/**
 * Solo existe si la semilla define gramos por cucharada/cucharadita para ese ingrediente.
 * Se prefiere la cucharada cuando cabe al menos una; si no, la cucharadita.
 */
export function householdApproximation(
  grams: number,
  gramsPerTablespoon: number | undefined,
  gramsPerTeaspoon: number | undefined,
): HouseholdApproximation | null {
  if (!(grams > 0)) return null;
  if (gramsPerTablespoon && gramsPerTablespoon > 0 && (grams / gramsPerTablespoon >= 1 || !gramsPerTeaspoon)) {
    return { amount: round(grams / gramsPerTablespoon, 1), unit: "tablespoon" };
  }
  if (gramsPerTeaspoon && gramsPerTeaspoon > 0) {
    return { amount: round(grams / gramsPerTeaspoon, 1), unit: "teaspoon" };
  }
  return null;
}

export function householdLabel(approximation: HouseholdApproximation): string {
  const amount = formatNumber(approximation.amount, 1);
  return approximation.unit === "tablespoon" ? `≈ ${amount} cda` : `≈ ${amount} cdta`;
}

// ---- Dieta ----

export interface DietAlternative {
  index: number;
  text: string;
  /** Medida casera corta ("½ pieza"), o `null`. */
  portion: string | null;
  details: string[];
}

const NBSP = " ";

/** La cantidad va unida con espacios no separables para que "250 g" nunca se parta. */
function componentText(food: FoodSeed): string {
  if (food.grams !== undefined) return `${food.food}${NBSP}·${NBSP}${formatNumber(food.grams, 1)}${NBSP}g`;
  return food.quantityText ?? food.food;
}

/** Versiones cortas de las notas del plan para que quepan en una línea. */
const SHORT_NOTES: Record<string, string> = {
  "Si no comemos huevos": "Si no comes huevo",
  "A poder, integral.": "Integral si puedes",
  "Peso en crudo.": "En crudo",
};

function shortNote(text: string): string {
  return SHORT_NOTES[text] ?? text.replace(/\.$/, "");
}

/** Cantidad casera sin adornos: "1,3 cda". */
export function shortHouseholdLabel(approximation: HouseholdApproximation): string {
  return householdLabel(approximation).replace(/^≈\s*/, "");
}

/** Condición, nota y cantidad casera en una sola línea: "Si no comes huevo 1,3 cda". */
function componentDetail(food: FoodSeed): string | null {
  const approximation = food.grams !== undefined ? householdApproximation(food.grams, food.gramsPerTablespoon, food.gramsPerTeaspoon) : null;
  const amount = approximation ? shortHouseholdLabel(approximation) : null;
  const notes = [food.condition, food.note].filter((item): item is string => Boolean(item)).map(shortNote);
  if (food.condition && amount) return [`${shortNote(food.condition)} ${amount}`, ...notes.slice(1)].join(" · ");
  const parts = [...notes, amount].filter((item): item is string => item !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Cada alternativa puede tener varios componentes ("2 huevos + Claras · 100 g"). */
export function dietAlternatives(alternatives: readonly FoodSeed[][]): DietAlternative[] {
  return alternatives.map((components, index) => ({
    index,
    text: components.map(componentText).join(" + "),
    portion: components.map((food) => food.portion).filter(Boolean).join(" + ") || null,
    // Todas las notas de la alternativa en una sola línea.
    details: [components.map(componentDetail).filter((item): item is string => item !== null).join(" · ")].filter(Boolean),
  }));
}

/** Comida que toca según la hora: desayuno hasta las 12, comida hasta las 16, merienda hasta las 19 y cena hasta medianoche. */
export function mealKeyForTime(date: Date): "desayuno" | "comida" | "merienda" | "cena" {
  const hour = date.getHours();
  if (hour < 12) return "desayuno";
  if (hour < 16) return "comida";
  if (hour < 19) return "merienda";
  return "cena";
}
