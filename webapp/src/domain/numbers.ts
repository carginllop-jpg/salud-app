import type { WeightUnit } from "./types";

export const KG_PER_LB = 0.45359237;

export function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Acepta coma o punto. Devuelve `null` si no es un número con como máximo `maxFractionDigits`
 * decimales. Un separador final ("82,") se admite porque es un estado intermedio al escribir.
 */
export function parseDecimal(text: string, maxFractionDigits = 2): number | null {
  const normalized = text.trim().replace(",", ".");
  const match = /^(\d{1,4})(?:\.(\d*))?$/.exec(normalized);
  if (!match) return null;
  const fraction = match[2] ?? "";
  if (fraction.length > maxFractionDigits) return null;
  return Number(fraction.length > 0 ? `${match[1]}.${fraction}` : match[1]);
}

export function parseInteger(text: string): number | null {
  const trimmed = text.trim();
  return /^\d{1,4}$/.test(trimmed) ? Number(trimmed) : null;
}

const formatters = new Map<string, Intl.NumberFormat>();

export function formatNumber(value: number, maxFractionDigits = 2, minFractionDigits = 0): string {
  const key = `${minFractionDigits}-${maxFractionDigits}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat("es-ES", {
      minimumFractionDigits: minFractionDigits,
      maximumFractionDigits: maxFractionDigits,
    });
    formatters.set(key, formatter);
  }
  return formatter.format(value);
}

/** Texto editable: separador decimal español y sin separador de miles. */
export function editableNumber(value: number, maxFractionDigits = 2): string {
  return String(round(value, maxFractionDigits)).replace(".", ",");
}

export function fromKilograms(kilograms: number, unit: WeightUnit): number {
  return unit === "kg" ? kilograms : kilograms / KG_PER_LB;
}

export function toKilograms(value: number, unit: WeightUnit): number {
  return unit === "kg" ? value : round(value * KG_PER_LB, 3);
}

export function formatWeight(kilograms: number, unit: WeightUnit, maxFractionDigits = 2): string {
  return `${formatNumber(round(fromKilograms(kilograms, unit), maxFractionDigits), maxFractionDigits)} ${unit}`;
}
