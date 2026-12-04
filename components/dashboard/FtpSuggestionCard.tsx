"use client";

import { useState, useTransition, type FormEvent } from "react";
import { acceptFtpSuggestionAction, dismissFtpSuggestionAction } from "@/app/dashboard/ftp-suggestion-actions";
import { scheduleRampTestAction } from "@/app/dashboard/planned-session-actions";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { NumberInput } from "@/components/ui/TextInput";
import { FtpCelebration } from "@/components/dashboard/FtpCelebration";
import { SOURCE_LABEL, type FtpUpdateProposal } from "@/lib/ftp-suggestion";
import type { FtpOutcome } from "@/lib/ramp-test";
import type { RampTestSlot } from "@/lib/ramp-schedule";
import { getWeekdayIndex } from "@/lib/week";

const WEEKDAY_NAME = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const SLOT_TYPE: Record<string, string> = { quality: "la sesión de calidad", z2: "la Z2", rest: "el descanso" };

function dayName(date: string, today: string | undefined): string {
  return date === today ? "hoy" : `el ${WEEKDAY_NAME[getWeekdayIndex(date)]} ${Number(date.slice(8, 10))}`;
}

/**
 * Propuesta periódica de actualizar el FTP sin un test nuevo (mejor esfuerzo de 20 min o FTP de Garmin): se acepta
 * tal cual, se edita o se descarta. Si en su lugar toca repetir el test, solo avisa.
 */
export function FtpSuggestionCard({
  proposal,
  measuredFtp,
  rampSlot,
  today,
}: {
  proposal: FtpUpdateProposal;
  measuredFtp: number;
  /** Solo para el aviso de repetir el test: dónde cabe esta semana (lib/ramp-schedule.ts: pickRampTestDay). */
  rampSlot?: RampTestSlot;
  today?: string;
}) {
  const [scheduledOn, setScheduledOn] = useState<string | null>(null);
  const [value, setValue] = useState(proposal.kind === "suggest" ? String(proposal.ftp) : "");
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<FtpOutcome | null>(null);
  const [hidden, setHidden] = useState(false);
  const [isPending, startTransition] = useTransition();

  if (outcome) return <FtpCelebration outcome={outcome} onClose={() => setHidden(true)} />;
  if (hidden) return null;

  if (proposal.kind === "retest") {
    const weeks = Math.round(proposal.daysSinceMeasured / 7);
    const slot = rampSlot ?? { kind: "none" as const };
    const already = scheduledOn ?? (slot.kind === "scheduled" ? slot.session.date : null);

    function handleSchedule() {
      if (slot.kind !== "suggest") return;
      const target = slot.session;
      setError(null);
      startTransition(async () => {
        const result = await scheduleRampTestAction(target.id);
        if (!result.ok) {
          setError(result.error ?? "No se pudo programar el test.");
          return;
        }
        setScheduledOn(target.date);
      });
    }

    return (
      <GlassCard aria-labelledby="ftp-retest-title">
        <h2 id="ftp-retest-title" className="text-xl">Toca medir tu FTP</h2>
        <p className="mt-2 text-sm text-label-2">
          Hace unas {weeks} semanas de tu último test ({measuredFtp} W). Volviendo a la bici el FTP sube rápido: un test de rampa
          ahora ajusta las zonas a tu forma real.
        </p>
        {already ? (
          <p className="mt-3 text-sm text-label">
            Test de rampa programado para <strong>{dayName(already, today)}</strong>. Hazlo con las piernas frescas.
          </p>
        ) : slot.kind === "suggest" ? (
          <>
            <p className="mt-2 text-sm text-label-2">
              Te propongo {dayName(slot.session.date, today)}, en lugar de {SLOT_TYPE[slot.session.session_type] ?? "la sesión"}.
              Puedes moverlo luego como cualquier sesión.
            </p>
            <div className="mt-3">
              <Button onClick={handleSchedule} disabled={isPending}>
                {isPending ? "Programando..." : `Programar test ${dayName(slot.session.date, today)}`}
              </Button>
            </div>
          </>
        ) : (
          <p className="mt-2 text-sm text-label-2">
            Esta semana ya no queda un buen hueco. Te lo vuelvo a proponer la semana que viene, o añádelo tocando un día en el
            calendario.
          </p>
        )}
        {error && <p className="mt-2 text-sm text-fatiga">{error}</p>}
      </GlassCard>
    );
  }

  const source = proposal.source;
  const edited = value.trim() !== String(proposal.ftp);

  function handleAccept(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await acceptFtpSuggestionAction(value, source);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOutcome(result.outcome);
    });
  }

  function handleDismiss() {
    setError(null);
    startTransition(async () => {
      const result = await dismissFtpSuggestionAction(proposal.kind === "suggest" ? proposal.ftp : 0);
      if (!result.ok) {
        setError(result.error ?? "No se pudo descartar.");
        return;
      }
      setHidden(true);
    });
  }

  return (
    <GlassCard aria-labelledby="ftp-suggest-title">
      <h2 id="ftp-suggest-title" className="text-xl">¿Subimos tu FTP?</h2>
      <p className="mt-2 text-sm text-label-2">
        {SOURCE_LABEL[source]}
        {proposal.evidence.best20MinWatts != null && (
          <> ({proposal.evidence.best20MinWatts} W de media en 20 min, el {proposal.evidence.best20MinDate?.split("-").reverse().join("/")}, × 0,95)</>
        )}
        {proposal.evidence.garminFtp != null && <> ({proposal.evidence.garminFtp} W)</>} apunta a{" "}
        <span className="metric font-mono font-semibold text-label">{proposal.ftp} W</span>, un {Math.round(proposal.gainPct * 100)} % más
        que tu FTP medido ({measuredFtp} W). Solo sube: nunca baja tu FTP por una semana floja.
      </p>
      <form onSubmit={handleAccept} className="mt-4 space-y-3">
        <label htmlFor="ftp-suggest" className="block text-sm text-label-2">
          FTP a guardar (W){edited ? " · editado" : ""}
        </label>
        <NumberInput id="ftp-suggest" value={value} onChange={(e) => setValue(e.target.value)} step={1} />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isPending}>
            {isPending ? "Guardando…" : "Actualizar FTP"}
          </Button>
          <Button type="button" variant="ghost" onClick={handleDismiss} disabled={isPending}>
            Ahora no
          </Button>
        </div>
      </form>
    </GlassCard>
  );
}
