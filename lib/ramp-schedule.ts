import { isRampTest } from "./labels";
import { addDays, getMondayOfWeek } from "./week";
import type { PlannedSession, PlannedSessionNotes, SessionType } from "./types";

/** Campos de la sesión que se guardan al convertirla en test de rampa o al deshacerlo. */
export interface RampSchedulePatch {
  session_type: SessionType;
  planned_tss: number | null;
  status: "planned";
  notes: PlannedSessionNotes | null;
}

/** Claves de `notes` que describen la sesión original y no tienen sentido en un test (duración fija, ajustes de Z2…). */
const ORIGINAL_ONLY_KEYS = ["duration_minutes", "effective_ftp_watts", "reacclimatization_discount_pct", "hr_adjustment", "review"];

const CONVERTIBLE_TYPES = new Set<SessionType>(["quality", "z2", "rest"]);

/** ¿Se puede convertir esta sesión en test de rampa a mano? Hoy o futuro, sin hacer, y sin otro test pendiente esa semana. */
export function canScheduleRampTest(session: PlannedSession, weekSessions: PlannedSession[], today: string): boolean {
  if (!CONVERTIBLE_TYPES.has(session.session_type)) return false;
  if (session.status !== "planned" && session.status !== "degraded") return false;
  if (session.date < today) return false;
  if (isRampTest(session)) return false;
  const week = getMondayOfWeek(session.date);
  const otherPendingRamp = weekSessions.some(
    (s) => s.id !== session.id && getMondayOfWeek(s.date) === week && isRampTest(s) && (s.status === "planned" || s.status === "degraded")
  );
  return !otherPendingRamp;
}

/** La sesión convertida en test de rampa: calidad sin TSS, recordando la original para poder deshacerlo. */
export function rampTestConversionPatch(session: PlannedSession): RampSchedulePatch {
  const original = (session.notes ?? {}) as PlannedSessionNotes;
  const kept: PlannedSessionNotes = { ...original };
  for (const key of ORIGINAL_ONLY_KEYS) delete kept[key];
  return {
    session_type: "quality",
    planned_tss: null,
    status: "planned",
    notes: {
      ...kept,
      kind: "ramp_test",
      ramp_converted_from: {
        session_type: session.session_type,
        planned_tss: session.planned_tss,
        status: session.status === "degraded" ? "degraded" : "planned",
        notes: session.notes ?? null,
      },
    },
  };
}

/** ¿Es un test de rampa que el usuario añadió a mano (y por tanto se puede quitar)? */
export function canRevertRampTest(session: PlannedSession): boolean {
  return (
    isRampTest(session) &&
    (session.status === "planned" || session.status === "degraded") &&
    (session.notes as PlannedSessionNotes | null)?.ramp_converted_from != null
  );
}

/** Devuelve la sesión a lo que era antes de convertirla en test. */
export function rampTestRevertPatch(session: PlannedSession): RampSchedulePatch & { status: "planned" | "degraded" } {
  const from = (session.notes as PlannedSessionNotes | null)?.ramp_converted_from;
  return {
    session_type: from?.session_type ?? "rest",
    planned_tss: from?.planned_tss ?? null,
    status: from?.status ?? "planned",
    notes: from?.notes ?? null,
  } as RampSchedulePatch & { status: "planned" | "degraded" };
}

export type RampTestSlot =
  | { kind: "scheduled"; session: PlannedSession }
  | { kind: "suggest"; session: PlannedSession }
  | { kind: "none" };

/** Preferencia al elegir dónde poner el test: cambiar intensidad por intensidad, luego una Z2, y solo si no un descanso. */
const SLOT_PREFERENCE: Partial<Record<SessionType, number>> = { quality: 0, z2: 1, rest: 2 };

/**
 * Día de esta semana para el test de rampa que recomienda el aviso de "toca revisar tu FTP". Si ya hay uno pendiente,
 * lo devuelve; si no, el mejor hueco de hoy en adelante: nunca el día siguiente a fuerza (piernas cargadas, misma
 * regla que lib/redistribute.ts), primero una calidad, luego una Z2, luego un descanso, y dentro de eso el más próximo.
 */
export function pickRampTestDay(weekSessions: PlannedSession[], today: string): RampTestSlot {
  const pending = weekSessions.find((s) => isRampTest(s) && (s.status === "planned" || s.status === "degraded") && s.date >= today);
  if (pending) return { kind: "scheduled", session: pending };

  const byDate = new Map(weekSessions.map((s) => [s.date, s]));
  const candidates = weekSessions
    .filter((s) => canScheduleRampTest(s, weekSessions, today))
    .filter((s) => {
      const prev = byDate.get(addDays(s.date, -1));
      return !(prev?.session_type === "strength" && prev.status !== "skipped");
    })
    .sort((a, b) => (SLOT_PREFERENCE[a.session_type] ?? 9) - (SLOT_PREFERENCE[b.session_type] ?? 9) || a.date.localeCompare(b.date));
  return candidates[0] ? { kind: "suggest", session: candidates[0] } : { kind: "none" };
}
