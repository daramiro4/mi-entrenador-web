import { FTP_LIMITS } from "./ftp-base";
import { addDays } from "./week";
import type { ActivityRow } from "./types";

/** FTP ≈ 95 % de la mejor potencia media de 20 min (criterio estándar del test de 20 min). */
export const TWENTY_MIN_FTP_FACTOR = 0.95;
/** Ventana de salidas que cuentan para el mejor esfuerzo de 20 min. */
export const EFFORT_WINDOW_DAYS = 42;
/** Un candidato solo se propone si supera el FTP medido en al menos este porcentaje. */
export const MIN_GAIN_PCT = 0.03;
/** No se propone nada hasta que el último FTP medido tenga estos días (acabas de medirlo). */
export const MIN_DAYS_SINCE_MEASURED = 21;
/** Tras descartar una propuesta, no vuelve a salir durante estos días salvo que el candidato suba claramente. */
export const DISMISS_DAYS = 21;
/**
 * A partir de estos días sin medir (y sin propuesta), se recomienda repetir el test de rampa. 6 semanas (antes 10):
 * en la vuelta a la bici el FTP sube rápido y el usuario prefiere medir a menudo.
 */
export const RETEST_AFTER_DAYS = 42;

export type SuggestionSource = "best_effort" | "garmin";

export interface FtpSuggestion {
  kind: "suggest";
  ftp: number;
  source: SuggestionSource;
  /** Evidencia mostrada al usuario: mejor 20 min (W) y fecha, o el FTP de Garmin. */
  evidence: { best20MinWatts?: number; best20MinDate?: string; garminFtp?: number };
  gainPct: number;
}
export interface RetestNudge {
  kind: "retest";
  daysSinceMeasured: number;
}
export type FtpUpdateProposal = FtpSuggestion | RetestNudge;

export interface FtpSuggestionInput {
  today: string;
  /** Último FTP MEDIDO (`ftp_history`); sin él no hay nada que actualizar (hace falta el test). */
  measured: { ftp_watts: number; date: string } | null;
  garminFtp: number | null;
  activities: Pick<ActivityRow, "date" | "activity_type" | "avg_power" | "raw_data">[];
  dismissed: { ftp_watts: number; date: string } | null;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

/** Mejor media de 20 min en las salidas con potencia de la ventana (resumen de Garmin: `maxAvgPower_1200`). */
export function bestTwentyMinute(
  activities: FtpSuggestionInput["activities"],
  today: string
): { watts: number; date: string } | null {
  const from = addDays(today, -EFFORT_WINDOW_DAYS);
  let best: { watts: number; date: string } | null = null;
  for (const a of activities) {
    if (a.activity_type !== "cycling" || a.avg_power == null || a.date < from || a.date > today) continue;
    const value = (a.raw_data as Record<string, unknown> | null)?.maxAvgPower_1200;
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    if (!best || value > best.watts) best = { watts: Math.round(value), date: a.date };
  }
  return best;
}

/**
 * Cada cierto tiempo, ¿hay motivos para actualizar el FTP sin un test nuevo? Solo SUBE (un esfuerzo flojo no
 * baja el FTP) y solo propone: el usuario confirma o edita. Candidatos: 95 % del mejor 20 min reciente y el FTP
 * que detecta Garmin. Si pasa mucho tiempo sin medir y no hay propuesta, recomienda repetir el test de rampa.
 */
export function proposeFtpUpdate(input: FtpSuggestionInput): FtpUpdateProposal | null {
  const { measured, today } = input;
  if (!measured) return null;

  const daysSince = daysBetween(measured.date, today);
  if (daysSince < MIN_DAYS_SINCE_MEASURED) return null;

  const threshold = measured.ftp_watts * (1 + MIN_GAIN_PCT);
  const candidates: FtpSuggestion[] = [];

  const best = bestTwentyMinute(input.activities, today);
  if (best) {
    const ftp = Math.round(best.watts * TWENTY_MIN_FTP_FACTOR);
    if (ftp >= threshold) {
      candidates.push({
        kind: "suggest",
        ftp,
        source: "best_effort",
        evidence: { best20MinWatts: best.watts, best20MinDate: best.date },
        gainPct: (ftp - measured.ftp_watts) / measured.ftp_watts,
      });
    }
  }
  if (input.garminFtp != null && input.garminFtp >= threshold) {
    candidates.push({
      kind: "suggest",
      ftp: Math.round(input.garminFtp),
      source: "garmin",
      evidence: { garminFtp: Math.round(input.garminFtp) },
      gainPct: (input.garminFtp - measured.ftp_watts) / measured.ftp_watts,
    });
  }

  const valid = candidates
    .filter((c) => c.ftp >= FTP_LIMITS.min && c.ftp <= FTP_LIMITS.max)
    .sort((a, b) => b.ftp - a.ftp);
  const top = valid[0];

  if (top) {
    const d = input.dismissed;
    const recentlyDismissed = d != null && daysBetween(d.date, today) < DISMISS_DAYS;
    if (recentlyDismissed && top.ftp < d.ftp_watts * (1 + MIN_GAIN_PCT)) return null;
    return top;
  }

  if (daysSince >= RETEST_AFTER_DAYS) return { kind: "retest", daysSinceMeasured: daysSince };
  return null;
}

export const SOURCE_LABEL: Record<SuggestionSource, string> = {
  best_effort: "Tu mejor esfuerzo de 20 min",
  garmin: "El FTP que detecta Garmin",
};
