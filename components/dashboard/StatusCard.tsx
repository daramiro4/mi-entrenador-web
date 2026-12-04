"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { fatigueView } from "@/lib/dashboard-v2";
import type { FatigueIndexRow, FatigueRecommendation } from "@/lib/types";
import { FatigueMeter } from "./FatigueMeter";

const fmt = (v: number | null, digits = 2) => (v == null ? "—" : Number(v).toFixed(digits).replace(".", ","));

/**
 * "Tu estado": frase humana grande + medidor lineal + motivo (fatigue_index.notes).
 * Tocar el medidor despliega el ratio ACWR y las cargas (decisión 6: el número solo al tocar).
 */
export function StatusCard({ fatigueIndex }: { fatigueIndex: FatigueIndexRow | null }) {
  const [open, setOpen] = useState(false);
  const recommendation = (fatigueIndex?.recommendation as FatigueRecommendation | null) ?? null;
  const view = fatigueView(recommendation);
  const acwr = fatigueIndex?.acwr_ratio != null ? Number(fatigueIndex.acwr_ratio) : null;

  return (
    <GlassCard aria-labelledby="estado-title" className="flex h-full flex-col">
      <h2 id="estado-title" className="eyebrow">Tu estado</h2>
      {view ? (
        <>
          <p className="title-xl mt-3.5">{view.word}</p>
          <p className="mt-1 text-[15px] text-label-2">{view.subtext}</p>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="estado-detalle"
            className="-mx-2 mt-6 block w-[calc(100%+16px)] cursor-pointer rounded-[14px] px-2 pb-1 pt-3 text-left hover:bg-fill/50"
          >
            <span className="sr-only">{open ? "Ocultar detalle de la carga" : "Ver detalle de la carga"}</span>
            <FatigueMeter recommendation={recommendation} acwr={acwr} />
          </button>
          {fatigueIndex?.notes && !open && <p className="mt-4 text-sm text-label-2">{fatigueIndex.notes}</p>}
          <div id="estado-detalle" hidden={!open}>
            {fatigueIndex && (
              <div className="mt-4 border-t border-separator pt-3">
                <dl className="grid grid-cols-3 gap-3 text-center">
                  <div>
                    <dt className="text-xs text-label-2">Ratio ACWR</dt>
                    <dd className="text-lg font-semibold">{fmt(fatigueIndex.acwr_ratio)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-label-2">Carga aguda</dt>
                    <dd className="text-lg font-semibold">{fmt(fatigueIndex.acute_load, 0)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-label-2">Carga crónica</dt>
                    <dd className="text-lg font-semibold">{fmt(fatigueIndex.chronic_load, 0)}</dd>
                  </div>
                </dl>
                {fatigueIndex.notes && <p className="mt-3 text-sm text-label-2">{fatigueIndex.notes}</p>}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="estado-detalle"
            className="mt-auto inline-flex min-h-11 cursor-pointer items-center gap-1 self-start pt-2 text-sm font-medium text-accent"
          >
            {open ? "Ocultar detalle" : "Ver detalle"}
            <ChevronDown size={16} aria-hidden="true" className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        </>
      ) : (
        <p className="mt-3 text-[15px] text-label-2">Sin datos aún: aparecerá cuando Garmin sincronice tu carga.</p>
      )}
    </GlassCard>
  );
}
