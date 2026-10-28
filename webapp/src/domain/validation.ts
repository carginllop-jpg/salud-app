import { formatNumber, fromKilograms } from "./numbers";
import type { WeightUnit } from "./types";

export const LIMITS = {
  liftedWeightKg: { min: 0, max: 1000 },
  reps: { min: 0, max: 100 },
  rir: { min: 0, max: 10 },
  bodyWeightKg: { min: 70, max: 90 },
  /** Cambio máximo del peso corporal por cada semana transcurrida. */
  bodyWeightWeeklyChangeKg: 4,
  /** Las copias de seguridad aceptan cualquier peso razonable para no rechazar datos antiguos. */
  importedBodyWeightKg: { min: 20, max: 400 },
  bodyFatPercent: { min: 1, max: 75 },
  sealEquivalentKg: { min: 1, max: 5000 },
  /** Subida máxima del peso de un ejercicio respecto a la sesión anterior. */
  weightIncrease: 0.15,
} as const;

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

function inRange(value: number, limit: { min: number; max: number }): boolean {
  return Number.isFinite(value) && value >= limit.min && value <= limit.max;
}

export function validateLiftedWeight(value: number | null): void {
  if (value !== null && !inRange(value, LIMITS.liftedWeightKg)) {
    throw new ValidationError("El peso debe estar entre 0 y 1000 kg.");
  }
}

/** El peso no puede subir más de un 15 % sobre el máximo de la sesión anterior del ejercicio. */
export function validateWeightIncrease(weightKg: number, previousKg: readonly number[], unit: WeightUnit = "kg"): void {
  if (previousKg.length === 0) return;
  const allowed = Math.max(...previousKg) * (1 + LIMITS.weightIncrease);
  if (weightKg > allowed + 1e-9) {
    throw new ValidationError(`Máximo +15 % sobre la sesión anterior: ${formatNumber(fromKilograms(allowed, unit), 1)} ${unit}.`);
  }
}

export function validateReps(value: number | null): void {
  if (value !== null && !(Number.isInteger(value) && inRange(value, LIMITS.reps))) {
    throw new ValidationError("Las repeticiones deben estar entre 0 y 100.");
  }
}

export function validateRIR(value: number | null): void {
  if (value !== null && !(Number.isInteger(value) && inRange(value, LIMITS.rir))) {
    throw new ValidationError("El RIR debe estar entre 0 y 10.");
  }
}

export function validateBodyWeight(value: number): void {
  if (!inRange(value, LIMITS.bodyWeightKg)) {
    throw new ValidationError("El peso corporal debe estar entre 70 y 90 kg.");
  }
}

export function validateBodyFat(value: number | null): void {
  if (value !== null && !inRange(value, LIMITS.bodyFatPercent)) {
    throw new ValidationError("La grasa corporal debe estar entre 1 y 75 %.");
  }
}

export function validateSealEquivalent(value: number): void {
  if (!inRange(value, LIMITS.sealEquivalentKg)) {
    throw new ValidationError("La equivalencia debe estar entre 1 y 5000 kg.");
  }
}

/**
 * El peso no puede variar más de 4 kg por semana respecto a otra medición.
 * @param weeks semanas entre ambas mediciones (al menos 1).
 */
export function validateBodyWeightChange(weightKg: number, otherKg: number, weeks: number): void {
  const allowed = LIMITS.bodyWeightWeeklyChangeKg * Math.max(1, weeks);
  if (Math.abs(weightKg - otherKg) > allowed + 1e-9) {
    const other = String(Math.round(otherKg * 10) / 10).replace(".", ",");
    throw new ValidationError(`El peso no puede cambiar más de ${allowed} kg respecto a ${other} kg (máx. 4 kg por semana).`);
  }
}
