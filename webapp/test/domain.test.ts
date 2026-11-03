import { describe, expect, it } from "vitest";
import { DESSERT_FRUIT_SWAPS, DIET, dessertComponents, dietForProfile, exerciseTips, foodEmoji, inSeason, seasonalAlternatives, supplementsForMeal, TRAINING, weekPlan, workoutByKey } from "../src/domain/catalog";
import { formatLongDay, isoWeek, weekLabel } from "../src/domain/dates";
import { buildSchedule } from "../src/domain/schedule";
import { isWeighInTime } from "../src/domain/weighing";
import { parseDecimal, parseInteger, toKilograms } from "../src/domain/numbers";
import { cookedWeightLabel, dietAlternatives, householdApproximation, householdLabel, mealKeyForTime, suggestedWorkoutKey, targetSummary } from "../src/domain/planning";
import {
  bestEstimatedOneRepMax,
  bestWeightForMovement,
  estimatedOneRepMax,
  movements,
  seals,
  sessionVolumes,
  strengthSeries,
  volume,
  weeklyTotalVolume,
  weeklyVolume,
  weeklyBodyMetrics,
  type ProgressRecord,
} from "../src/domain/progress";
import {
  validateBodyFat,
  validateBodyWeight,
  validateBodyWeightChange,
  validateLiftedWeight,
  validateReps,
  validateSealEquivalent,
  validateWeightIncrease,
} from "../src/domain/validation";

describe("fechas", () => {
  it("número de semana del año (ISO)", () => {
    expect(isoWeek(new Date(2026, 9, 26))).toBe(44);
    expect(isoWeek(new Date(2026, 0, 1))).toBe(1);
    expect(isoWeek(new Date(2027, 0, 1))).toBe(53);
    expect(isoWeek(new Date(2025, 11, 29))).toBe(1);
  });

  it("etiqueta de semana: «S44 - 2026», con el año de la semana", () => {
    expect(weekLabel(new Date(2026, 9, 28))).toBe("S44 - 2026");
    expect(weekLabel(new Date(2025, 11, 29))).toBe("S1 - 2026");
  });

  it("formato largo sin hora: «miércoles 28 octubre»", () => {
    expect(formatLongDay(new Date(2026, 9, 28, 21, 46))).toBe("miércoles 28 octubre");
  });
});

describe("entrada numérica y validación", () => {
  it("acepta coma y punto con hasta dos decimales", () => {
    expect(parseDecimal("82,5")).toBe(82.5);
    expect(parseDecimal("82.25")).toBe(82.25);
    expect(parseDecimal(" 100 ")).toBe(100);
    expect(parseDecimal("82,")).toBe(82);
  });

  it("rechaza textos que no son números válidos", () => {
    for (const text of ["", "abc", "1,2,3", "82,555", "-5", "12345"]) {
      expect(parseDecimal(text)).toBeNull();
    }
    expect(parseInteger("12")).toBe(12);
    expect(parseInteger("1,5")).toBeNull();
  });

  it("aplica los rangos del dominio", () => {
    expect(() => validateLiftedWeight(0)).not.toThrow();
    expect(() => validateLiftedWeight(1000)).not.toThrow();
    expect(() => validateLiftedWeight(1000.01)).toThrow();
    expect(() => validateReps(100)).not.toThrow();
    expect(() => validateReps(101)).toThrow();
    expect(() => validateBodyWeight(70)).not.toThrow();
    expect(() => validateBodyWeight(90)).not.toThrow();
    expect(() => validateBodyWeight(69.9)).toThrow();
    expect(() => validateBodyWeight(90.1)).toThrow();
    expect(() => validateBodyWeightChange(84, 80, 1)).not.toThrow();
    expect(() => validateBodyWeightChange(75.9, 80, 1)).toThrow();
    expect(() => validateBodyWeightChange(88, 80, 2)).not.toThrow();
    expect(() => validateBodyFat(null)).not.toThrow();
    expect(() => validateBodyFat(75.5)).toThrow();
    expect(() => validateSealEquivalent(0)).toThrow();
  });

  it("convierte libras a kilogramos", () => {
    expect(toKilograms(100, "lb")).toBe(45.359);
    expect(toKilograms(80, "kg")).toBe(80);
  });
});

