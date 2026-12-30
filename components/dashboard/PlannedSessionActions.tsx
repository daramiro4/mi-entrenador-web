"use client";

import { useState, useTransition } from "react";
import { Check, Minus } from "lucide-react";
import {
  markPlannedSessionDoneAction,
  postponePlannedSessionAction,
  revertRampTestAction,
  scheduleRampTestAction,
  skipPlannedSessionAction,
  undoPlannedSessionStatusAction,
} from "@/app/dashboard/planned-session-actions";
import { PLANNED_SESSION_STATUS_LABEL, RAMP_TEST_LABEL, SESSION_TYPE_LABEL, isRampTest } from "@/lib/labels";
import type { ActivityRow, HrZoneSeconds, PlannedSession, StrengthSessionRow } from "@/lib/types";
import { getValidMoveTargets } from "@/lib/postpone";
import { canRevertRampTest, canScheduleRampTest } from "@/lib/ramp-schedule";
import { getValidRedistributionDates } from "@/lib/redistribute";
import { formatHrZoneMinutes } from "@/lib/hr-zones";
import { describeHrAdjustment } from "@/lib/hr-adjustment";
import { plannedStrengthTssForSession, loadBasedTss } from "@/lib/strength/tss";
import { displayPlannedTss, type Z2TargetContext } from "@/lib/z2-target";

import { SendToGarminButton } from "./SendToGarminButton";
import { SessionReview } from "./SessionReview";

const GARMIN_SEND_TYPES = new Set(["quality", "z2"]);

/** Acciones del día: secundarias (relleno gris + texto en acento). El primario de la vista es "Enviar a Garmin". */
const SECONDARY_BTN =
  "inline-flex min-h-11 cursor-pointer items-center rounded-full bg-fill px-[18px] text-[15px] font-medium text-accent disabled:pointer-events-none disabled:opacity-40";

function activityStats(
  session: PlannedSession,
  activity: ActivityRow | undefined,
  z2Ctx?: Z2TargetContext
): { label: string; value: string }[] {
  if (!activity) return [];
  const stats: { label: string; value: string }[] = [];

  // Fuerza: Garmin no da TSS; se estima con su training_load (marcado con «≈») y se compara con el objetivo estimado de la sesión.
  const strength = activity.activity_type === "strength" ? loadBasedTss(activity) : null;
  const tssValue = strength ? strength.tss : activity.tss;
  if (tssValue != null) {
    const approx = strength?.estimated ? "≈" : "";
    const target = displayPlannedTss(session, z2Ctx) ?? plannedStrengthTssForSession(session);
    stats.push({
      label: "TSS",
      value: target != null ? `${approx}${Math.round(tssValue)} / ${Math.round(target)}` : `${approx}${Math.round(tssValue)}`,
    });
  }
  if (activity.normalized_power != null) {
    stats.push({ label: "Pot. normalizada", value: `${Math.round(activity.normalized_power)} W` });
  } else if (activity.avg_power != null) {
    stats.push({ label: "Pot. media", value: `${Math.round(activity.avg_power)} W` });
  }
  if (activity.duration_minutes != null) {
    stats.push({ label: "Duración", value: `${Math.round(activity.duration_minutes)} min` });
  }
  if (activity.avg_hr != null) {
    stats.push({ label: "FC media", value: `${Math.round(activity.avg_hr)} ppm` });
  }
  if (activity.max_hr != null) {
    stats.push({ label: "FC máx", value: `${Math.round(activity.max_hr)} ppm` });
  }

  return stats;
}

function hrZoneSummary(activity: ActivityRow | undefined): string | null {
  if (!activity?.hr_zone_seconds) return null;
  const zones = formatHrZoneMinutes(activity.hr_zone_seconds as unknown as HrZoneSeconds);
  if (zones.length === 0) return null;
  return zones.map((z) => `${z.zone} ${z.minutes}min`).join(" · ");
}

