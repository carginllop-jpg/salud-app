export const LIMITS = {
  liftedWeightKg: { min: 0, max: 1000 },
  reps: { min: 0, max: 100 },
  rir: { min: 0, max: 10 },
  bodyWeightKg: { min: 20, max: 400 },
  bodyFatPercent: { min: 1, max: 75 },
  sealEquivalentKg: { min: 1, max: 5000 },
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
    throw new ValidationError("El peso corporal debe estar entre 20 y 400 kg.");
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
