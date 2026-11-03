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
  /** Texto corto en pequeño tras el peso ("½ pieza", "En crudo", "Si no comes huevo 2,2 cdta"), o `null`. */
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
  "A poder, integral.": "Integral mejor",
  "Peso en crudo.": "En crudo",
};

function shortNote(text: string): string {
  return SHORT_NOTES[text] ?? (text.endsWith("...") ? text : text.replace(/\.$/, ""));
}

const isShortNote = (text: string) => text in SHORT_NOTES;

// ---- Crudo y cocinado ----

/**
 * Peso cocinado por gramo del peso en que se pesa en el plan (orientativo): la carne y el pescado pierden
 * agua (≈ ×0,75), la patata asada o al airfryer algo menos (≈ ×0,8) y el arroz y la pasta la absorben
 * (≈ ×3 y ×2,5). Las legumbres del plan ya se pesan cocidas: se muestra su peso en seco (÷ 2,5).
 */
const COOKING: { pattern: RegExp; factors: number[]; plannedCooked?: boolean }[] = [
  { pattern: /pechuga|merluza|carne|pescado|ternera|cerdo|salmón/i, factors: [0.75] },
  { pattern: /patata|boniato/i, factors: [0.8] },
  { pattern: /arroz o pasta/i, factors: [3, 2.5] },
  { pattern: /legumbres/i, factors: [1 / 2.5], plannedCooked: true },
];

const roundToFive = (grams: number) => Math.max(5, Math.round(grams / 5) * 5);

/** "cocinado 135 g", "cocinado 375/315 g" (arroz/pasta) o "crudo 60 g" (legumbres); `null` si no cambia al cocinar. */
export function cookedWeightLabel(food: FoodSeed): string | null {
  if (food.grams === undefined) return null;
  const rule = COOKING.find((item) => item.pattern.test(food.food));
  if (!rule) return null;
  const grams = rule.factors.map((factor) => formatNumber(roundToFive(food.grams! * factor), 0)).join("/");
  return `${rule.plannedCooked ? "crudo" : "cocinado"}${NBSP}${grams}${NBSP}g`;
}

/** Cantidad casera sin adornos: "1,3 cda". */
export function shortHouseholdLabel(approximation: HouseholdApproximation): string {
  return householdLabel(approximation).replace(/^≈\s*/, "");
}

/**
 * Lo que va en pequeño a la derecha del peso: medida, condición con cantidad casera
 * ("Si no comes huevo 2,2 cdta") y notas cortas ("En crudo", "Integral mejor").
 */
function componentInline(food: FoodSeed): string | null {
  const approximation = food.grams !== undefined ? householdApproximation(food.grams, food.gramsPerTablespoon, food.gramsPerTeaspoon) : null;
  const amount = approximation ? shortHouseholdLabel(approximation) : null;
  const condition = food.condition ? shortNote(food.condition) : null;
  const cooked = cookedWeightLabel(food);
  const parts = [
    food.portion ?? null,
    condition && amount ? `${condition} ${amount}` : (condition ?? amount),
    // Con el peso cocinado al lado, «En crudo» sobra: el peso principal ya se entiende en crudo.
    food.note && isShortNote(food.note) && !(cooked && food.note === "Peso en crudo.") ? shortNote(food.note) : null,
    cooked,
  ].filter((item): item is string => item !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Notas largas (p. ej. la lista de verduras), que van en una línea debajo. */
function componentBelow(food: FoodSeed): string | null {
  return food.note && !isShortNote(food.note) ? shortNote(food.note) : null;
}

/** Cada alternativa puede tener varios componentes ("2 huevos + Claras · 100 g"). */
export function dietAlternatives(alternatives: readonly FoodSeed[][]): DietAlternative[] {
  return alternatives.map((components, index) => ({
    index,
    text: components.map(componentText).join(" + "),
    portion: components.map(componentInline).filter(Boolean).join(" · ") || null,
    details: [components.map(componentBelow).filter((item): item is string => item !== null).join(" · ")].filter(Boolean),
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