/** Las 3 cifras grandes del entreno hecho: minutos, TSS y vatios medios (pulso medio si no hubo potencia). */
function bigFigures(session: PlannedSession, activity: ActivityRow | undefined): { label: string; value: string }[] {
  if (!activity) return [];
  const out: { label: string; value: string }[] = [];
  if (activity.duration_minutes != null) out.push({ label: "minutos", value: String(Math.round(activity.duration_minutes)) });
  const strength = activity.activity_type === "strength" ? loadBasedTss(activity) : null;
  const tss = strength ? strength.tss : activity.tss;
  if (tss != null) out.push({ label: "TSS", value: `${strength?.estimated ? "≈" : ""}${Math.round(tss)}` });
  if (activity.avg_power != null) out.push({ label: "W media", value: String(Math.round(activity.avg_power)) });
  else if (activity.avg_hr != null) out.push({ label: "ppm media", value: String(Math.round(activity.avg_hr)) });
  return out;
}

/** Z1–Z5 con minutos para las barras (las vacías también, para comparar). null si no hay datos de pulso. */
function hrZoneRows(activity: ActivityRow | undefined): { zone: string; minutes: number; pct: number; index: number }[] | null {
  const z = activity?.hr_zone_seconds as unknown as HrZoneSeconds | null | undefined;
  if (!z) return null;
  const secs = [z.z1, z.z2, z.z3, z.z4, z.z5].map((v) => (typeof v === "number" ? v : 0));
  if (secs.every((v) => v === 0)) return null;
  const max = Math.max(...secs);
  return secs.map((v, i) => ({ zone: `Z${i + 1}`, minutes: Math.round(v / 60), pct: (v / max) * 100, index: i }));
}

function formatExercise(row: StrengthSessionRow): string {
  const parts: string[] = [];
  if (row.sets != null && row.reps != null) parts.push(`${row.sets}×${row.reps}`);
  if (row.weight_kg != null) parts.push(`${row.weight_kg} kg`);
  return parts.length > 0 ? `${row.exercise} — ${parts.join(" @ ")}` : row.exercise;
}

const WEEKDAY_LABELS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

function formatDayLabel(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  const index = dow === 0 ? 6 : dow - 1;
  return `${WEEKDAY_LABELS[index]} ${date.slice(8, 10)}`;
}

type Mode = "idle" | "postponing" | "skipping";

