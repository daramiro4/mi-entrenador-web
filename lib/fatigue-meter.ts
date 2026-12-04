import type { FatigueRecommendation } from "./types";

/**
 * Medidor lineal de fatiga (decisión 6: solo presentación). El TRAMO lo decide siempre
 * `fatigue_index.recommendation`; el ACWR solo afina la posición del marcador DENTRO del tramo y nunca se
 * muestra en la vista principal. Si el ACWR contradice al tramo (p. ej. "precaucion" por HRV con un ACWR
 * normal), el marcador se queda en el borde del tramo de la recomendación, nunca cruza a otro.
 */

/** Proporción de los tres tramos (verde/ámbar/rosa) = 5:3:2. */
export const METER_SEGMENTS: { key: FatigueRecommendation; label: string; weight: number }[] = [
  { key: "normal", label: "Recuperado", weight: 5 },
  { key: "precaucion", label: "Cuidado", weight: 3 },
  { key: "descanso", label: "Descanso", weight: 2 },
];

/**
 * Umbrales del ACWR que usa el bot (`mi-entrenador-garmin/api/acwr.py`: PRECAUTION_RATIO / REST_RATIO), copiados
 * aquí solo para colocar el marcador. Los extremos (0,5 y 2,0) son el rango visible del medidor.
 */
export const METER_ACWR_RANGES: Record<FatigueRecommendation, [number, number]> = {
  normal: [0.5, 1.3],
  precaucion: [1.3, 1.5],
  descanso: [1.5, 2.0],
};

/** Margen para que el marcador no toque el borde de su tramo (fracción del ancho total). */
const EDGE = 0.04;

export interface MeterSegmentRange {
  key: FatigueRecommendation;
  label: string;
  start: number;
  end: number;
}

export function meterSegmentRanges(): MeterSegmentRange[] {
  const total = METER_SEGMENTS.reduce((a, s) => a + s.weight, 0);
  let acc = 0;
  return METER_SEGMENTS.map((s) => {
    const start = acc / total;
    acc += s.weight;
    return { key: s.key, label: s.label, start, end: acc / total };
  });
}

export function meterSegmentIndex(recommendation: FatigueRecommendation): 0 | 1 | 2 {
  return recommendation === "normal" ? 0 : recommendation === "precaucion" ? 1 : 2;
}

/**
 * Posición del marcador (0-1) a partir de la recomendación y, si hay, del ACWR. Sin ACWR, el centro del tramo.
 * Devuelve null si no hay recomendación.
 */
export function meterPosition(recommendation: FatigueRecommendation | null, acwr: number | null): number | null {
  if (!recommendation) return null;
  const seg = meterSegmentRanges()[meterSegmentIndex(recommendation)];
  const lo = seg.start + EDGE;
  const hi = seg.end - EDGE;
  if (acwr == null || !Number.isFinite(acwr)) return (seg.start + seg.end) / 2;
  const [min, max] = METER_ACWR_RANGES[recommendation];
  const t = Math.min(1, Math.max(0, (acwr - min) / (max - min)));
  return lo + t * (hi - lo);
}
