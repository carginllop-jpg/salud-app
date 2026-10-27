// Planes de entrenamiento y dieta. Se leen de las mismas semillas que la app nativa,
// así el contenido transcrito de los PDF es idéntico en ambas.
import trainingJson from "../../../HealthTracker/Resources/Seed/training.json";
import dietJson from "../../../HealthTracker/Resources/Seed/diet.json";
import type { IntensityMethod, MuscleGroup, Profile, SetType } from "./types";

export const PROFILES: readonly Profile[] = [
  { id: "cristian", name: "CRISTIAN", emoji: "🐀" },
  { id: "carlos", name: "CARLOS", emoji: "🦭" },
];

export const MUSCLE_GROUPS: readonly MuscleGroup[] = [
  "pecho",
  "espalda",
  "hombro",
  "biceps",
  "triceps",
  "cuadriceps",
  "femoral",
  "aductores",
  "gemelos",
];

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup, string> = {
  pecho: "Pecho",
  espalda: "Espalda",
  hombro: "Hombro",
  biceps: "Bíceps",
  triceps: "Tríceps",
  cuadriceps: "Cuádriceps",
  femoral: "Femoral",
  aductores: "Aductores",
  gemelos: "Gemelos",
};

export const INTENSITY_LABELS: Record<IntensityMethod, string> = {
  restPause: "REST-PAUSE",
  partialsAtFailure: "PARCIALES AL FALLO",
  stretchPartialsAtFailure: "PARCIALES EN ESTIRAMIENTO",
  failure: "RIR 0",
};

// ---- Entrenamiento ----

interface TrainingNoteSeed {
  key: string;
  title: string;
  body?: string;
  value?: string;
  note?: string;
}

interface TrainingSeed {
  seedVersion: number;
  planKey: string;
  generalRules: TrainingNoteSeed[];
  methods: { key: string; title: string; steps: string[] }[];
  activity: TrainingNoteSeed[];
  weeklySchedule: TrainingNoteSeed[];
  workouts: {
    key: string;
    dayIndex: number;
    name: string;
    exercises: {
      key: string;
      movementKey: string;
      name: string;
      muscleGroup: string;
      intensityMethod?: string;
      notes?: string;
      painAlternative?: string;
      sets: { count: number; repsMin?: number; repsMax?: number; type?: string; targetRIR?: number }[];
    }[];
  }[];
}

export interface SetTarget {
  setNumber: number;
  repsMin: number | null;
  repsMax: number | null;
  type: SetType;
  targetRIR: number | null;
}

export interface ExerciseTemplate {
  key: string;
  movementKey: string;
  workoutKey: string;
  order: number;
  name: string;
  muscleGroup: MuscleGroup;
  intensityMethod: IntensityMethod | null;
  notes: string | null;
  painAlternative: string | null;
  targets: SetTarget[];
}

export interface WorkoutTemplate {
  key: string;
  dayIndex: number;
  name: string;
  title: string;
  exercises: ExerciseTemplate[];
}

export interface PlanNote {
  key: string;
  title: string;
  value: string | null;
  body: string | null;
}

export interface TrainingPlan {
  seedVersion: number;
  workouts: WorkoutTemplate[];
  rules: PlanNote[];
  methods: { key: string; title: string; steps: string[] }[];
  activity: PlanNote[];
  weeklySchedule: PlanNote[];
}

const INTENSITY_METHODS: readonly string[] = ["restPause", "partialsAtFailure", "stretchPartialsAtFailure", "failure"];

function note(seed: TrainingNoteSeed): PlanNote {
  return { key: seed.key, title: seed.title, value: seed.value ?? null, body: seed.note ?? seed.body ?? null };
}

export function buildTrainingPlan(seed: TrainingSeed): TrainingPlan {
  const workouts = [...seed.workouts]
    .sort((a, b) => a.dayIndex - b.dayIndex)
    .map((workout) => ({
      key: workout.key,
      dayIndex: workout.dayIndex,
      name: workout.name,
      title: `Día ${workout.dayIndex} — ${workout.name}`,
      exercises: workout.exercises.map((exercise, order): ExerciseTemplate => {
        if (!(MUSCLE_GROUPS as readonly string[]).includes(exercise.muscleGroup)) {
          throw new Error(`Grupo muscular desconocido en la semilla: ${exercise.muscleGroup}`);
        }
        if (exercise.intensityMethod && !INTENSITY_METHODS.includes(exercise.intensityMethod)) {
          throw new Error(`Método de intensidad desconocido en la semilla: ${exercise.intensityMethod}`);
        }
        const targets: SetTarget[] = [];
        for (const group of exercise.sets) {
          const type: SetType = group.type === "restPause" ? "restPause" : "straight";
          for (let index = 0; index < group.count; index++) {
            targets.push({
              setNumber: targets.length + 1,
              repsMin: group.repsMin ?? null,
              repsMax: group.repsMax ?? null,
              type,
              targetRIR: group.targetRIR ?? null,
            });
          }
        }
        return {
          key: exercise.key,
          movementKey: exercise.movementKey,
          workoutKey: workout.key,
          order,
          name: exercise.name,
          muscleGroup: exercise.muscleGroup as MuscleGroup,
          intensityMethod: (exercise.intensityMethod ?? null) as IntensityMethod | null,
          notes: exercise.notes ?? null,
          painAlternative: exercise.painAlternative ?? null,
          targets,
        };
      }),
    }));
  return {
    seedVersion: seed.seedVersion,
    workouts,
    rules: seed.generalRules.map(note),
    methods: seed.methods,
    activity: seed.activity.map(note),
    weeklySchedule: seed.weeklySchedule.map(note),
  };
}

export const TRAINING: TrainingPlan = buildTrainingPlan(trainingJson as TrainingSeed);

const exercisesByKey = new Map<string, ExerciseTemplate>(
  TRAINING.workouts.flatMap((workout) => workout.exercises.map((exercise) => [exercise.key, exercise] as const)),
);

export function workoutByKey(key: string): WorkoutTemplate | undefined {
  return TRAINING.workouts.find((workout) => workout.key === key);
}

export function exerciseByKey(key: string): ExerciseTemplate | undefined {
  return exercisesByKey.get(key);
}

// ---- Dieta ----

export interface FoodSeed {
  food: string;
  grams?: number;
  quantityText?: string;
  condition?: string;
  note?: string;
  gramsPerTablespoon?: number;
  gramsPerTeaspoon?: number;
}

export type FoodCategoryKind = "fruitVegetable" | "protein" | "carbohydrate" | "fat";

export interface MealSeed {
  key: string;
  mealType: string;
  name: string;
  sourceLabel: string;
  categories: { key: string; kind: FoodCategoryKind; alternatives: FoodSeed[][] }[];
}

export interface DietNoteSeed {
  key: string;
  section: string;
  title: string;
  value?: string;
  body?: string;
  grams?: number;
  gramsPerTablespoon?: number;
  gramsPerTeaspoon?: number;
}

export interface DietPlan {
  seedVersion: number;
  disclaimer: string;
  meals: MealSeed[];
  notes: DietNoteSeed[];
}

export const DIET: DietPlan = dietJson as DietPlan;

export const FOOD_CATEGORY_LABELS: Record<FoodCategoryKind, string> = {
  fruitVegetable: "Fruta / verdura",
  protein: "Proteína",
  carbohydrate: "Hidratos",
  fat: "Grasa",
};