export function PlannedSessionActions({
  session,
  weekSessions,
  activities,
  strengthSessions,
  today,
  embedded = false,
  showSend = true,
  z2Ctx,
}: {
  session: PlannedSession;
  weekSessions: PlannedSession[];
  activities: ActivityRow[];
  strengthSessions: StrengthSessionRow[];
  today: string;
  /** Dentro de la tarjeta "Sesión de hoy": sin título ni borde propios. */
  embedded?: boolean;
  /** Mostrar "Enviar a Garmin" (secundario). En la tarjeta de hoy es el botón principal, aparte. */
  showSend?: boolean;
  /** Tope del rodillo y descuento por pulso: el TSS objetivo de la Z2 es el que da tal como se envía. */
  z2Ctx?: Z2TargetContext;
}) {
  const wrapperClass = embedded ? "space-y-2" : "pt-3 border-t border-separator space-y-2";
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("idle");

  const runAction = (action: () => Promise<{ ok: boolean; error: string | null }>) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.error);
      } else {
        setMode("idle");
      }
    });
  };

  if (session.status === "done" || session.status === "skipped") {
    const canUndo = !session.notes?.redistributed_to_session_id;
    const linkedActivity =
      session.actual_activity_id != null
        ? activities.find((a) => a.id === session.actual_activity_id)
        : undefined;
    const stats = activityStats(session, linkedActivity, z2Ctx);
    const hrZones = hrZoneSummary(linkedActivity);
    const hrAdjustmentNote = describeHrAdjustment(session.notes?.hr_adjustment);
    const exercises =
      session.session_type === "strength" && linkedActivity
        ? strengthSessions.filter((s) => s.activity_id === linkedActivity.id)
        : [];

    const done = session.status === "done";
    const figures = bigFigures(session, linkedActivity);
    const zones = hrZoneRows(linkedActivity);
    return (
      <div className={`${wrapperClass} !space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className={`flex items-center gap-1.5 text-[13px] font-semibold ${done ? "text-success" : "text-label-2"}`}>
              {done ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : <Minus size={14} strokeWidth={3} aria-hidden="true" />}
              {PLANNED_SESSION_STATUS_LABEL[session.status]}
              <span className="font-normal text-label-2">· {formatDayLabel(session.date)}</span>
            </p>
            <p className="text-[17px] font-semibold tracking-[-0.02em]">{isRampTest(session) ? RAMP_TEST_LABEL : SESSION_TYPE_LABEL[session.session_type]}</p>
          </div>
          {canUndo ? (
            <button
              type="button"
              disabled={isPending}
              onClick={() => runAction(() => undoPlannedSessionStatusAction(session.id))}
              className={SECONDARY_BTN}
            >
              Deshacer
            </button>
          ) : (
            <span className="text-xs text-label-2" title="El TSS ya se movió a otro día">
              No se puede deshacer: el TSS se movió a otro día
            </span>
          )}
        </div>
        {figures.length > 0 && (
          <dl className="flex overflow-hidden rounded-[20px] bg-surface-2" aria-label="Resumen del entreno">
            {figures.map((f, i) => (
              <div key={f.label} className={`flex-1 px-2 py-3 text-center ${i > 0 ? "border-l border-separator" : ""}`}>
                <dd className="text-[22px] font-bold leading-[1.1] tracking-[-0.025em] sm:text-[26px]">{f.value}</dd>
                <dt className="mt-0.5 text-xs text-label-2">{f.label}</dt>
              </div>
            ))}
          </dl>
        )}
        {stats.length > 0 && <p className="text-[13px] text-label-2">{stats.filter((st) => st.label !== "Duración").map((st) => `${st.label} ${st.value}`).join(" · ")}</p>}
        {zones && (
          <div className="rounded-[20px] bg-surface-2 p-4">
            <p className="text-[15px] font-semibold">Pulso por zonas</p>
            <ul className="mt-2.5 flex flex-col gap-2" aria-label={`Minutos por zona de pulso: ${hrZones}`}>
              {zones.map((z) => (
                <li key={z.zone} className="flex items-center gap-2.5 text-[13px]" aria-hidden="true">
                  <span className="w-6 text-label-2">{z.zone}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-fill">
                    <span className="block h-full rounded-full bg-accent" style={{ width: `${z.pct}%`, opacity: 0.45 + z.index * 0.13 }} />
                  </span>
                  <span className="w-14 text-right">{z.minutes} min</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {session.status === "done" && linkedActivity && <SessionReview key={session.id} session={session} />}
        {hrAdjustmentNote && <p className="text-[13px] text-warning">{hrAdjustmentNote}</p>}
        {exercises.length > 0 && (
          <ul className="space-y-1">
            {exercises.map((exercise) => (
              <li key={exercise.id} className="text-[13px] text-label">
                {formatExercise(exercise)}
              </li>
            ))}
          </ul>
        )}
        {session.session_type === "strength" && linkedActivity && exercises.length === 0 && (
          <p className="text-xs text-label-2">Sin ejercicios registrados para esta sesión.</p>
        )}
        {error && <p className="text-[13px] text-danger" role="alert">{error}</p>}
      </div>
    );
  }

  const moveTargets = getValidMoveTargets(weekSessions, session, today);
  const movedFrom = typeof session.notes?.moved_from === "string" ? session.notes.moved_from : null;
  const isPast = session.date < today;
  const redistributeDates = getValidRedistributionDates(weekSessions, session, today);

  const canRamp = canScheduleRampTest(session, weekSessions, today);
  const canRevertRamp = canRevertRampTest(session);

  // Día de descanso: lo único que se puede hacer desde aquí es ponerle el test de rampa.
  if (session.session_type === "rest") {
    return (
      <div className={wrapperClass}>
        <span className="text-[17px] font-semibold tracking-[-0.02em]">{SESSION_TYPE_LABEL.rest}</span>
        <p className="text-xs text-label-2">
          Con las piernas frescas: lo ideal es hacerlo tras un día de descanso o de Z2 suave y habiendo dormido bien.
        </p>
        {canRamp && (
          <div>
            <button
              type="button"
              disabled={isPending}
              onClick={() => runAction(() => scheduleRampTestAction(session.id))}
              className={SECONDARY_BTN}
            >
              Hacer test de rampa este día
            </button>
          </div>
        )}
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>
    );
  }

  const handleSkipClick = () => {
    if (session.planned_tss == null) {
      runAction(() => skipPlannedSessionAction(session.id, null));
      return;
    }
    setMode("skipping");
  };

  return (
    <div className={wrapperClass}>
      {!embedded && <span className="block text-[17px] font-semibold tracking-[-0.02em]">{isRampTest(session) ? RAMP_TEST_LABEL : SESSION_TYPE_LABEL[session.session_type]}</span>}
      {isPast && (
        <p className="text-xs text-label-2">
          Sin hacer ({formatDayLabel(session.date)}). Márcala hecha, sáltala o muévela a hoy u otro día.
        </p>
      )}
      {movedFrom && !isPast && <p className="text-xs text-label-2">Movida desde {formatDayLabel(movedFrom)}.</p>}

      {mode === "idle" && (
        <div className="flex flex-wrap items-center gap-2">
          {showSend && GARMIN_SEND_TYPES.has(session.session_type) && (
            <SendToGarminButton session={session} today={today} maxRideMinutes={z2Ctx?.maxRideMinutes} variant="secondary" />
          )}
          <button
            type="button"
            disabled={isPending}
            onClick={() => runAction(() => markPlannedSessionDoneAction(session.id))}
            className={SECONDARY_BTN}
          >
            Marcar hecha
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={handleSkipClick}
            className={SECONDARY_BTN}
          >
            Saltar
          </button>
          <button
            type="button"
            disabled={isPending || moveTargets.length === 0}
            onClick={() => setMode("postponing")}
            className={SECONDARY_BTN}
          >
            Mover
          </button>
          {canRamp && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => runAction(() => scheduleRampTestAction(session.id))}
              className={SECONDARY_BTN}
            >
              Hacer test de rampa
            </button>
          )}
          {canRevertRamp && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => runAction(() => revertRampTestAction(session.id))}
              className={SECONDARY_BTN}
            >
              Quitar test de rampa
            </button>
          )}
        </div>
      )}

      {mode === "postponing" && (
        <div className="space-y-2">
          <p className="text-xs text-label-2">Mover a:</p>
          <div className="flex flex-wrap gap-2">
            {moveTargets.map(({ date, swapWith }) => (
              <button
                key={date}
                type="button"
                disabled={isPending}
                onClick={() =>
                  runAction(() => postponePlannedSessionAction(session.id, date))
                }
                className={`${SECONDARY_BTN} flex-col justify-center`}
              >
                <span>{date === today ? `Hoy · ${formatDayLabel(date)}` : formatDayLabel(date)}</span>
                {swapWith && (
                  <span className="text-[10px] font-normal text-label-2">
                    cambia con {SESSION_TYPE_LABEL[swapWith.session_type]}
                  </span>
                )}
              </button>
            ))}
            <button
              type="button"
              disabled={isPending}
              onClick={() => setMode("idle")}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-full px-3 text-[15px] text-label-2 hover:text-label disabled:pointer-events-none disabled:opacity-40"
            >
              Cancelar
            </button>
          </div>
          {isPast && moveTargets.some((t) => t.swapWith) && (
            <p className="text-xs text-label-2">
              Si eliges un día con otra sesión, esa pasará a {formatDayLabel(session.date)} (ya pasado) y quedará sin hacer, por si quieres volver a moverla.
            </p>
          )}
        </div>
      )}

      {mode === "skipping" && (
        <div className="space-y-2">
          <p className="text-xs text-label-2">
            TSS perdido: {displayPlannedTss(session, z2Ctx)}
            {redistributeDates.length > 0 ? " — mover a:" : " — no hay días válidos para moverlo."}
          </p>
          <div className="flex flex-wrap gap-2 items-center">
            {redistributeDates.map((date) => (
              <button
                key={date}
                type="button"
                disabled={isPending}
                onClick={() =>
                  runAction(() => skipPlannedSessionAction(session.id, date))
                }
                className={SECONDARY_BTN}
              >
                {formatDayLabel(date)}
              </button>
            ))}
            <button
              type="button"
              disabled={isPending}
              onClick={() => runAction(() => skipPlannedSessionAction(session.id, null))}
              className={SECONDARY_BTN}
            >
              Saltar sin redistribuir
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => setMode("idle")}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-full px-3 text-[15px] text-label-2 hover:text-label disabled:pointer-events-none disabled:opacity-40"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
