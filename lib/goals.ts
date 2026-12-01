import { FTP_LIMITS } from "./ftp-base";
import type { FocusArea, GoalType, Season, SeasonNotes } from "./types";

/**
 * Objetivos de la temporada, editables en /ajustes. No son excluyentes: se puede querer mejorar el FTP y el
 * VO2max a la vez, y además fijar una fecha (carrera/evento) opcional.
 *
 * Sin cambio de esquema: FTP → `target_ftp`; VO2max → foco `vo2max` en `focus_areas` + `notes.target_vo2max`;
 * fecha → `target_date` (+ `notes.event_type` con el nombre del evento). `goal_type` se deriva.
 */
export const VO2MAX_LIMITS = { min: 25, max: 85 } as const;

export interface GoalsInput {
  wantsFtp: boolean;
  targetFtp: string;
  wantsVo2max: boolean;
  targetVo2max: string;
  /** YYYY-MM-DD o vacío. */
  eventDate: string;
  eventName: string;
}

export interface GoalsUpdate {
  goal_type: GoalType;
  target_ftp: number | null;
  target_date: string | null;
  focus_areas: FocusArea[];
  notes: SeasonNotes;
}

export type GoalsResult = { ok: true; update: GoalsUpdate } | { ok: false; error: string };

function parseNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed.replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

export function buildGoalsUpdate(
  input: GoalsInput,
  current: Pick<Season, "focus_areas" | "notes">,
  today: string
): GoalsResult {
  let targetFtp: number | null = null;
  if (input.wantsFtp) {
    const n = parseNumber(input.targetFtp);
    if (n != null) {
      if (Number.isNaN(n) || n < FTP_LIMITS.min || n > FTP_LIMITS.max) {
        return { ok: false, error: `El FTP objetivo debe estar entre ${FTP_LIMITS.min} y ${FTP_LIMITS.max} W.` };
      }
      targetFtp = Math.round(n);
    }
  }

  let targetVo2max: number | null = null;
  if (input.wantsVo2max) {
    const n = parseNumber(input.targetVo2max);
    if (n != null) {
      if (Number.isNaN(n) || n < VO2MAX_LIMITS.min || n > VO2MAX_LIMITS.max) {
        return { ok: false, error: `El VO2max objetivo debe estar entre ${VO2MAX_LIMITS.min} y ${VO2MAX_LIMITS.max}.` };
      }
      targetVo2max = Math.round(n * 10) / 10;
    }
  }

  const eventDate = input.eventDate.trim();
  if (eventDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate) || Number.isNaN(Date.parse(eventDate))) {
      return { ok: false, error: "La fecha no es válida." };
    }
    if (eventDate < today) return { ok: false, error: "La fecha objetivo tiene que ser futura." };
  }

  const eventName = input.eventName.trim().slice(0, 80);

  const otherFocus = (current.focus_areas ?? []).filter((area) => area !== "vo2max");
  const focus_areas: FocusArea[] = input.wantsVo2max ? [...otherFocus, "vo2max"] : otherFocus;

  const { target_vo2max: _oldVo2, event_type: _oldEvent, ...restNotes } = (current.notes ?? {}) as SeasonNotes;
  void _oldVo2;
  void _oldEvent;
  const notes: SeasonNotes = {
    ...restNotes,
    ...(input.wantsVo2max && targetVo2max != null ? { target_vo2max: targetVo2max } : {}),
    ...(eventDate && eventName ? { event_type: eventName } : {}),
  };

  const goal_type: GoalType = input.wantsFtp || input.wantsVo2max ? "ftp_improvement" : eventDate ? "event_prep" : "maintenance";

  return {
    ok: true,
    update: { goal_type, target_ftp: targetFtp, target_date: eventDate || null, focus_areas, notes },
  };
}

/** "Mejora de FTP y VO2max" / "Mejora de VO2max" / etiqueta del tipo de objetivo si no hay metas concretas. */
export function describeSeasonGoal(
  season: Pick<Season, "goal_type" | "target_ftp" | "focus_areas">,
  fallbackLabels: Record<GoalType, string>
): string {
  if (season.goal_type === "maintenance" || season.goal_type === "event_prep") return fallbackLabels[season.goal_type];
  const wantsVo2max = (season.focus_areas ?? []).includes("vo2max");
  const wantsFtp = season.target_ftp != null || !wantsVo2max;
  if (wantsFtp && wantsVo2max) return "Mejora de FTP y VO2max";
  return wantsVo2max ? "Mejora de VO2max" : fallbackLabels.ftp_improvement;
}
