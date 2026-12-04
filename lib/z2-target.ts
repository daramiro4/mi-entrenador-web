import type { PlannedSession, PlannedSessionNotes, SeasonNotes } from "./types";
import { RIDE_LIMITS, resolveMaxRideMinutes, z2MinutesForTss } from "./ride-limits";

/**
 * TSS que de verdad produce una Z2 del plan tal como se envía al reloj (objetivo semanal coherente, 2026-12-04).
 *
 * `planned_tss` de una Z2 es la intención del reparto semanal y es lo que fija su DURACIÓN al enviarla
 * (`z2MinutesForTss`, IF 0,7). Pero el entreno que llega al reloj:
 *  - no pasa del tope de duración del rodillo (`max_ride_minutes`), y
 *  - va a vatios rebajados por el ajuste por pulso (`hr_discount_pct`) y, en la reaclimatación, por su descuento.
 * Con un −20 % por pulso, una hora de Z2 da ~31 TSS en vez de 49: el objetivo semanal pedía TSS que la sesión
 * bien hecha no puede dar. Aquí se calcula el TSS esperado: minutos enviados · (0,7 · factores)² · 100.
 *
 * Solo para el OBJETIVO (lectura): `planned_tss` no se toca en la base de datos, porque sigue fijando la
 * duración del envío y la redistribución (decisión 3).
 */
export interface Z2TargetContext {
  /** Tope de duración del rodillo vigente (lib/ride-limits.ts). */
  maxRideMinutes: number;
  /** Descuento por pulso vigente, en % (seasons.notes.hr_discount_pct). */
  hrDiscountPct: number;
}

export const DEFAULT_Z2_TARGET_CONTEXT: Z2TargetContext = { maxRideMinutes: RIDE_LIMITS.default, hrDiscountPct: 0 };

/** Contexto vigente de la temporada (tope del rodillo y descuento por pulso). */
export function z2TargetContext(notes: Pick<SeasonNotes, "max_ride_minutes" | "hr_discount_pct"> | null | undefined): Z2TargetContext {
  const hr = notes?.hr_discount_pct;
  return { maxRideMinutes: resolveMaxRideMinutes(notes), hrDiscountPct: typeof hr === "number" && hr > 0 ? hr : 0 };
}

/** TSS a mostrar de una sesión: el esperado si es Z2, si no el planificado. */
export function displayPlannedTss(
  session: Pick<PlannedSession, "session_type" | "planned_tss"> & { notes?: PlannedSessionNotes | null },
  ctx: Z2TargetContext | undefined
): number | null {
  return (ctx ? expectedZ2Tss(session, ctx) : null) ?? session.planned_tss;
}

/** Mismo punto medio de la Z2 que el bot (Z2_ASSUMED_IF en workout_builder.py, banda 65-75 %). */
const Z2_IF = 0.7;

type Z2Like = Pick<PlannedSession, "session_type" | "planned_tss"> & { notes?: PlannedSessionNotes | null };

/** Minutos de la Z2 tal como se envía: duración fija o la que sale del TSS, con el tope del rodillo. */
export function z2SentMinutes(session: Z2Like, maxRideMinutes: number): number | null {
  const fixed = session.notes?.duration_minutes;
  const natural =
    typeof fixed === "number" && fixed > 0 ? fixed : session.planned_tss != null ? z2MinutesForTss(session.planned_tss) : null;
  return natural == null ? null : Math.min(natural, maxRideMinutes);
}

/**
 * TSS esperado de una Z2 tal como se envía; null si no es Z2 o no tiene ni TSS ni duración. Una Z2 ya evaluada
 * por el ajuste por pulso usa el descuento que llevaba ese día (`hr_adjustment.pct_before`), no el de hoy.
 */
export function expectedZ2Tss(session: Z2Like, ctx: Z2TargetContext): number | null {
  if (session.session_type !== "z2") return null;
  const minutes = z2SentMinutes(session, ctx.maxRideMinutes);
  if (minutes == null) return null;
  const hrPct = session.notes?.hr_adjustment?.pct_before ?? ctx.hrDiscountPct;
  const reacc = Math.min(0, session.notes?.reacclimatization_discount_pct ?? 0);
  const intensity = Z2_IF * (1 + reacc) * (1 - Math.max(0, hrPct) / 100);
  return Math.round((minutes / 60) * intensity ** 2 * 100);
}

/**
 * Copia de las sesiones con el `planned_tss` de cada Z2 cambiado por el esperado: para los textos de IA (narrativa
 * semanal y reseña), que comparan plan con real. Nunca se guarda: es solo para construir el prompt.
 */
export function withExpectedZ2Tss<T extends Pick<PlannedSession, "session_type" | "planned_tss"> & { notes?: PlannedSessionNotes | null }>(
  sessions: T[],
  ctx: Z2TargetContext
): T[] {
  return sessions.map((s) => {
    const expected = expectedZ2Tss(s, ctx);
    return expected == null ? s : { ...s, planned_tss: expected };
  });
}
