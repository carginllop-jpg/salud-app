// Planes de entrenamiento y dieta. Se leen de las mismas semillas que la app nativa,
// así el contenido transcrito de los PDF es idéntico en ambas.
import trainingJson from "../../../HealthTracker/Resources/Seed/training.json";
import dietJson from "../../../HealthTracker/Resources/Seed/diet.json";
import type { IntensityMethod, MuscleGroup, Profile, ProfileId, SetType } from "./types";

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
  "abdomen",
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
  abdomen: "Abdomen",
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

/** Nombres de día en español (el plan original dice LEG). */
const WORKOUT_RENAMES: Record<string, string> = { LEG: "PIERNA" };

/** Correcciones de nombres de ejercicio del plan original. */
const EXERCISE_RENAMES: Record<string, string> = { "Adductor en máquina": "Aductor en máquina", "Prensa vertical": "Prensa en máquina" };

/**
 * Fotos de cómo se hace cada ejercicio: basta con dejar en src/assets/ejercicios un archivo con la clave
 * del ejercicio sin el día (p. ej. `press-inclinado-mc.jpg` para `d1.press-inclinado-mc`).
 * Un mismo archivo sirve para el ejercicio repetido en varios días.
 */
const PHOTO_FILES = import.meta.glob<string>("../assets/ejercicios/*.{jpg,jpeg,png,webp,gif}", {
  eager: true,
  query: "?url",
  import: "default",
});

