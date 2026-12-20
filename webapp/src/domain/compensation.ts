// Comida saltada: sus calorías se reparten entre las comidas que quedan del día.
import { dessertComponents, type DietPlan, type FoodCategoryKind, type FoodSeed, type MealSeed } from "./catalog";
import { mealKeyForTime } from "./planning";

/** kcal orientativas por 100 g, en el mismo estado (crudo, cocido…) en que se pesa cada alimento en el plan. El orden importa. */
const KCAL_PER_100_G: [RegExp, number][] = [
  [/crema de frutos secos|frutos secos/i, 610],
  [/frutos rojos/i, 40],
  [/manzana|pera/i, 55],
  [/kiwi/i, 60],
  [/plátano/i, 90],
  [/sandía|melón/i, 32],
  [/hoja verde|verdura/i, 25],
  [/claras/i, 50],
  [/whey|vegan protein/i, 390],
  [/queso fresco batido|yogur/i, 52],
  [/kéfir/i, 60],
  [/pavo|jamón/i, 105],
  [/pechuga|merluza/i, 100],
  [/ternera|cerdo|salmón/i, 170],
  [/legumbre/i, 120],
  [/patata|boniato/i, 80],
  [/arroz|pasta/i, 355],
  [/ñoqui/i, 160],
  [/avena|cereal/i, 375],
  [/pan/i, 255],
  [/aove|aceite/i, 890],
  [/aguacate/i, 160],
];
/** Un huevo mediano-grande. */
const KCAL_PER_EGG = 78;

function kcalPerGram(food: string): number {
  const entry = KCAL_PER_100_G.find(([pattern]) => pattern.test(food));
  if (!entry) throw new Error(`Faltan las kcal de «${food}».`);
  return entry[1] / 100;
}

/** «2 huevos» → 2; `null` si el alimento no va por unidades. */
function eggCount(food: FoodSeed): number | null {
  const match = /^(\d+) huevos?$/i.exec(food.quantityText ?? "");
  return match ? Number(match[1]) : null;
}

export function foodKcal(food: FoodSeed): number {
  const eggs = eggCount(food);
  if (eggs !== null) return eggs * KCAL_PER_EGG;
  return (food.grams ?? 0) * kcalPerGram(food.food);
}

const alternativeKcal = (foods: readonly FoodSeed[]) => foods.reduce((sum, food) => sum + foodKcal(food), 0);

/** Las opciones de un apartado son intercambiables en el plan: cuenta la media de todas. */
function kindKcal(meal: MealSeed, kind: FoodCategoryKind): number {
  return meal.categories
    .filter((category) => category.kind === kind)
    .reduce((sum, { alternatives }) => sum + alternatives.reduce((all, foods) => all + alternativeKcal(foods), 0) / alternatives.length, 0);
}

function dessertKcal(plan: DietPlan, mealKey: string): number {
  if (!(plan.dessertMealKeys ?? ["comida", "cena"]).includes(mealKey)) return 0;
  return alternativeKcal(dessertComponents(plan));
}

const KINDS: readonly FoodCategoryKind[] = ["fruitVegetable", "protein", "carbohydrate", "fat"];

/** kcal orientativas de una comida del plan, con su postre. */
export function mealKcal(plan: DietPlan, mealKey: string): number {
  const meal = plan.meals.find((item) => item.key === mealKey);
  return meal ? KINDS.reduce((sum, kind) => sum + kindKcal(meal, kind), dessertKcal(plan, mealKey)) : 0;
}

/** De 5 en 5 g, salvo las raciones pequeñas de grasa (aceite, cremas), que van de 1 en 1 g. */
function roundGrams(grams: number, original: number, kind: FoodCategoryKind): number {
  return kind === "fat" && original < 50 ? Math.round(grams) : Math.round(grams / 5) * 5;
}

/**
 * Los huevos van enteros; lo que falta o sobra por redondearlos lo ajusta el resto de la opción (las claras), que
 * nunca baja de su ración: si bajaría, se deja un huevo menos.
 */
function scaleAlternative(foods: FoodSeed[], factor: number, kind: FoodCategoryKind): FoodSeed[] {
  const target = alternativeKcal(foods) * factor;
  const weighedKcal = alternativeKcal(foods.filter((food) => eggCount(food) === null));
  const scaleWith = (roundEggs: (eggs: number) => number) => {
    const counts = foods.map((food) => {
      const eggs = eggCount(food);
      return eggs === null ? null : roundEggs(eggs * factor);
    });
    const eggsKcal = counts.reduce<number>((sum, count) => sum + (count ?? 0) * KCAL_PER_EGG, 0);
    return { counts, weighedFactor: weighedKcal > 0 ? (target - eggsKcal) / weighedKcal : 1 };
  };
  const rounded = scaleWith(Math.round);
  const { counts, weighedFactor } = rounded.weighedFactor >= 1 ? rounded : scaleWith(Math.floor);
  return foods.map((food, index) => {
    const eggs = counts[index];
    if (typeof eggs === "number") return { ...food, quantityText: `${eggs} huevos` };
    return food.grams === undefined ? food : { ...food, grams: roundGrams(food.grams * weighedFactor, food.grams, kind) };
  });
}

/**
 * Plan del día sin la comida saltada. La proteína y la grasa perdidas pasan a la proteína y la grasa de las comidas
 * de `sharedKeys`; los hidratos, junto con la fruta, la verdura y el postre, pasan a los hidratos. Cada apartado sube
 * en la misma proporción en todas ellas, así ninguna ración baja. La fruta, la verdura y el postre no cambian.
 * La comida saltada y las que no reciben nada conservan sus cantidades originales.
 */
export function compensateSkippedMeal(plan: DietPlan, skippedKey: string | null, sharedKeys: readonly string[]): DietPlan {
  const skipped = plan.meals.find((meal) => meal.key === skippedKey);
  const others = plan.meals.filter((meal) => meal !== skipped && sharedKeys.includes(meal.key));
  if (!skipped || others.length === 0) return plan;
  const factor = (kind: FoodCategoryKind, lostKcal: number) =>
    1 + lostKcal / others.reduce((sum, meal) => sum + kindKcal(meal, kind), 0);
  const factors: Partial<Record<FoodCategoryKind, number>> = {
    protein: factor("protein", kindKcal(skipped, "protein")),
    fat: factor("fat", kindKcal(skipped, "fat")),
    carbohydrate: factor(
      "carbohydrate",
      kindKcal(skipped, "carbohydrate") + kindKcal(skipped, "fruitVegetable") + dessertKcal(plan, skipped.key),
    ),
  };
  return {
    ...plan,
    meals: plan.meals.map((meal) =>
      !others.includes(meal)
        ? meal
        : {
            ...meal,
            categories: meal.categories.map((category) => {
              const scale = factors[category.kind];
              if (scale === undefined) return category;
              return { ...category, alternatives: category.alternatives.map((foods) => scaleAlternative(foods, scale, category.kind)) };
            }),
          },
    ),
  };
}

/** Comidas que quedan a esta hora (la de ahora incluida), sin contar la que se salta. */
export function remainingMeals(plan: DietPlan, skippedKey: string, now: Date): string[] {
  const keys = plan.meals.map((meal) => meal.key);
  return keys.slice(Math.max(0, keys.indexOf(mealKeyForTime(now)))).filter((key) => key !== skippedKey);
}
