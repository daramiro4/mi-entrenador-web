"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { Check, Minus, Moon } from "lucide-react";
import { DAY_STATE_LABEL, dayState, type DayState } from "@/lib/dashboard-stats";
import { addDays, getWeekdayIndex } from "@/lib/week";
import type { ActivityRow, PlannedSession, SessionType, StrengthSessionRow } from "@/lib/types";
import { isRampTest } from "@/lib/labels";
import { PlannedSessionActions } from "./PlannedSessionActions";
import { displayPlannedTss, type Z2TargetContext } from "@/lib/z2-target";

import { ActivityDetailSheet } from "./ActivityDetailSheet";

const DAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const TYPE_SHORT: Record<SessionType, string> = { quality: "CAL", z2: "Z2", strength: "FZA", rest: "—" };
const TYPE_NAME: Record<SessionType, string> = { quality: "Calidad", z2: "Z2", strength: "Fuerza", rest: "Descanso" };
const STATE_TEXT: Partial<Record<DayState, string>> = {
  done: "Hecho",
  today: "Hoy",
  pending: "Prevista",
  rest: "Descanso",
  degraded: "Adaptada",
  skipped: "Saltada",
};

/** "Esta semana": 7 celdas Lun–Dom (nombre, TSS, estado) y, al tocar una, sus acciones. */
export function WeeklyStrip({
  sessions,
  activities,
  strengthSessions,
  today,
  header,
  weekStartDate,
  emptyMessage = "Aún no hay plan: se generará con el motor de entrenamiento.",
  z2Ctx,
}: {
  sessions: PlannedSession[];
  activities: ActivityRow[];
  strengthSessions: StrengthSessionRow[];
  today: string;
  header?: ReactNode;
  weekStartDate: string;
  emptyMessage?: string;
  /** Tope del rodillo y descuento por pulso: el TSS de la Z2 es el que da tal como se envía. */
  z2Ctx?: Z2TargetContext;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Entreno hecho abierto en el globo de análisis (gráficas + explicación).
  const [detailActivityId, setDetailActivityId] = useState<number | null>(null);
  const detailSession = sessions.find((s) => s.actual_activity_id != null && s.actual_activity_id === detailActivityId) ?? null;

  const sessionsByWeekday = new Array<PlannedSession | undefined>(7);
  for (const session of sessions) {
    sessionsByWeekday[getWeekdayIndex(session.date)] = session;
  }

  const selectedSession = sessions.find((s) => s.id === selectedId) ?? null;

  return (
    <section id="plan" aria-label="Esta semana" className="data-surface scroll-mt-6 !px-4 sm:!px-6">
      {header}
      <div className="flex justify-between gap-1 sm:gap-2">
        {DAYS.map((day, index) => {
          const session = sessionsByWeekday[index];
          const date = addDays(weekStartDate, index);
          const state = dayState(session, date, today);
          const isToday = state === "today" || date === today;
          // Un descanso de hoy o futuro también se puede tocar: sirve para ponerle el test de rampa.
          const isSelectable = !!session && (session.session_type !== "rest" || date >= today);
          const isSelected = !!session && session.id === selectedId;
          const isMissed = state === "pending" && date < today;
          const stateText = isMissed ? "Sin hacer" : DAY_STATE_LABEL[state];
          const shortState = isMissed ? "Sin hacer" : STATE_TEXT[state] ?? "";
          const ramp = !!session && isRampTest(session);
          const typeName = session ? (ramp ? "Test" : TYPE_NAME[session.session_type]) : "";

          // Círculo de estado: hecho = relleno en acento con check; hoy = borde acento; previsto = borde discontinuo;
          // saltado/descanso = relleno gris con icono. El estado también va siempre en texto.
          const dot =
            state === "done"
              ? "bg-accent text-on-accent"
              : state === "skipped" || state === "rest"
                ? "bg-fill text-label-2"
                : isToday
                  ? "border-2 border-accent text-accent"
                  : state === "degraded"
                    ? "border-2 border-warning-fill text-warning"
                    : session
                      ? "border-2 border-dashed border-label-2/45 text-label-2"
                      : "";

          return (
            <button
              key={day}
              type="button"
              disabled={!isSelectable}
              aria-pressed={isSelectable ? isSelected : undefined}
              aria-current={isToday ? "date" : undefined}
              aria-label={`${day}${session ? `, ${ramp ? "test de rampa" : TYPE_SHORT[session.session_type] === "—" ? "descanso" : TYPE_NAME[session.session_type]}` : ""}${session && displayPlannedTss(session, z2Ctx) != null ? `, ${displayPlannedTss(session, z2Ctx)} TSS` : ""}, ${stateText}`}
              onClick={() => {
                // Un entreno ya hecho abre su análisis; el resto (previsto, saltado…) sigue mostrando las acciones del día.
                if (session!.status === "done" && session!.actual_activity_id != null) {
                  setDetailActivityId(session!.actual_activity_id);
                  return;
                }
                setSelectedId((current) => (current === session!.id ? null : session!.id));
              }}
              className={`flex min-h-[44px] min-w-0 flex-1 flex-col items-center gap-1.5 rounded-[20px] px-0.5 py-2 text-center transition-colors disabled:cursor-default sm:border sm:px-2 sm:py-3.5 ${
                isToday ? "sm:border-2 sm:border-accent sm:bg-surface" : "sm:border-separator"
              } ${isSelected ? "bg-fill" : ""} ${isSelectable ? "cursor-pointer hover:bg-fill" : ""}`}
            >
              <span className={`text-xs font-semibold sm:text-[13px] ${isToday ? "text-accent sm:text-label" : "text-label"}`}>{day}</span>
              <span aria-hidden="true" className={`flex h-8 w-8 items-center justify-center rounded-full ${dot}`}>
                {state === "done" && <Check size={16} strokeWidth={3} />}
                {state === "rest" && <Moon size={14} strokeWidth={2} />}
                {state === "skipped" && <Minus size={14} strokeWidth={3} />}
              </span>
              {ramp ? (
                <span className="rounded-full border border-accent px-1.5 text-[10px] font-semibold text-accent sm:text-[11px]">TEST</span>
              ) : (
                <span className="truncate text-[11px] text-label-2 sm:text-[13px]">{typeName}</span>
              )}
              <span className="hidden text-[15px] font-semibold text-label sm:block">{(session && displayPlannedTss(session, z2Ctx)) ?? "—"}</span>
              <span className="hidden text-xs text-label-2 sm:block">{shortState}</span>
            </button>
          );
        })}
      </div>
      {sessions.length === 0 && <p className="mt-3 text-sm text-label-2">{emptyMessage}</p>}
      <ActivityDetailSheet
        activityId={detailActivityId}
        onClose={() => setDetailActivityId(null)}
        onManage={
          detailSession
            ? () => {
                setSelectedId(detailSession.id);
                setDetailActivityId(null);
              }
            : undefined
        }
      />
      {selectedSession && (
        <div className="mt-4">
          <PlannedSessionActions
            session={selectedSession}
            weekSessions={sessions}
            activities={activities}
            strengthSessions={strengthSessions}
            today={today}
            z2Ctx={z2Ctx}
          />
        </div>
      )}
    </section>
  );
}