export function exercisePhoto(exerciseKey: string): string | undefined {
  const slug = exerciseKey.slice(exerciseKey.indexOf(".") + 1);
  const file = Object.keys(PHOTO_FILES).find((path) => path.replace(/^.*\//, "").replace(/\.[^.]+$/, "") === slug);
  return file ? PHOTO_FILES[file] : undefined;
}

/**
 * Claves de técnica de cada ejercicio, que se ven al pulsar la «i». Van por la clave sin el día,
 * como las fotos, así que un ejercicio repetido en varios días comparte recomendaciones.
 */
const EXERCISE_TIPS: Record<string, readonly string[]> = {
  "press-inclinado-mc": [
    "Banco a 30–45°: escápulas juntas y hacia abajo, sin arquear la zona lumbar.",
    "Codos a unos 45° del tronco, nunca abiertos en cruz.",
    "Baja controlado hasta notar el estiramiento del pecho y sube sin chocar las mancuernas.",
  ],
  "press-plano-mp": [
    "Coloca el banco para que la barra baje a la altura del esternón.",
    "Escápulas retraídas y pies firmes en el suelo; glúteos siempre apoyados.",
    "Codos a 45–60°; baja en 2 segundos y empuja sin bloquear los codos de golpe.",
  ],
  "elevaciones-laterales-mc": [
    "Codos ligeramente flexionados y sube hasta la altura de los hombros, no más.",
    "Lleva las mancuernas hacia fuera, no hacia arriba: piensa en alejarlas del cuerpo.",
    "Sin balanceo: si tienes que impulsarte con el tronco, baja el peso.",
  ],
  "contractora": [
    "Ajusta el asiento para que las asas queden a la altura del pecho.",
    "Pecho alto y escápulas pegadas al respaldo durante toda la serie.",
    "Codos un poco flexionados y fijos; aprieta 1 segundo con las manos juntas.",
  ],
  "elevaciones-unilaterales-polea": [
    "Polea baja al lado contrario del brazo que trabaja; el cable cruza por delante.",
    "Sube hasta la altura del hombro con el codo ligeramente flexionado.",
    "Baja lento: la polea mantiene la tensión abajo, aprovéchala.",
  ],
  "press-militar-maquina": [
    "Espalda pegada al respaldo y abdomen firme, sin arquear la zona lumbar.",
    "Asas a la altura de la barbilla al empezar; codos ligeramente por delante del cuerpo.",
    "Sube sin bloquear del todo los codos y baja controlado.",
  ],
  "press-frances-mc": [
    "Codos apuntando al techo y quietos: solo se mueven los antebrazos.",
    "Baja las mancuernas junto a las orejas hasta notar el estiramiento del tríceps.",
    "Extiende sin bloquear de golpe y sin abrir los codos.",
  ],
  "extension-unilateral-polea": [
    "Codo pegado al costado y quieto durante todo el recorrido.",
    "Estira el brazo del todo abajo y aprieta el tríceps 1 segundo.",
    "Sube despacio hasta unos 90°, sin dejar que el codo se vaya hacia delante.",
  ],
  "pull-over-cuerda": [
    "Inclínate un poco hacia delante con la espalda neutra y los brazos casi rectos.",
    "Tira con los dorsales: lleva la cuerda en arco hasta los muslos.",
    "Sube hasta notar el estiramiento sin encoger los hombros.",
  ],
  "remo-en-t": [
    "Espalda neutra y rodillas flexionadas; torso a unos 45°.",
    "Tira llevando los codos hacia atrás y pegados al cuerpo, hacia el ombligo.",
    "Junta las escápulas arriba y baja estirando sin redondear la espalda.",
  ],
  "jalon-bilateral-maquina": [
    "Pecho alto y ligera inclinación atrás; muslos bien sujetos.",
    "Empieza bajando los hombros y luego tira con los codos hacia abajo.",
    "Sube controlado hasta estirar del todo los dorsales.",
  ],
  "remo-dorian-maquina-discos": [
    "Pecho apoyado y espalda neutra; no despegues el torso del soporte.",
    "Tira con los codos hacia la cadera, no hacia los hombros.",
    "Pausa breve arriba juntando las escápulas y baja en 2 segundos.",
  ],
  "remo-gironda-agarre-ancho": [
    "Espalda recta y torso casi vertical; no te balancees para tirar.",
    "Lleva la barra al pecho con los codos abiertos.",
    "Estira los brazos delante sin redondear la zona lumbar.",
  ],
  "curl-bayesian": [
    "De espaldas a la polea, con el brazo estirado por detrás del cuerpo.",
    "Codo fijo en esa posición: solo se mueve el antebrazo.",
    "Sube hasta contraer del todo y baja lento aprovechando el estiramiento.",
  ],
  "curl-biceps-barra": [
    "Codos pegados al cuerpo; no los adelantes al subir.",
    "Sin balanceo: glúteos y abdomen apretados.",
    "Baja en 2 segundos hasta estirar casi del todo el brazo.",
  ],
  "adductor-maquina": [
    "Espalda apoyada en el respaldo y cadera bien atrás en el asiento.",
    "Cierra las piernas con fuerza y aguanta 1 segundo juntas.",
    "Abre despacio hasta un estiramiento cómodo, sin rebotar.",
  ],
  "femoral-sentado": [
    "Rodilla alineada con el eje de la máquina y el muslo bien sujeto.",
    "Flexiona todo lo que puedas, con los pies en flexión (puntas hacia ti).",
    "Vuelve despacio sin dejar caer el peso.",
  ],
  "extension-cuadriceps": [
    "Rodilla alineada con el eje de la máquina y espalda pegada al respaldo.",
    "Extiende hasta casi bloquear y aprieta el cuádriceps 1 segundo.",
    "Baja controlado hasta unos 90°.",
  ],
  "sentadilla-bulgara": [
    "Pie de delante lo bastante adelantado para que el talón no se levante.",
    "Torso ligeramente inclinado y bajada vertical, con la rodilla en línea con el pie.",
    "Empuja con el talón de la pierna de delante; la de atrás solo apoya.",
  ],
  "prensa-vertical": [
    "Zona lumbar y glúteos pegados al respaldo en todo el recorrido.",
    "Pies a la anchura de la cadera, con las rodillas en línea con los pies.",
    "Baja hasta donde no se despegue la cadera y empuja sin bloquear las rodillas.",
  ],
  "femoral-tumbado": [
    "Cadera pegada al banco: que no se levante al subir.",
    "Sube los talones hacia el glúteo y aprieta arriba.",
    "Baja en 2–3 segundos sin dejar que el peso caiga.",
  ],
  "gemelo-sentado": [
    "Almohadilla sobre la parte baja del muslo, cerca de la rodilla.",
    "Baja el talón al máximo y aguanta 1 segundo en estiramiento.",
    "Sube de puntillas del todo; sin rebotes.",
  ],
  "gemelo-de-pie": [
    "Rodillas casi estiradas pero sin bloquear.",
    "Baja el talón al máximo y haz una pausa abajo.",
    "Sube de puntillas del todo, sobre el dedo gordo, y aprieta arriba.",
  ],
  "jalon-inclinado-espalda-alta": [
    "Inclina el torso hacia atrás y mantén el pecho alto.",
    "Tira hacia la parte alta del pecho con los codos abiertos.",
    "Junta las escápulas al final y sube despacio.",
  ],
  "press-inclinado-multipower": [
    "Banco a 30°: la barra debe bajar a la parte alta del pecho.",
    "Escápulas retraídas y sin arquear en exceso la zona lumbar.",
    "Codos a unos 45°; baja controlado y empuja sin bloquear de golpe.",
  ],
  "remo-unilateral-maquina-neutro": [
    "Pecho apoyado y tronco quieto: no gires para ayudarte.",
    "Agarre neutro: tira con el codo pegado al cuerpo hacia la cadera.",
    "Estira del todo delante dejando que la escápula se adelante.",
  ],
  "press-plano-mc": [
    "Escápulas juntas y hacia abajo; pies firmes en el suelo.",
    "Codos a unos 45° del tronco.",
    "Baja hasta notar el estiramiento del pecho y sube juntando las mancuernas sin chocarlas.",
  ],
  "elevaciones-cruzifix": [
    "De pie entre las dos poleas bajas; cada mano coge el cable del lado contrario.",
    "Sube abriendo los brazos en forma de Y hasta la altura de los hombros.",
    "Codos ligeramente flexionados y bajada lenta.",
  ],
  "face-pull": [
    "Polea a la altura de los ojos y cuerda con agarre neutro.",
    "Tira hacia la cara separando las manos, con los codos altos.",
    "Termina rotando: puños hacia arriba y atrás, como un doble bíceps.",
  ],
  "cruces-polea-sentado": [
    "Espalda pegada al respaldo y pecho alto.",
    "Codos ligeramente flexionados y fijos; junta las manos delante del pecho.",
    "Abre despacio hasta notar el estiramiento sin que los hombros se adelanten.",
  ],
};

export function exerciseTips(exerciseKey: string): readonly string[] {
  return EXERCISE_TIPS[exerciseKey.slice(exerciseKey.indexOf(".") + 1)] ?? [];
}

export function buildTrainingPlan(seed: TrainingSeed): TrainingPlan {
  const workouts = [...seed.workouts]
    .sort((a, b) => a.dayIndex - b.dayIndex)
    .map((workout) => ({
      key: workout.key,
      dayIndex: workout.dayIndex,
      name: WORKOUT_RENAMES[workout.name] ?? workout.name,
      title: `Día ${workout.dayIndex} — ${WORKOUT_RENAMES[workout.name] ?? workout.name}`,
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
          name: EXERCISE_RENAMES[exercise.name] ?? exercise.name,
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

export const REST_WORKOUT_KEY = "rest.abs";

/** Rutina complementaria: no forma parte de la rotación de fuerza. */
export const REST_WORKOUT: WorkoutTemplate = {
  key: REST_WORKOUT_KEY, dayIndex: 0, name: "Abdomen", title: "Abdomen y cardio",
  exercises: [
    { key: "rest.crunch-maquina-abdominal", name: "Crunch en máquina abdominal", repsMin: 10, repsMax: 12, notes: "Con carga. Hazlo despacio, redondeando la espalda y sin tirar de los brazos. Como alternativa, crunch con cuerda en polea alta." },
    { key: "rest.crunch-declinado-disco", name: "Crunch declinado con disco", repsMin: 12, repsMax: 15, notes: "Sujeta el disco en el pecho. Controla el movimiento y mantén la tensión todo el tiempo." },
    { key: "rest.crunch-inverso", name: "Crunch inverso en banco inclinado con saco", repsMin: 12, repsMax: 15, notes: "Túmbate con la cabeza en el extremo alto del banco inclinado y sujétate a los agarres. Mantén el saco de peso firme entre las piernas, junto a las rodillas, con las rodillas flexionadas. Acerca las rodillas al pecho elevando ligeramente la pelvis, sin impulso; baja despacio manteniendo el control. Anota solo los kg del saco." },
  ].map((exercise, order): ExerciseTemplate => ({
    key: exercise.key, movementKey: exercise.key, workoutKey: REST_WORKOUT_KEY, order,
    name: exercise.name, muscleGroup: "abdomen", intensityMethod: null, notes: exercise.notes, painAlternative: null,
    targets: Array.from({ length: 3 }, (_, index) => ({
      setNumber: index + 1, repsMin: exercise.repsMin, repsMax: exercise.repsMax, type: "straight", targetRIR: null,
    })),
  })),
};

const exercisesByKey = new Map<string, ExerciseTemplate>(
  [...TRAINING.workouts, REST_WORKOUT].flatMap((workout) => workout.exercises.map((exercise) => [exercise.key, exercise] as const)),
);

export interface WeekDay {
  key: string;
  /** "Lunes"... */
  name: string;
  /** 0 = domingo, como `Date.getDay()`. */
  weekday: number;
  workout: WorkoutTemplate | null;
  /** Actividad del plan para ese tipo de día (NEAT y cardio). */
  activity: string[];
}

function activityValue(plan: TrainingPlan, key: string): string | null {
  return plan.activity.find((item) => item.key === key)?.value ?? null;
}

/** Pasos en días de descanso (elegido por el usuario; el PDF decía 12.000). ~100 pasos por minuto caminando. */
export const REST_DAY_ACTIVITY = "NEAT 10.000 pasos · ≈ 100 min caminando";
/** Abdominales de los días de descanso (añadido del usuario; no está en el plan original). */
const REST_DAY_ABS = "Abdominales · 3 ejercicios de crunch";

/** Semana completa según la distribución del PDF: días de entrenamiento y de descanso. */
export function weekPlan(plan: TrainingPlan = TRAINING): WeekDay[] {
  const trainingSteps = activityValue(plan, "activity.neat-entrenamiento");
  const cardio = plan.activity.find((item) => item.key === "activity.cardio-liss");
  return plan.weeklySchedule.map((day, index) => {
    const match = /Día\s+(\d+)/.exec(day.value ?? "");
    const workout = match ? (plan.workouts.find((w) => w.dayIndex === Number(match[1])) ?? null) : null;
    // El cardio LISS va en los días de descanso (no en los de musculación), junto con los abdominales.
    const activity = workout
      ? [trainingSteps ? `NEAT ${trainingSteps}` : null]
      : [
          REST_DAY_ACTIVITY,
          cardio?.value ? `${cardio.title} · ${cardio.value.replace(/\s+en día de entrenamiento$/, "")}` : null,
          REST_DAY_ABS,
        ];
    return {
      key: day.key,
      name: day.title,
      weekday: (index + 1) % 7,
      workout,
      activity: activity.filter((item): item is string => item !== null),
    };
  });
}

export function workoutByKey(key: string): WorkoutTemplate | undefined {
  return key === REST_WORKOUT_KEY ? REST_WORKOUT : TRAINING.workouts.find((workout) => workout.key === key);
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
  /** Medida casera corta que se muestra en pequeño tras el peso ("½ pieza"). */
  portion?: string;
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
  /** Si no se indica, el plan original lleva postre en comida y cena. */
  dessertMealKeys?: readonly string[];
}

/** Nombres cortos y concretos para que cada opción quepa en una línea. */
const FOOD_RENAMES: Record<string, string> = {
  "Carne blanca / pescado blanco": "Pechuga / Merluza",
  "Carne roja / pescado azul": "Ternera / Cerdo / Salmón",
};

/** Raciones ajustadas para Carlos. */
const CARLOS_CARBOHYDRATE_PORTIONS: Record<string, Record<string, number>> = {
  desayuno: { Avena: 80, Cereales: 80, Pan: 100 },
  comida: { "Patata o boniato": 500, "Arroz o pasta": 125, Ñoquis: 250 },
  merienda: { Avena: 90, Cereales: 90, Pan: 120 },
  cena: { "Patata o boniato": 500, "Arroz o pasta": 125 },
};

const CARLOS_PROTEIN_PORTIONS: Record<string, number> = {
  "Pechuga / Merluza": 180,
  "Ternera / Cerdo / Salmón": 150,
};

/** Cristian parte del plan de Carlos, con algo más de hidratos. */
const CRISTIAN_CARBOHYDRATE_PORTIONS: Record<string, Record<string, number>> = {
  desayuno: { Avena: 90, Cereales: 90, Pan: 120 },
  comida: { "Patata o boniato": 550, "Arroz o pasta": 140, Ñoquis: 280 },
  merienda: { Avena: 90, Cereales: 90, Pan: 120 },
  cena: { "Patata o boniato": 550, "Arroz o pasta": 140 },
};

/** Pautas añadidas, más cortas que en el plan original. */
const NOTE_TITLES: Record<string, string> = {
  "guideline.salsas": "Salsas sin kcal, con moderación.",
  "guideline.carne-roja": "Carne roja, mínimo 3 veces por semana.",
  "guideline.huevo": "Mínimo 1 huevo entero al día.",
  "guideline.cafe-te": "Café y té libres, sin azúcar ni leche.",
  "guideline.sal": "Sal en todas las comidas.",
  "guideline.mantequilla-frutos-secos": "Crema de frutos secos en vez de enteros, sin azúcar ni aceite.",
};

/** Comida a la que va cada toma de suplementos; las demás (post entreno) salen en todas. */
const SUPPLEMENT_MEALS: Record<string, string> = {
  "supplement.comida-1": "desayuno",
  "supplement.comida-2": "comida",
  "supplement.comida-3": "merienda",
  "supplement.comida-4": "cena",
};

/** Suplementos que no se muestran: tomas sin nada y el agua intraentreno, que ya está en Hidratación. */
function isHiddenNote(note: DietNoteSeed): boolean {
  return note.section === "supplement" && (note.value === "" || note.key === "supplement.intra-entreno");
}

/** Verduras de hoja verde y similares que se muestran como opciones debajo. */
export const GREEN_VEGETABLE_OPTIONS = "Pimiento, acelga, espinaca, calabacín...";

/**
 * Añadidos del usuario al plan original (el JSON lo comparte la app nativa y no se toca):
 * kiwi, plátano y sandía o melón (en temporada) como fruta alternativa, opciones de verdura de hoja verde
 * pautas más cortas y solo los suplementos con toma.
 */
function withUserAdditions(plan: DietPlan): DietPlan {
  return {
    ...plan,
    notes: plan.notes
      .filter((note) => !isHiddenNote(note))
      .map((note) => (NOTE_TITLES[note.key] ? { ...note, title: NOTE_TITLES[note.key]! } : note)),
    meals: plan.meals.map((meal) => ({
      ...meal,
      categories: meal.categories.map((category) => {
        const renamed = {
          ...category,
          alternatives: category.alternatives.map((alternative) =>
            alternative.map((food) => (FOOD_RENAMES[food.food] ? { ...food, food: FOOD_RENAMES[food.food]! } : food)),
          ),
        };
        if (category.kind !== "fruitVegetable") return renamed;
        const alternatives = renamed.alternatives.map((alternative) =>
          alternative.map((food): FoodSeed => {
            if (/hoja verde/i.test(food.food)) return { ...food, note: GREEN_VEGETABLE_OPTIONS };
            // "Media manzana o pera" pasa a peso + medida, como el resto de frutas.
            if (/manzana|pera/i.test(food.food)) return { food: food.food, grams: 90, portion: "½ pieza" };
            return food;
          }),
        );
        const hasFruit = alternatives.some((alternative) => alternative.some((food) => /manzana|pera/i.test(food.food)));
        if (hasFruit) {
          // Las mismas frutas que el postre, en ración de desayuno o merienda (≈ 10 g de hidratos, como media manzana).
          alternatives.push(
            [{ food: "Kiwi", grams: 75, portion: "1 pieza" }],
            [{ food: "Plátano", grams: 55, portion: "½ pieza" }],
            [{ food: "Sandía o melón", grams: 130, portion: "1 tajada" }],
          );
        }
        return { ...renamed, alternatives };
      }),
    })),
  };
}

export const DIET: DietPlan = withUserAdditions(dietJson as DietPlan);

function withDietPortions(
  plan: DietPlan,
  carbohydratePortions: Record<string, Record<string, number>>,
  proteinPortions?: Record<string, number>,
): DietPlan {
  return {
    ...plan,
    meals: plan.meals.map((meal) => ({
      ...meal,
      categories: meal.categories.map((category) => {
        const portions =
          category.kind === "carbohydrate"
            ? carbohydratePortions[meal.key]
            : category.kind === "protein" ? proteinPortions : undefined;
        if (!portions) return category;
        return {
          ...category,
          alternatives: category.alternatives.map((alternative) =>
            alternative.map((food) => portions[food.food] === undefined ? food : { ...food, grams: portions[food.food] }),
          ),
        };
      }),
    })),
  };
}

const CARLOS_DIET = withDietPortions(
  { ...DIET, dessertMealKeys: ["cena"] },
  CARLOS_CARBOHYDRATE_PORTIONS,
  CARLOS_PROTEIN_PORTIONS,
);
const CRISTIAN_DIET = withDietPortions(CARLOS_DIET, CRISTIAN_CARBOHYDRATE_PORTIONS);

export function dietForProfile(profileId: ProfileId): DietPlan {
  return profileId === "carlos" ? CARLOS_DIET : CRISTIAN_DIET;
}

/**
 * Suplementos de una comida: su toma, sin título (ya se está en esa comida) y con la cantidad a la derecha,
 * y las que no dependen de la comida (post entreno).
 */
export function supplementsForMeal(mealKey: string, plan: DietPlan = DIET): DietNoteSeed[] {
  return plan.notes
    .filter((note) => note.section === "supplement")
    .filter((note) => (SUPPLEMENT_MEALS[note.key] ?? mealKey) === mealKey)
    .map((note) => (SUPPLEMENT_MEALS[note.key] ? { ...note, title: "" } : note));
}

/** Componentes del postre a partir del texto del plan ("150 g kéfir + 70 g frutos rojos + …"). */
export function dessertComponents(plan: DietPlan = DIET): { food: string; grams: number }[] {
  const value = plan.notes.find((note) => note.section === "dessert")?.value ?? "";
  return value.split("+").flatMap((part) => {
    const match = /^\s*(\d+(?:[.,]\d+)?)\s*g\s+(.+?)\s*$/.exec(part);
    if (!match) return [];
    const food = match[2]!;
    return [{ food: food.charAt(0).toUpperCase() + food.slice(1), grams: Number(match[1]!.replace(",", ".")) }];
  });
}

export interface FruitSwap {
  food: string;
  grams: number;
  /** Medida casera aproximada. */
  portion: string;
}

/**
 * Cambios de fruta para los 70 g de frutos rojos del postre: ~5 g de hidratos y ~30 kcal
 * (frutos rojos ≈ 7 g de hidratos sin fibra y 40 kcal por 100 g). Se iguala en hidratos, no en
 * fibra ni polifenoles, en los que los frutos rojos son difíciles de igualar (el plátano es el
 * cambio menos equivalente: muy poca cantidad; sandía y melón sacian menos).
 */
export const DESSERT_FRUIT_SWAPS: FruitSwap[] = [
  { food: "Kiwi", grams: 40, portion: "½ pieza" },
  { food: "Sandía o melón", grams: 70, portion: "1 tajada fina" },
  { food: "Manzana o pera", grams: 45, portion: "¼ pieza" },
  { food: "Plátano", grams: 25, portion: "¼ pieza" },
];

/** Frutas de temporada: solo se ofrecen en estos meses (0 = enero). Sandía y melón, de junio a septiembre. */
const SEASONAL_FRUITS: [RegExp, readonly number[]][] = [[/sandía|melón/i, [5, 6, 7, 8]]];

export function inSeason(food: string, date: Date): boolean {
  const rule = SEASONAL_FRUITS.find(([pattern]) => pattern.test(food));
  return !rule || rule[1].includes(date.getMonth());
}

/** Quita las alternativas con fruta fuera de temporada. */
export function seasonalAlternatives(alternatives: readonly FoodSeed[][], date: Date): FoodSeed[][] {
  return alternatives.filter((alternative) => alternative.every((food) => inSeason(food.food, date)));
}

export const FOOD_CATEGORY_LABELS: Record<FoodCategoryKind, string> = {
  fruitVegetable: "Fruta",
  protein: "Proteína",
  carbohydrate: "Hidratos",
  fat: "Grasa",
};

/** Emoji orientativo por alimento, solo para reconocerlo de un vistazo. El orden importa. */
const FOOD_EMOJI: [RegExp, string][] = [
  [/huevo/i, "🥚"],
  [/frutos rojos/i, "🫐"],
  [/manzana|pera/i, "🍎"],
  [/kiwi/i, "🥝"],
  [/plátano/i, "🍌"],
  [/sandía|melón/i, "🍉"],
  [/hoja verde|verdura/i, "🥦"],
  [/whey|vegan protein/i, "🥤"],
  [/queso|yogur|kéfir/i, "🥛"],
  [/pavo|jamón/i, "🥓"],
  [/pechuga|merluza/i, "🍗"],
  [/ternera|cerdo|salmón/i, "🥩"],
  [/legumbre/i, "🫘"],
  [/patata|boniato/i, "🥔"],
  [/arroz|pasta/i, "🍚"],
  [/ñoqui/i, "🥟"],
  [/avena/i, "🥣"],
  [/cereal/i, "🌾"],
  [/pan/i, "🍞"],
  [/aove|aceite/i, "🫒"],
  [/aguacate/i, "🥑"],
  [/frutos secos/i, "🥜"],
  [/agua|intraentreno/i, "💧"],
  [/sal/i, "🧂"],
  [/postre/i, "🍓"],
];

export function foodEmoji(food: string): string {
  return FOOD_EMOJI.find(([pattern]) => pattern.test(food))?.[1] ?? "•";
}
