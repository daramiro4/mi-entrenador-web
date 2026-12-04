import type { PlannedSession } from "./types";
import { isRampTest } from "./labels";
import { z2MinutesForTss } from "./ride-limits";

/**
 * Sesión del plan hecha en una bici de spinning del gimnasio, dirigida por pulso (sin potenciómetro).
 * El servicio de Garmin (`session_type: "spinning_hr"`, mi-entrenador-garmin/api/workout_builder.py:
 * build_spinning_workout) construye el entreno: Z2 de la misma duración en Z2 de pulso (picante 3×2' en Z4),
 * o calidad 4×4' en Z4. El test de rampa no se convierte: sin potencia no mide nada.
 *
 * No escribe nada en la sesión: se envía otro entreno al reloj para ese día. La actividad de spinning se
 * registra como ciclismo, así que el emparejamiento normal la marca hecha, y su TSS sale de las zonas de pulso.
 */
export type SpinningPayloadResult =
  | { ok: true; payload: { date: string; session_type: "spinning_hr"; kind: "z2" | "quality"; duration_minutes?: number } }
  | { ok: false; error: string };

type SessionLike = Pick<PlannedSession, "date" | "session_type" | "planned_tss" | "status" | "notes">;

/** Si la sesión se puede hacer en spinning: Z2 o calidad sin resolver, nunca el test de rampa. */
export function canDoOnSpinning(session: SessionLike | null | undefined): boolean {
  if (!session) return false;
  if (session.status !== "planned" && session.status !== "degraded") return false;
  if (session.session_type !== "z2" && session.session_type !== "quality") return false;
  return !isRampTest(session);
}

/** Duración de la Z2 en spinning: la misma que la del rodillo (con el mismo tope de duración). */
export function spinningZ2Minutes(session: SessionLike, maxRideMinutes: number): number | null {
  const fixed = session.notes?.duration_minutes ?? null;
  const natural = fixed ?? (session.planned_tss != null ? z2MinutesForTss(session.planned_tss) : null);
  return natural == null ? null : Math.min(natural, maxRideMinutes);
}

export function buildSpinningPayload(session: SessionLike, maxRideMinutes: number): SpinningPayloadResult {
  if (isRampTest(session)) {
    return { ok: false, error: "El test de rampa necesita potencia: no se puede hacer por pulso." };
  }
  if (!canDoOnSpinning(session)) {
    return { ok: false, error: "Solo una Z2 o una sesión de calidad pendiente se puede hacer en spinning." };
  }
  if (session.session_type === "quality") {
    return { ok: true, payload: { date: session.date, session_type: "spinning_hr", kind: "quality" } };
  }
  const minutes = spinningZ2Minutes(session, maxRideMinutes);
  if (minutes == null) return { ok: false, error: "La sesión no tiene una duración ni un TSS planificado." };
  return { ok: true, payload: { date: session.date, session_type: "spinning_hr", kind: "z2", duration_minutes: minutes } };
}
