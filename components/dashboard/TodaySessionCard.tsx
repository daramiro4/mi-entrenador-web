"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { LinkButton } from "@/components/ui/Button";
import { ExtraSessionButton } from "@/components/dashboard/ExtraSessionButton";
import { offersExtraBike } from "@/lib/extra-session";
import { canDoOnSpinning } from "@/lib/spinning";
import { displayPlannedTss, type Z2TargetContext } from "@/lib/z2-target";

import { SpinningButton } from "@/components/dashboard/SpinningButton";
import { SendToGarminButton } from "@/components/dashboard/SendToGarminButton";
import { PlannedSessionActions } from "@/components/dashboard/PlannedSessionActions";
import { PLANNED_SESSION_STATUS_LABEL, RAMP_TEST_LABEL, isRampTest } from "@/lib/labels";
import { SESSION_STRUCTURE } from "@/lib/dashboard-v2";
import type { ActivityRow, PlannedSession, StrengthSessionRow } from "@/lib/types";

const SESSION_TITLE = {
  quality: "Sesión de calidad",
  z2: "Rodaje suave en Z2",
  strength: "Fuerza",
  rest: "Día de descanso",
} as const;

const SEGMENT_SHORT: Record<string, string> = {
  Calentamiento: "Calentar",
  "Bloque principal": "Principal",
  "Vuelta a la calma": "Calma",
};

export interface PowerInfo {
  pctLow: number;
  pctHigh: number;
  wattsLow: number | null;
  wattsHigh: number | null;
}

/**
 * Sesión de hoy: título grande, una línea de cifras (TSS · %FTP · vatios · minutos), barra de bloques y línea de
 * estado. UN primario ("Enviar a Garmin", con su vista previa y confirmación) y un secundario "Más" que despliega
 * el resto de acciones (hecho/saltar/mover/deshacer, test de rampa, bici extra, plantillas).
 */
export function TodaySessionCard({
  todaySession,
  weekSessions,
  activities,
  strengthSessions,
  today,
  adaptation,
  power,
  z2Ctx,
}: {
  todaySession: PlannedSession | null;
  weekSessions: PlannedSession[];
  activities: ActivityRow[];
  strengthSessions: StrengthSessionRow[];
  today: string;
  adaptation: string | null;
  power: PowerInfo | null;
  /** Tope del rodillo y descuento por pulso: el TSS de la Z2 es el que da tal como se envía (lib/z2-target.ts). */
  z2Ctx?: Z2TargetContext;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const notes = todaySession?.notes as { duration_minutes?: number } | null;
  const type = todaySession?.session_type ?? null;
  const open = todaySession != null && (todaySession.status === "planned" || todaySession.status === "degraded");
  const structure = type ? SESSION_STRUCTURE[type] : [];
  const resolved = todaySession != null && !open && type !== "rest";

  const facts: string[] = [];
  const todayTss = todaySession ? displayPlannedTss(todaySession, z2Ctx) : null;
  if (todayTss != null) facts.push(`${todayTss} TSS`);
  if (power) facts.push(`${power.pctLow}–${power.pctHigh} % del FTP`);
  if (power?.wattsLow != null) facts.push(`${power.wattsLow}–${power.wattsHigh} W`);
  if (notes?.duration_minutes != null) facts.push(`${notes.duration_minutes} min`);

  // Punto de la línea de estado: el color acompaña al texto, nunca lo sustituye.
  const statusDot =
    todaySession?.status === "degraded" ? "bg-warning-fill" : todaySession?.status === "skipped" ? "bg-label-2" : "bg-success-fill";
  const statusText = resolved ? PLANNED_SESSION_STATUS_LABEL[todaySession!.status] : adaptation;

  return (
    <GlassCard aria-labelledby="hoy-title" className="flex h-full flex-col gap-4 sm:!p-7">
      <h2 id="hoy-title" className="eyebrow">Sesión de hoy</h2>
      {todaySession ? (
        <>
          <p className="title-xl -mt-1">{isRampTest(todaySession) ? RAMP_TEST_LABEL : SESSION_TITLE[todaySession.session_type]}</p>
          {facts.length > 0 && <p className="text-[17px] text-label-2">{facts.join(" · ")}</p>}
          {structure.length > 0 && (
            <div>
              <div
                className="flex h-3 w-full gap-1"
                role="img"
                aria-label={`Estructura orientativa: ${structure.map((s) => `${s.label} ${s.pct} %`).join(", ")}`}
              >
                {structure.map((s) => (
                  <div
                    key={s.label}
                    className="h-full rounded-md"
                    style={{
                      width: `${s.pct}%`,
                      background: s.label === "Bloque principal" ? "var(--accent)" : "color-mix(in srgb, var(--accent) 32%, transparent)",
                    }}
                  />
                ))}
              </div>
              {/* Etiquetas repartidas a los extremos y al centro: los tramos cortos (10 %) no caben bajo su barra en móvil. */}
              <div className="mt-1.5 flex w-full justify-between gap-2 text-xs text-label-2" aria-hidden="true">
                {structure.map((s) => (
                  <span key={s.label} className="whitespace-nowrap">
                    {SEGMENT_SHORT[s.label] ?? s.label}
                  </span>
                ))}
              </div>
            </div>
          )}
          {statusText && (
            <p className="flex items-center gap-2 text-sm text-label-2">
              <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${statusDot}`} />
              {statusText}
            </p>
          )}
        </>
      ) : (
        <p className="text-[17px] text-label-2">Sin sesión programada para hoy.</p>
      )}

      <div className="mt-1 flex flex-wrap items-center gap-3">
        {type === "strength" && open ? (
          <LinkButton href="/fuerza">Ir a Fuerza</LinkButton>
        ) : open && (type === "z2" || type === "quality") ? (
          <SendToGarminButton plannedSessionId={todaySession!.id} variant="primary" />
        ) : !todaySession || type === "rest" ? (
          <LinkButton href="/fuerza">Entrenar fuerza</LinkButton>
        ) : null}
        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          aria-controls="hoy-mas"
          className="inline-flex min-h-12 cursor-pointer items-center gap-1.5 rounded-full bg-fill px-[22px] text-[17px] font-medium text-accent"
        >
          Más
          <ChevronDown size={16} strokeWidth={2.2} aria-hidden="true" className={`transition-transform ${moreOpen ? "rotate-180" : ""}`} />
        </button>
      </div>

      <div id="hoy-mas" hidden={!moreOpen} className="border-t border-separator pt-4">
        {todaySession && type !== "rest" && (
          <PlannedSessionActions
            session={todaySession}
            weekSessions={weekSessions}
            activities={activities}
            strengthSessions={strengthSessions}
            today={today}
            embedded
            showSend={false}
            z2Ctx={z2Ctx}
          />
        )}
        <div className={`flex flex-wrap items-center gap-2 ${todaySession && type !== "rest" ? "mt-4" : ""}`}>
          {canDoOnSpinning(todaySession) && <SpinningButton plannedSessionId={todaySession!.id} />}
          {offersExtraBike(type) && <ExtraSessionButton />}
          <Link href="/workouts" className="inline-flex min-h-11 items-center px-3 text-[15px] font-medium text-accent">
            Plantillas de entreno
          </Link>
        </div>
      </div>
    </GlassCard>
  );
}