describe("métricas de progreso", () => {
  const sample = (weightKg: number, reps: number, isRestPause = false) => ({ weightKg, reps, isRestPause });

  it("volumen = Σ peso × reps", () => {
    expect(volume([sample(80, 10), sample(82.5, 8)])).toBe(1460);
  });

  it("e1RM de Epley como estimación", () => {
    expect(estimatedOneRepMax(100, 10)).toBe(133.33);
    expect(estimatedOneRepMax(100, 1)).toBe(103.33);
    expect(estimatedOneRepMax(100, 0)).toBeNull();
    expect(bestEstimatedOneRepMax([sample(60, 10), sample(60, 20, true)])).toBe(80);
  });

  it("focas con dos decimales y equivalencia configurable", () => {
    expect(seals(82, 100)).toBe(0.82);
    expect(seals(100, 300)).toBe(0.33);
    expect(seals(80, 0)).toBeNull();
  });

  it("no mezcla movimientos ni la alternativa por dolor", () => {
    const date = new Date(2026, 9, 27);
    const base = { sessionId: "s1", sessionDate: date, isRestPause: false };
    const records: ProgressRecord[] = [
      { ...base, movementKey: "press", exerciseName: "Press", muscleGroup: "pecho", weightKg: 100, reps: 5, usedAlternative: false },
      { ...base, movementKey: "curl", exerciseName: "Curl", muscleGroup: "biceps", weightKg: 30, reps: 12, usedAlternative: false },
      { ...base, movementKey: "press", exerciseName: "Press", muscleGroup: "pecho", weightKg: 200, reps: 5, usedAlternative: true },
    ];
    expect(strengthSeries(records, "press")).toEqual([{ date, value: estimatedOneRepMax(100, 5) }]);
    expect(bestWeightForMovement(records, "press")).toBe(100);
    expect(sessionVolumes(records)[0]?.value).toBe(1860);
    expect(weeklyVolume(records, "pecho").map((point) => point.value)).toEqual([1500]);
    expect(movements(records).map((movement) => movement.key)).toEqual(["curl", "press"]);
  });
});

describe("equivalencias domésticas", () => {
  it("solo con conversión definida y siempre aproximadas", () => {
    expect(householdApproximation(10, 13.5, 4.5)).toEqual({ amount: 2.2, unit: "teaspoon" });
    expect(householdApproximation(20, 16, 5)).toEqual({ amount: 1.3, unit: "tablespoon" });
    const salt = householdApproximation(3, undefined, 6);
    expect(salt).toEqual({ amount: 0.5, unit: "teaspoon" });
    expect(householdLabel(salt!)).toBe("≈ 0,5 cdta");
    expect(householdApproximation(150, undefined, undefined)).toBeNull();
  });
});

describe("recomendación circular", () => {
  const days = [1, 2, 3, 4].map((dayIndex) => ({ key: `d${dayIndex}`, dayIndex }));

  it("sin sesiones sugiere el día 1 y después sigue el ciclo 1→2→3→4→1", () => {
    expect(suggestedWorkoutKey(days, null)).toBe("d1");
    expect(suggestedWorkoutKey(days, "d1")).toBe("d2");
    expect(suggestedWorkoutKey(days, "d3")).toBe("d4");
    expect(suggestedWorkoutKey(days, "d4")).toBe("d1");
    expect(suggestedWorkoutKey(days, "desconocido")).toBe("d1");
  });
});

