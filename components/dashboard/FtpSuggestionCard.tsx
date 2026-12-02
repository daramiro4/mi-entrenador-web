"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { acceptFtpSuggestionAction, dismissFtpSuggestionAction } from "@/app/dashboard/ftp-suggestion-actions";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { NumberInput } from "@/components/ui/TextInput";
import { FtpCelebration } from "@/components/dashboard/FtpCelebration";
import { SOURCE_LABEL, type FtpUpdateProposal } from "@/lib/ftp-suggestion";
import type { FtpOutcome } from "@/lib/ramp-test";

/**
 * Propuesta periódica de actualizar el FTP sin un test nuevo (mejor esfuerzo de 20 min o FTP de Garmin): se acepta
 * tal cual, se edita o se descarta. Si en su lugar toca repetir el test, solo avisa.
 */
export function FtpSuggestionCard({ proposal, measuredFtp }: { proposal: FtpUpdateProposal; measuredFtp: number }) {
  const [value, setValue] = useState(proposal.kind === "suggest" ? String(proposal.ftp) : "");
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<FtpOutcome | null>(null);
  const [hidden, setHidden] = useState(false);
  const [isPending, startTransition] = useTransition();

  if (outcome) return <FtpCelebration outcome={outcome} onClose={() => setHidden(true)} />;
  if (hidden) return null;

  if (proposal.kind === "retest") {
    const weeks = Math.round(proposal.daysSinceMeasured / 7);
    return (
      <GlassCard aria-labelledby="ftp-retest-title">
        <h2 id="ftp-retest-title" className="text-xl">Toca revisar tu FTP</h2>
        <p className="mt-2 text-sm text-label-2">
          Hace unas {weeks} semanas de tu último FTP medido ({measuredFtp} W) y tus salidas recientes no lo desmienten ni lo
          confirman. Conviene repetir el test de rampa con las piernas frescas.
        </p>
        <Link href="/ajustes" className="mt-3 inline-block text-sm font-semibold text-accent">
          Ajustes
        </Link>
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
