import { describe, expect, it } from "vitest";
import { dietForProfile, type FoodSeed } from "../src/domain/catalog";
import { compensateSkippedMeal, mealKcal, remainingMeals } from "../src/domain/compensation";

const plan = dietForProfile("carlos");
const meals = plan.meals.map((meal) => meal.key);
const total = (keys: string[], diet = plan) => keys.reduce((sum, key) => sum + mealKcal(diet, key), 0);
const foods = (diet: typeof plan, mealKey: string, kind: string): FoodSeed[][] =>
  diet.meals.find((meal) => meal.key === mealKey)!.categories.find((category) => category.kind === kind)!.alternatives;

describe("comida saltada", () => {
  it("el día completo ronda las 2.700 kcal del plan", () => {
    expect(total(meals)).toBeGreaterThan(2500);
    expect(total(meals)).toBeLessThan(2900);
  });

  it("sin comida saltada, o sin comidas que queden, el plan no cambia", () => {
    expect(compensateSkippedMeal(plan, null, meals)).toBe(plan);
    expect(compensateSkippedMeal(plan, "otra", meals)).toBe(plan);
  });

  it.each(meals)("sin %s, las demás comidas suman las calorías del día", (skipped) => {
    const others = meals.filter((key) => key !== skipped);
    const adjusted = compensateSkippedMeal(plan, skipped, others);
    const day = total(meals);
    expect(Math.abs(total(others, adjusted) - day) / day).toBeLessThan(0.02);
    // La saltada conserva sus cantidades y en las demás ninguna ración baja.
    expect(adjusted.meals.find((meal) => meal.key === skipped)).toEqual(plan.meals.find((meal) => meal.key === skipped));
    for (const key of others) {
      expect(foods(adjusted, key, "fruitVegetable")).toEqual(foods(plan, key, "fruitVegetable"));
      for (const kind of ["protein", "carbohydrate", "fat"]) {
        const before = foods(plan, key, kind).flat();
        foods(adjusted, key, kind).flat().forEach((food, index) => {
          expect(food.grams ?? 0, `${key} ${food.food}`).toBeGreaterThanOrEqual(before[index]!.grams ?? 0);
        });
      }
    }
  });

  it("solo cuentan las comidas que quedan a esa hora", () => {
    const at = (hour: number, skipped: string) => remainingMeals(plan, skipped, new Date(2026, 9, 26, hour));
    expect(at(9, "comida")).toEqual(["desayuno", "merienda", "cena"]);
    expect(at(13, "comida")).toEqual(["merienda", "cena"]);
    expect(at(17, "merienda")).toEqual(["cena"]);
    expect(at(17, "comida")).toEqual(["merienda", "cena"]);
    expect(at(22, "cena")).toEqual([]);
  });

  it("las comidas ya pasadas no cambian y las que quedan reciben todas las calorías", () => {
    const adjusted = compensateSkippedMeal(plan, "comida", ["merienda", "cena"]);
    expect(adjusted.meals[0]).toEqual(plan.meals[0]);
    const expected = total(["comida", "merienda", "cena"]);
    expect(Math.abs(total(["merienda", "cena"], adjusted) - expected) / expected).toBeLessThan(0.02);
    expect(compensateSkippedMeal(plan, "cena", [])).toBe(plan);
  });

  it("los huevos van enteros", () => {
    for (const skipped of ["comida", "merienda", "cena"]) {
      expect(foods(compensateSkippedMeal(plan, skipped, meals), "desayuno", "protein")[0]![0]!.quantityText).toMatch(/^[23] huevos$/);
    }
  });
});
