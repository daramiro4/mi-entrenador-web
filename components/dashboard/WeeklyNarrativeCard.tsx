import { GlassCard } from "@/components/ui/GlassCard";
import { splitNarrative } from "@/lib/dashboard-v2";
import type { WeeklyNarrative } from "@/lib/types";

/** Lectura semanal (narrativa IA, decisión 7): titular grande y el resto del texto debajo. */
export function WeeklyNarrativeCard({ narrative }: { narrative: Pick<WeeklyNarrative, "narrative"> | null }) {
  const split = narrative ? splitNarrative(narrative.narrative) : null;

  return (
    <GlassCard aria-labelledby="lectura-title" className="h-full sm:!p-7">
      <h2 id="lectura-title" className="eyebrow">Lectura semanal · escrita con IA</h2>
      {split ? (
        <>
          <p className="mt-2.5 text-[22px] font-bold leading-[1.2] tracking-[-0.025em] sm:text-[28px]">{split.headline}</p>
          {split.body && <p className="mt-2 max-w-[65ch] text-[17px] text-label-2">{split.body}</p>}
          <p className="mt-[18px] text-xs text-label-2">Redactado a partir de los datos de tu semana; puede equivocarse.</p>
        </>
      ) : (
        <p className="mt-3 max-w-[65ch] text-[15px] text-label-2">
          Aún no hay lectura semanal: se generará al cerrar la semana, con el resumen de tu TSS y tus sesiones.
        </p>
      )}
    </GlassCard>
  );
}