describe("planes transcritos", () => {
  it("semana completa del PDF: 4 días de entrenamiento y 3 de descanso", () => {
    const week = weekPlan();
    expect(week.map((day) => `${day.name}:${day.workout?.name ?? "descanso"}`)).toEqual([
      "Lunes:PUSH",
      "Martes:PULL",
      "Miércoles:descanso",
      "Jueves:PIERNA",
      "Viernes:TORSO",
      "Sábado:descanso",
      "Domingo:descanso",
    ]);
    expect(week.map((day) => day.weekday)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(week[2]?.activity).toEqual([
      "NEAT 10.000 pasos · ≈ 100 min caminando",
      "Cardio LISS (100–120 ppm) · 15 min",
      "Abdominales · 3 ejercicios de crunch",
    ]);
    expect(week[0]?.activity).toEqual(["NEAT 10.000 pasos"]);
  });

  it("cuatro días con 8, 7, 8 y 8 ejercicios", () => {
    expect(TRAINING.workouts.map((workout) => workout.name)).toEqual(["PUSH", "PULL", "PIERNA", "TORSO"]);
    expect(TRAINING.workouts.map((workout) => workout.exercises.length)).toEqual([8, 7, 8, 8]);
  });

  it("series clave del PDF", () => {
    const summary = (day: string, name: string) =>
      targetSummary(workoutByKey(day)?.exercises.find((exercise) => exercise.name === name)?.targets ?? []);
    expect(summary("d1", "Press inclinado MC")).toBe("1×7–9 · 2×10–12");
    expect(summary("d1", "Contractora")).toBe("2×10–12 · 1 rest-pause");
    expect(summary("d2", "Remo Gironda agarre ancho")).toBe("2×10–12 · 1×12–15");
    expect(summary("d3", "Sentadilla búlgara")).toBe("1×7–9 · 2×9–12");
    expect(summary("d4", "Cruces de polea sentado")).toBe("3×12–15");
    const press = workoutByKey("d1")?.exercises.find((exercise) => exercise.name === "Press plano MP");
    expect(press?.painAlternative).toBe("Press plano máquina");
  });

  it("el plan base conserva las cuatro comidas con las cantidades originales", () => {
    expect(DIET.meals.map((meal) => meal.name)).toEqual(["DESAYUNO", "COMIDA", "MERIENDA", "CENA"]);
    const texts = (mealIndex: number, kind: string) =>
      dietAlternatives(DIET.meals[mealIndex]?.categories.find((category) => category.kind === kind)?.alternatives ?? []).map(
        (alternative) => alternative.text.replace(/\u00a0/g, " "),
      );
    expect(texts(0, "protein")).toEqual([
      "2 huevos + Claras · 100 g",
      "Vegan protein / whey protein · 25 g",
      "Queso fresco batido 0 % / yogur griego light · 250 g",
    ]);
    expect(texts(1, "carbohydrate")).toEqual(["Patata o boniato · 300 g", "Arroz o pasta · 75 g", "Ñoquis · 150 g"]);
    expect(texts(2, "protein").at(-1)).toBe("Pavo / jamón York · 90 g");
    expect(texts(3, "fat")).toEqual(["AOVE · 10 g", "Aguacate · 70 g"]);
  });

  it.each([
    ["carlos", [[80, 80, 100], [500, 125, 250], [90, 90, 120], [500, 125]]],
    ["cristian", [[90, 90, 120], [550, 140, 280], [90, 90, 120], [550, 140]]],
  ] as const)("%s recibe sus propias raciones, sin reducir ninguna proteína", (profileId, carbGrams) => {
    const plan = dietForProfile(profileId);
    expect(plan.dessertMealKeys).toEqual(["cena"]);
    expect(DIET.dessertMealKeys ?? ["comida", "cena"]).toEqual(["comida", "cena"]);
    for (const [index, meal] of plan.meals.entries()) {
      expect(meal.categories.find((category) => category.kind === "carbohydrate")!.alternatives.flat().map((food) => food.grams))
        .toEqual(carbGrams[index]);
      for (const category of meal.categories) {
        const original = DIET.meals[index]!.categories.find((item) => item.key === category.key)!;
        if (category.kind === "protein") {
          const proteinGrams = category.alternatives.flat().map((food) => food.grams);
          if (meal.key === "comida" || meal.key === "cena") expect(proteinGrams).toEqual([180, 150, 150]);
          else expect(category).toEqual(original);
          category.alternatives.flat().forEach((food, i) => {
            const before = original.alternatives.flat()[i]!;
            if (before.grams !== undefined) expect(food.grams).toBeGreaterThanOrEqual(before.grams);
          });
        } else if (category.kind !== "carbohydrate") expect(category).toEqual(original);
      }
    }
    expect(plan.notes).toEqual(DIET.notes);
    expect(dessertComponents(plan)).toEqual(dessertComponents(DIET));
  });
});

describe("semana dinámica", () => {
  const pattern = weekPlan().map((day) => day.workout?.key ?? null);
  const [push, pull, , leg, torso] = pattern as string[];
  // 26 octubre 2026 es lunes. La lista son los 2 días anteriores, hoy y los 4 siguientes.
  const day = (date: number) => new Date(2026, 9, date, 10);
  const done = (date: number, workoutKey: string) => ({ sessionId: `s${date}`, workoutKey, date: day(date) });
  const keys = (today: number, completed: ReturnType<typeof done>[]) =>
    buildSchedule(day(today), pattern, completed).map((item) => item.workoutKey);

  it("hoy va en tercera posición, tras los dos días anteriores", () => {
    const schedule = buildSchedule(day(28), pattern, []);
    expect(schedule.map((item) => item.date.getDate())).toEqual([26, 27, 28, 29, 30, 31, 1]);
    expect(schedule.map((item) => item.status)).toEqual(["past", "past", "today", "planned", "planned", "planned", "planned"]);
  });

  it("sin historial el Día 1 empieza hoy, sea lunes o miércoles", () => {
    expect(pattern.filter(Boolean)).toHaveLength(4);
    expect(keys(26, [])).toEqual([null, null, push, pull, null, leg, torso]);
    expect(keys(28, [])).toEqual([null, null, push, pull, null, leg, torso]);
  });

  it("hacer PIERNA en un día de descanso reorganiza los días siguientes", () => {
    const schedule = buildSchedule(day(28), pattern, [done(26, push!), done(27, pull!), done(28, leg!)]);
    expect(schedule.map((item) => item.status)).toEqual(["done", "done", "done", "planned", "planned", "planned", "planned"]);
    expect(schedule.map((item) => item.workoutKey)).toEqual([push, pull, leg, torso, null, null, push]);
    expect(schedule[2]?.sessionId).toBe("s28");
  });

  it("un entrenamiento que no se hizo sigue pendiente y pasa a hoy", () => {
    expect(keys(29, [done(26, push!)])).toEqual([null, push, pull, null, leg, torso, null]);
  });

  it("los días anteriores sin sesión muestran lo que precede a hoy en el ciclo", () => {
    // PULL hecho el domingo; hoy miércoles toca PIERNA: lunes PULL, martes DESCANSO.
    expect(keys(28, [done(25, pull!)])).toEqual([pull, null, leg, torso, null, null, push]);
  });

  it("hoy respeta el descanso después de PULL", () => {
    expect(keys(28, [done(26, push!), done(27, pull!)])).toEqual([push, pull, null, leg, torso, null, null]);
  });

  it("PIERNA y TORSO van seguidos de dos descansos, PUSH, PULL y descanso", () => {
    expect(keys(30, [done(28, leg!), done(29, torso!)])).toEqual([leg, torso, null, null, push, pull, null]);
  });

  it("los dos descansos transcurren antes de dejar PUSH pendiente, aunque no se abra la app", () => {
    const completed = [done(28, leg!), done(29, torso!)];
    expect(keys(31, completed).slice(2)).toEqual([null, push, pull, null, leg]);
    expect(keys(32, completed).slice(2)).toEqual([push, pull, null, leg, torso]);
    expect(keys(35, completed).slice(2)).toEqual([push, pull, null, leg, torso]);
  });

  it("adelantar PUSH al segundo descanso desplaza el resto desde el entrenamiento en curso", () => {
    const schedule = buildSchedule(day(31), pattern, [done(28, leg!), done(29, torso!)], push!);
    expect(schedule.map((item) => item.workoutKey)).toEqual([torso, null, push, pull, null, leg, torso]);
    expect(schedule[2]?.status).toBe("today");
  });

  it("terminar el PUSH adelantado conserva el nuevo orden al día siguiente", () => {
    const completed = [done(28, leg!), done(29, torso!), done(31, push!)];
    expect(keys(31, completed)).toEqual([torso, null, push, pull, null, leg, torso]);
    expect(keys(32, completed)).toEqual([null, push, pull, null, leg, torso, null]);
  });

  it("el entrenamiento EN CURSO pasa a hoy y el resto sigue desde él", () => {
    const schedule = buildSchedule(day(28), pattern, [done(26, push!), done(27, pull!)], torso!);
    expect(schedule.map((item) => item.workoutKey)).toEqual([push, pull, torso, null, null, push, pull]);
    expect(schedule[2]?.status).toBe("today");
  });
});

describe("comida según la hora", () => {
  const at = (hour: number, minute = 0) => mealKeyForTime(new Date(2026, 9, 28, hour, minute));
  it("desayuno de 0 a 12, comida a 16, merienda a 19 y cena hasta medianoche", () => {
    expect([at(0), at(11, 59), at(12), at(15, 59), at(16), at(18, 59), at(19), at(23, 59)]).toEqual([
      "desayuno",
      "desayuno",
      "comida",
      "comida",
      "merienda",
      "merienda",
      "cena",
      "cena",
    ]);
  });
});

describe("añadidos al plan de comida", () => {
  const fruit = (mealIndex: number) =>
    dietAlternatives(DIET.meals[mealIndex]?.categories.find((category) => category.kind === "fruitVegetable")?.alternatives ?? []);

  it("las frutas del postre también son opciones en desayuno y merienda", () => {
    for (const mealIndex of [0, 2]) {
      const texts = fruit(mealIndex).map((alternative) => alternative.text);
      for (const swap of DESSERT_FRUIT_SWAPS) {
        expect(texts.some((text) => text.toLowerCase().includes(swap.food.split(" ")[0]!.toLowerCase())), swap.food).toBe(true);
      }
    }
  });

  it("sandía y melón solo de junio a septiembre", () => {
    expect(inSeason("Sandía o melón", new Date(2026, 4, 31))).toBe(false);
    expect(inSeason("Sandía o melón", new Date(2026, 5, 1))).toBe(true);
    expect(inSeason("Sandía o melón", new Date(2026, 8, 30))).toBe(true);
    expect(inSeason("Sandía o melón", new Date(2026, 9, 1))).toBe(false);
    expect(inSeason("Kiwi", new Date(2026, 9, 1))).toBe(true);
    const breakfast = DIET.meals[0]!.categories.find((category) => category.kind === "fruitVegetable")!.alternatives;
    expect(seasonalAlternatives(breakfast, new Date(2026, 9, 28)).length).toBe(breakfast.length - 1);
  });

  it("la verdura de hoja verde muestra opciones en comida y cena", () => {
    for (const mealIndex of [1, 3]) {
      expect(fruit(mealIndex)[0]?.details).toEqual(["Pimiento, acelga, espinaca, calabacín..."]);
    }
  });
});

describe("postre", () => {
  it("separa los componentes del plan sin repetir «Postre»", () => {
    expect(dessertComponents()).toEqual([
      { food: "Kéfir", grams: 150 },
      { food: "Frutos rojos", grams: 70 },
      { food: "Frutos secos", grams: 10 },
    ]);
  });

  it("los cambios de fruta aportan unos 5 g de hidratos como los 70 g de frutos rojos", () => {
    // Hidratos disponibles (sin fibra) por 100 g, tablas españolas aproximadas.
    const carbsPer100: Record<string, number> = {
      Kiwi: 12,
      "Sandía o melón": 7.5,
      "Manzana o pera": 11.5,
      Plátano: 20,
    };
    const target = (70 * 7) / 100;
    for (const swap of DESSERT_FRUIT_SWAPS) {
      const carbs = (swap.grams * carbsPer100[swap.food]!) / 100;
      expect(Math.abs(carbs - target), swap.food).toBeLessThanOrEqual(0.5);
    }
  });
});

describe("fruta de desayuno y merienda", () => {
  it("cada fruta lleva peso y medida, y aporta ≈ 10 g de hidratos como media manzana", () => {
    const carbsPer100: Record<string, number> = { "Manzana o pera": 11.5, Kiwi: 12, Plátano: 20, "Sandía o melón": 7.5 };
    const options = DIET.meals[0]!.categories.find((category) => category.kind === "fruitVegetable")!.alternatives.flat();
    for (const food of options.filter((item) => item.food in carbsPer100)) {
      expect(food.portion, food.food).toBeTruthy();
      expect(Math.abs((food.grams! * carbsPer100[food.food]!) / 100 - 10), food.food).toBeLessThanOrEqual(1.1);
    }
  });
});

describe("total semanal", () => {
  const record = (date: Date, weightKg: number, reps: number) => ({
    sessionId: date.toISOString(),
    sessionDate: date,
    movementKey: "m",
    exerciseName: "E",
    muscleGroup: "pecho" as const,
    weightKg,
    reps,
    isRestPause: false,
    usedAlternative: false,
  });

  it("suma peso × reps por semana, rellena con 0 y empieza en la primera semana con datos", () => {
    const today = new Date(2026, 9, 28, 10);
    const points = weeklyTotalVolume(
      [record(new Date(2026, 9, 13, 18), 100, 10), record(new Date(2026, 9, 15, 18), 50, 10), record(new Date(2026, 9, 27, 18), 80, 5)],
      today,
      12,
    );
    expect(points.map((point) => point.value)).toEqual([1500, 0, 400]);
    expect(points.at(-1)?.date.getDate()).toBe(26);
  });

  it("sin entrenamientos no hay puntos", () => {
    expect(weeklyTotalVolume([], new Date(2026, 9, 28), 12)).toEqual([]);
  });
});

describe("media semanal del peso corporal", () => {
  it.each([[6, 59, false], [7, 0, true], [11, 59, true], [12, 0, false], [18, 0, false]] as const)(
    "horario de pesaje a las %s:%s", (hour, minute, allowed) => {
      expect(isWeighInTime(new Date(2026, 9, 31, hour, minute))).toBe(allowed);
    },
  );
  it("agrupa de lunes a domingo incluso al cambiar de año y no inventa pesajes ni grasa", () => {
    const metric = (day: string, weightKg: number, bodyFatPercent: number | null = null) => ({
      id: day, profileId: "carlos" as const, day, weightKg, bodyFatPercent,
      measuredAt: `${day}T08:00:00.000Z`, updatedAt: `${day}T08:00:00.000Z`,
    });
    expect(weeklyBodyMetrics([])).toEqual([]);
    expect(weeklyBodyMetrics([
      metric("2026-12-27", 70),
      metric("2026-12-28", 72, 18),
      metric("2027-01-03", 74, 20),
      metric("2027-01-04", 76),
    ])).toEqual([
      { week: "2026-12-21", weightKg: 70, bodyFatPercent: null, count: 1 },
      { week: "2026-12-28", weightKg: 73, bodyFatPercent: 19, count: 2 },
      { week: "2027-01-04", weightKg: 76, bodyFatPercent: null, count: 1 },
    ]);
  });
});

describe("crudo y cocinado", () => {
  const plain = (text: string | null) => text?.replace(/ /g, " ") ?? null;

  it("el peso cocinado va en pequeño junto al crudo, sin «En crudo»", () => {
    expect(plain(cookedWeightLabel({ food: "Pechuga / Merluza", grams: 180 }))).toBe("cocinado 135 g");
    expect(plain(cookedWeightLabel({ food: "Arroz o pasta", grams: 125 }))).toBe("cocinado 375/315 g");
    expect(plain(cookedWeightLabel({ food: "Legumbres", grams: 150 }))).toBe("crudo 60 g");
    expect(cookedWeightLabel({ food: "Avena", grams: 60 })).toBeNull();
    const carbs = dietAlternatives(DIET.meals[1]!.categories.find((category) => category.kind === "carbohydrate")!.alternatives);
    expect(plain(carbs[1]!.portion)).toBe("cocinado 225/190 g");
  });
});

describe("nombres de alimentos", () => {
  it("proteínas con nombres concretos y cereales con su propio emoji", () => {
    const protein = dietAlternatives(DIET.meals[1]!.categories.find((category) => category.kind === "protein")!.alternatives).map(
      // La app usa espacios no separables entre el nombre y los gramos.
      (alternative) => alternative.text.replace(/ /g, " "),
    );
    expect(protein).toEqual(["Pechuga / Merluza · 150 g", "Ternera / Cerdo / Salmón · 120 g", "Legumbres · 150 g"]);
    expect(foodEmoji("Cereales")).toBe("🌾");
    expect(foodEmoji("Avena")).toBe("🥣");
    expect(foodEmoji("Pechuga / Merluza")).toBe("🍗");
    expect(foodEmoji("Ternera / Cerdo / Salmón")).toBe("🥩");
  });
});

describe("sesión", () => {
  it("el peso no sube más de un 15 % sobre el máximo de la sesión anterior", () => {
    expect(() => validateWeightIncrease(92, [80, 75])).not.toThrow();
    expect(() => validateWeightIncrease(92.5, [80, 75])).toThrow("Máximo +15 % sobre la sesión anterior: 92 kg.");
    expect(() => validateWeightIncrease(500, [])).not.toThrow();
  });

  it("todos los ejercicios tienen claves de técnica para la «i»", () => {
    for (const workout of TRAINING.workouts) {
      for (const exercise of workout.exercises) {
        expect(exerciseTips(exercise.key).length, exercise.key).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe("suplementación", () => {
  it("cada comida muestra solo su toma, sin título, y post entreno en todas; sin tomas vacías ni agua intraentreno", () => {
    const rows = (meal: string) => supplementsForMeal(meal).map((note) => `${note.title}: ${note.value}`);
    expect(rows("desayuno")).toEqual([": 1 g omega 3 + 4000 UI vit D", "Post entreno: 5 g creatina"]);
    expect(rows("comida")).toEqual([": 1 g omega 3", "Post entreno: 5 g creatina"]);
    expect(rows("merienda")).toEqual(["Post entreno: 5 g creatina"]);
    expect(rows("cena")).toEqual([": 1 g omega 3", "Post entreno: 5 g creatina"]);
  });
});
