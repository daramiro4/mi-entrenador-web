import { FTP_LIMITS } from "./ftp-base";
import { isRampTest } from "./labels";
import type { ActivityRow, PlannedSession } from "./types";

/** FTP ≈ 75 % del mejor minuto del test de rampa (el mismo criterio con el que se diseñó la rampa para el 1040). */
export const RAMP_FTP_FACTOR = 0.75;

/** Resultado del test de rampa que `planned_sessions.notes.ramp_result` guarda una vez resuelto (guardado o descartado). */
export interface RampResultRecord {
  status: "saved" | "dismissed";
  ftp_watts?: number;
  best_minute_watts?: number;
  resolved_at: string;
}

/** Mejor minuto (media móvil de 60 s) que Garmin guarda en el resumen de la actividad. */
export function bestMinuteWatts(activity: Pick<ActivityRow, "raw_data">): number | null {
  const raw = activity.raw_data as Record<string, unknown> | null;
  const value = raw?.maxAvgPower_60;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

export function ftpFromBestMinute(bestMinute: number): number {
  return Math.round(bestMinute * RAMP_FTP_FACTOR);
}

export interface PendingRampResult {
  session: PlannedSession;
  activityId: number;
  bestMinuteWatts: number;
  suggestedFtp: number;
}

/**
 * Test de rampa hecho cuyo resultado aún no se ha guardado ni descartado: la sesión es el test, está hecha,
 * tiene una salida enlazada con potencia y esa salida trae el mejor minuto. Devuelve el más reciente.
 */
export function findPendingRampResult(sessions: PlannedSession[], activities: ActivityRow[]): PendingRampResult | null {
  const candidates = sessions
    .filter((s) => isRampTest(s) && s.status === "done" && s.actual_activity_id != null)
    .filter((s) => (s.notes as { ramp_result?: unknown } | null)?.ramp_result == null)
    .sort((a, b) => b.date.localeCompare(a.date));

  for (const session of candidates) {
    const activity = activities.find((a) => a.id === session.actual_activity_id);
    if (!activity || activity.avg_power == null) continue;
    const best = bestMinuteWatts(activity);
    if (best == null) continue;
    const suggestedFtp = ftpFromBestMinute(best);
    if (suggestedFtp < FTP_LIMITS.min || suggestedFtp > FTP_LIMITS.max) continue;
    return { session, activityId: activity.id, bestMinuteWatts: best, suggestedFtp };
  }
  return null;
}

export type FtpOutcome =
  | { kind: "first"; ftp: number }
  | { kind: "record"; ftp: number; previous: number; delta: number }
  | { kind: "same"; ftp: number; previous: number }
  | { kind: "lower"; ftp: number; previous: number; delta: number };

/** Cómo queda el FTP nuevo frente al último medido: primer FTP medido, récord, igual o menor. */
export function classifyFtp(previous: number | null, next: number): FtpOutcome {
  if (previous == null) return { kind: "first", ftp: next };
  const delta = next - previous;
  if (delta > 0) return { kind: "record", ftp: next, previous, delta };
  if (delta === 0) return { kind: "same", ftp: next, previous };
  return { kind: "lower", ftp: next, previous, delta };
}

/** Solo se celebra con confeti un FTP medido por primera vez o más alto que el anterior. */
export function shouldCelebrate(outcome: FtpOutcome): boolean {
  return outcome.kind === "first" || outcome.kind === "record";
}

export function celebrationCopy(outcome: FtpOutcome): { title: string; body: string } {
  switch (outcome.kind) {
    case "first":
      return {
        title: "¡Ya tienes FTP medido!",
        body: `${outcome.ftp} W. A partir de ahora tus zonas se calculan con un dato real, no con una estimación.`,
      };
    case "record":
      return {
        title: "¡Nuevo FTP!",
        body: `${outcome.ftp} W, ${outcome.delta} W más que los ${outcome.previous} W anteriores. El trabajo se nota.`,
      };
    case "same":
      return {
        title: "FTP confirmado",
        body: `${outcome.ftp} W, igual que antes. Estable: el siguiente bloque construye sobre esto.`,
      };
    case "lower":
      return {
        title: "FTP guardado",
        body: `${outcome.ftp} W, ${Math.abs(outcome.delta)} W menos que los ${outcome.previous} W anteriores. Un test con fatiga o poco descanso sale bajo; si crees que fue así, repítelo con las piernas frescas.`,
      };
  }
}
