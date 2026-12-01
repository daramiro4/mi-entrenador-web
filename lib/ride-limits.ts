import type { SeasonNotes } from "./types";

/** Duración máxima de una salida de rodillo (Z2). Ajustable en /ajustes; en esta fase pasar de 60 min era demasiado. */
export const RIDE_LIMITS = { min: 30, max: 120, default: 60 } as const;

/** Mismo supuesto que `Z2_ASSUMED_IF` en mi-entrenador-garmin/api/workout_builder.py (TSS ≈ h · IF² · 100). */
const Z2_ASSUMED_IF = 0.7;

export type MaxRideResult = { ok: true; value: number } | { ok: false; error: string };

export function validateMaxRideMinutes(raw: unknown): MaxRideResult {
  const n = typeof raw === "string" ? Number(raw.trim().replace(",", ".")) : raw;
  if (typeof n !== "number" || !Number.isFinite(n)) return { ok: false, error: "Escribe una duración en minutos." };
  const value = Math.round(n / 5) * 5;
  if (value < RIDE_LIMITS.min || value > RIDE_LIMITS.max) {
    return { ok: false, error: `La duración debe estar entre ${RIDE_LIMITS.min} y ${RIDE_LIMITS.max} min.` };
  }
  return { ok: true, value };
}

/** Duración máxima vigente: la de los ajustes de la temporada, o 60 min si no hay (o es inválida). */
export function resolveMaxRideMinutes(notes: Pick<SeasonNotes, "max_ride_minutes"> | null | undefined): number {
  const saved = notes?.max_ride_minutes;
  if (typeof saved === "number" && saved >= RIDE_LIMITS.min && saved <= RIDE_LIMITS.max) return saved;
  return RIDE_LIMITS.default;
}

/** TSS de una Z2 de `minutes` minutos (la duración que el servicio de Garmin despeja del TSS, a la inversa). */
export function z2TssForMinutes(minutes: number): number {
  return Math.round((minutes / 60) * Z2_ASSUMED_IF ** 2 * 100);
}

/** Minutos de una Z2 con ese TSS (igual que `_build_z2_workout`). */
export function z2MinutesForTss(tss: number): number {
  return Math.round((tss / (Z2_ASSUMED_IF ** 2 * 100)) * 60);
}

/** Recorta el TSS de una Z2 para que no pase de `maxMinutes`. */
export function capZ2Tss(tss: number, maxMinutes: number): number {
  return Math.min(tss, z2TssForMinutes(maxMinutes));
}
