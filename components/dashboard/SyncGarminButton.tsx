"use client";

import { useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { syncFromGarminAction } from "@/app/dashboard/garmin-sync-actions";
import { Button } from "@/components/ui/Button";
import { fatigueView } from "@/lib/dashboard-v2";
import type { FatigueRecommendation } from "@/lib/types";

type Mode = "idle" | "done" | "error";

/**
 * `icon`: solo icono de 44 px (cabecera móvil), el resultado debajo en una línea.
 * `compact`: píldora secundaria con texto (cabecera de escritorio).
 */
export function SyncGarminButton({ compact = false, icon = false }: { compact?: boolean; icon?: boolean }) {
  const [isPending, startTransition] = useTransition();
  const [mode, setMode] = useState<Mode>("idle");
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleClick = () => {
    setError(null);
    startTransition(async () => {
      const result = await syncFromGarminAction();
      if (!result.ok) {
        setMode("error");
        setError(result.error);
        return;
      }

      const activityLabel =
        result.activitiesSynced === 1
          ? "1 actividad"
          : `${result.activitiesSynced ?? 0} actividades`;
      const recommendation = result.fatigue?.recommendation as FatigueRecommendation | undefined;
      const fatigueLabel = fatigueView(recommendation ?? null)?.word ?? null;

      setSummary(fatigueLabel ? `${activityLabel} · ${fatigueLabel}` : activityLabel);
      setMode("done");
    });
  };

  if (icon) {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={handleClick}
          disabled={isPending}
          aria-label={isPending ? "Actualizando desde Garmin" : "Actualizar desde Garmin"}
          className="-mr-2 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-accent hover:bg-fill disabled:opacity-60"
        >
          <RefreshCw size={22} strokeWidth={2} aria-hidden="true" className={isPending ? "animate-spin" : ""} />
        </button>
        {mode === "done" && summary && (
          <span className="absolute right-0 top-full whitespace-nowrap text-xs text-label-2" role="status">Sincronizado · {summary}</span>
        )}
        {mode === "error" && error && (
          <span className="absolute right-0 top-full w-64 text-right text-xs text-danger" role="alert">{error}</span>
        )}
      </div>
    );
  }

  if (compact) {
    return (
      <div className="flex flex-col items-end gap-1">
        <Button
          type="button"
          variant="volt"
          onClick={handleClick}
          disabled={isPending}
          aria-label="Actualizar desde Garmin"
          className="!min-h-11 !px-[18px] gap-2 !text-[15px] !font-medium"
        >
          <RefreshCw size={18} strokeWidth={2} aria-hidden="true" className={isPending ? "animate-spin" : ""} />
          {isPending ? "Actualizando…" : "Actualizar desde Garmin"}
        </Button>
        {mode === "done" && summary && (
          <span className="text-xs text-label-2" role="status">Sincronizado · {summary}</span>
        )}
        {mode === "error" && error && <span className="text-xs text-danger" role="alert">{error}</span>}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center sm:items-start gap-1">
      <Button
        type="button"
        variant="volt"
        onClick={handleClick}
        disabled={isPending}
      >
        {isPending ? "Sincronizando..." : "Actualizar desde Garmin"}
      </Button>
      {mode === "done" && summary && (
        <span className="text-xs text-label-2">Sincronizado · {summary}</span>
      )}
      {mode === "error" && error && <span className="text-xs text-danger">{error}</span>}
    </div>
  );
}
