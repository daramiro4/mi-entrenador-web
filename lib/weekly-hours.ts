import { computeWeeklyTssTarget } from "./plan-generator";

/** Horas de bici por semana editables en /ajustes. El plan reparte `horas · 55` TSS (lib/plan-generator.ts). */
export const HOURS_LIMITS = { min: 1, max: 20, step: 0.5 } as const;

export type HoursResult = { ok: true; value: number } | { ok: false; error: string };

/** Acepta "4", "3,5" o "3.5"; redondea a la media hora. */
export function validateHoursPerWeek(raw: unknown): HoursResult {
  const n = typeof raw === "string" ? Number(raw.trim().replace(",", ".")) : raw;
  if (typeof raw === "string" && raw.trim() === "") return { ok: false, error: "Escribe las horas por semana." };
  if (typeof n !== "number" || !Number.isFinite(n)) return { ok: false, error: "Escribe las horas por semana." };
  const value = Math.round(n / HOURS_LIMITS.step) * HOURS_LIMITS.step;
  if (value < HOURS_LIMITS.min || value > HOURS_LIMITS.max) {
    return { ok: false, error: `Las horas deben estar entre ${HOURS_LIMITS.min} y ${HOURS_LIMITS.max}.` };
  }
  return { ok: true, value };
}

/** TSS semanal de bici que repartirá el plan con esas horas (sin la fuerza, que va aparte). */
export function weeklyBikeTssForHours(hours: number): number {
  return computeWeeklyTssTarget(hours);
}

/** "3,5 h" */
export function formatHours(hours: number): string {
  return `${String(hours).replace(".", ",")} h`;
}
