"use client";

import { useState, useTransition, type FormEvent } from "react";
import { dismissRampTestResultAction, saveRampTestFtpAction } from "@/app/dashboard/ramp-test-actions";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { NumberInput } from "@/components/ui/TextInput";
import { FtpCelebration } from "@/components/dashboard/FtpCelebration";
import { RAMP_FTP_FACTOR, type FtpOutcome } from "@/lib/ramp-test";

/**
 * Resultado del test de rampa: mejor minuto y FTP sugerido (75 %), editable antes de guardar. Al guardar se
 * muestra la celebración (confeti si es el primer FTP o uno récord); "Descartar" no guarda nada.
 */
export function RampTestResultCard({
  plannedSessionId,
  testDate,
  bestMinuteWatts,
  suggestedFtp,
  previousFtp,
}: {
  plannedSessionId: string;
  testDate: string;
  bestMinuteWatts: number;
  suggestedFtp: number;
  previousFtp: number | null;
}) {
  const [value, setValue] = useState(String(suggestedFtp));
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<FtpOutcome | null>(null);
  const [hidden, setHidden] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleSave(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await saveRampTestFtpAction(plannedSessionId, value);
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
      const result = await dismissRampTestResultAction(plannedSessionId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setHidden(true);
    });
  }

  if (outcome) return <FtpCelebration outcome={outcome} onClose={() => setHidden(true)} />;
  if (hidden) return null;

  const edited = value.trim() !== String(suggestedFtp);

  return (
    <GlassCard aria-labelledby="ramp-result-title">
      <h2 id="ramp-result-title" className="text-xl">Resultado del test de rampa</h2>
      <p className="mt-1 text-sm text-label-2">Hecho el {testDate.split("-").reverse().join("/")}</p>
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
        <div>
          <dt className="text-xs uppercase tracking-wider text-label-2">Mejor minuto</dt>
          <dd className="metric font-mono text-3xl font-bold">{bestMinuteWatts} W</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wider text-label-2">FTP sugerido ({Math.round(RAMP_FTP_FACTOR * 100)} %)</dt>
          <dd className="metric font-mono text-3xl font-bold text-accent">{suggestedFtp} W</dd>
        </div>
        {previousFtp != null && (
          <div>
            <dt className="text-xs uppercase tracking-wider text-label-2">FTP medido anterior</dt>
            <dd className="metric font-mono text-3xl font-bold text-label-2">{previousFtp} W</dd>
          </div>
        )}
      </dl>
      <form onSubmit={handleSave} className="mt-5 space-y-3">
        <label htmlFor="ramp-ftp" className="block text-sm text-label-2">
          FTP a guardar (W){edited ? " · editado" : ""}
        </label>
        <NumberInput
          id="ramp-ftp"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          step={1}
          aria-describedby={error ? "ramp-ftp-error" : undefined}
        />
        {error && (
          <p id="ramp-ftp-error" role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isPending}>
            {isPending ? "Guardando…" : "Guardar FTP"}
          </Button>
          <Button type="button" variant="ghost" onClick={handleDismiss} disabled={isPending}>
            Descartar
          </Button>
        </div>
      </form>
    </GlassCard>
  );
}
