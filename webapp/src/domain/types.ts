export type ProfileId = "cristian" | "carlos";
export type WeightUnit = "kg" | "lb";
/** "system" sigue el modo claro/oscuro del iPhone. */
export type Theme = "system" | "light" | "dark";

/** Color de los detalles de la app (botones, etiquetas, porcentajes…), elegido en Ajustes. */
export type AccentColor = "rojo" | "naranja" | "amarillo" | "lima" | "verde" | "turquesa" | "azul" | "morado" | "rosa" | "bronce" | "indigo" | "monocromo";
export type SessionStatus = "inProgress" | "completed";
export type MuscleGroup =
  | "pecho"
  | "espalda"
  | "hombro"
  | "biceps"
  | "triceps"
  | "cuadriceps"
  | "femoral"
  | "aductores"
  | "gemelos"
  | "abdomen";
export type IntensityMethod = "restPause" | "partialsAtFailure" | "stretchPartialsAtFailure" | "failure";
export type SetType = "straight" | "restPause";

export interface Profile {
  id: ProfileId;
  name: string;
  emoji: string;
}

/** Sesión de entrenamiento. Las fechas son ISO 8601 en UTC. */
export interface Session {
  id: string;
  profileId: ProfileId;
  workoutKey: string;
  date: string;
  status: SessionStatus;
  startedAt: string;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Un registro por sesión y ejercicio; guarda si se usó la alternativa por dolor. */
export interface ExerciseLog {
  id: string;
  sessionId: string;
  profileId: ProfileId;
  exerciseKey: string;
  usedAlternative: boolean;
  updatedAt: string;
}

export interface SetLog {
  id: string;
  sessionId: string;
  profileId: ProfileId;
  exerciseKey: string;
  setNumber: number;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  completed: boolean;
  updatedAt: string;
}

/** Un pesaje independiente; puede haber varios por perfil y día local (`yyyy-MM-dd`). */
export interface BodyMetric {
  id: string;
  profileId: ProfileId;
  day: string;
  weightKg: number;
  bodyFatPercent: number | null;
  measuredAt: string;
  updatedAt: string;
}

export interface Settings {
  id: "app";
  selectedProfileId: ProfileId | null;
  sealEquivalentKg: number;
  weightUnit: WeightUnit;
  theme: Theme;
  accent: AccentColor;
  lastBackupAt: string | null;
  updatedAt: string;
}

export interface SetEntry {
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  completed: boolean;
}
