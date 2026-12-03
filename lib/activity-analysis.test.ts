import { describe, expect, it } from "vitest";
import {
  allowedAnalysisNumbers,
  analyze,
  bandShare,
  buildAnalysisPrompt,
  buildContributionPoints,
  buildFactLines,
  buildFallbackAnalysis,
  chartPoints,
  decouplingPct,
  factsInputFrom,
  keyStats,
  minuteAverages,
  movingAverage,
  parseSeries,
  parseStoredAnalysis,
  powerCurveFromRaw,
  powerZonesFromRaw,
  powerZonesFromSeries,
  type ActivityDetailData,
  type ActivitySeries,
  type AnalysisContext,
} from "./activity-analysis";
import { ungroundedNumbers } from "./narrative";

/** Serie constante de `minutes` minutos, una muestra cada 5 s. */
function flat(minutes: number, power: number, hr: number): ActivitySeries {
  const n = (minutes * 60) / 5;
  return {
    t: Array.from({ length: n }, (_, i) => i * 5),
    power: Array.from({ length: n }, () => power),
    hr: Array.from({ length: n }, () => hr),
  };
}

const ctx = (over: Partial<AnalysisContext> = {}): AnalysisContext => ({
  kind: "z2",
  planned: true,
  plannedTss: 50,
  ftp: 200,
  z2Band: { low: 110, high: 130 },
  hrDiscountPct: 20,
  weekDoneTss: 100,
  weekPlannedTss: 200,
  acwr: 1.1,
  recommendation: "normal",
  rampFtp: null,
  rampBestMinute: null,
  ...over,
});

describe("parseSeries", () => {
  it("acepta series alineadas y descarta las que no lo están", () => {
    expect(parseSeries({ t: [0, 5, 10], power: [100, 110, 120] })).toEqual({ t: [0, 5, 10], power: [100, 110, 120] });
    expect(parseSeries({ t: [0, 5, 10], power: [100, 110] })).toBeNull();
    expect(parseSeries({ t: [0], power: [1] })).toBeNull();
    expect(parseSeries(null)).toBeNull();
    expect(parseSeries({ t: [0, 5], cadence: [80, 81] })).toBeNull();
  });
  it("convierte valores raros en null", () => {
    expect(parseSeries({ t: [0, 5], power: [100, "x"] })?.power).toEqual([100, null]);
  });
});

describe("zonas de potencia", () => {
  it("reparte el tiempo según el FTP (Coggan)", () => {
    const s: ActivitySeries = { t: [0, 10, 20, 30], power: [100, 130, 250, 100] };
    // FTP 200: 100 W = 50 % (Z1), 130 W = 65 % (Z2), 250 W = 125 % (Z6)
    const zones = powerZonesFromSeries(s, 200)!;
    expect(zones.find((z) => z.zone === 1)!.seconds).toBe(10);
    expect(zones.find((z) => z.zone === 2)!.seconds).toBe(10);
    expect(zones.find((z) => z.zone === 6)!.seconds).toBe(10);
    expect(zones.reduce((a, z) => a + z.pct, 0)).toBeCloseTo(100);
  });
  it("sin potencia o sin FTP no hay zonas; las paradas no cuentan", () => {
    expect(powerZonesFromSeries({ t: [0, 5], hr: [100, 100] }, 200)).toBeNull();
    expect(powerZonesFromSeries({ t: [0, 5, 10], power: [100, 100, 100] }, 0)).toBeNull();
    const withStop = powerZonesFromSeries({ t: [0, 10, 20, 30], power: [0, 0, 130, 130] }, 200)!;
    expect(withStop.find((z) => z.zone === 2)!.pct).toBe(100);
  });
  it("usa el resumen de Garmin si no hay serie", () => {
    const z = powerZonesFromRaw({ powerTimeInZone_1: 60, powerTimeInZone_2: 180 })!;
    expect(z[1].pct).toBe(75);
    expect(powerZonesFromRaw({})).toBeNull();
    expect(powerZonesFromRaw(null)).toBeNull();
  });
});

describe("curva de potencia", () => {
  it("solo las duraciones que existen", () => {
    const c = powerCurveFromRaw({ maxAvgPower_60: 287, maxAvgPower_300: 247.4, maxAvgPower_1200: 162 });
    expect(c.map((p) => [p.label, p.watts])).toEqual([["1 min", 287], ["5 min", 247], ["20 min", 162]]);
    expect(powerCurveFromRaw(null)).toEqual([]);
  });
});

describe("desacople", () => {
  it("0 % con ritmo y pulso constantes", () => {
    expect(decouplingPct(flat(40, 120, 130))).toBeCloseTo(0, 5);
  });
  it("positivo si el pulso deriva en la segunda mitad", () => {
    const s = flat(40, 120, 130);
    s.hr = s.hr!.map((h, i) => (i >= s.hr!.length / 2 ? 143 : h));
    expect(decouplingPct(s)).toBeCloseTo(9.1, 0);
  });
  it("null con menos de 20 min o sin pulso", () => {
    expect(decouplingPct(flat(15, 120, 130))).toBeNull();
    expect(decouplingPct({ t: flat(40, 120, 130).t, power: flat(40, 120, 130).power })).toBeNull();
  });
});

describe("banda y rampa", () => {
  it("reparte el tiempo por debajo, dentro y por encima", () => {
    const s: ActivitySeries = { t: [0, 10, 20, 30, 40], power: [90, 120, 120, 150, 150] };
    const b = bandShare(s, 110, 130)!;
    expect(b.below).toBeCloseTo(25);
    expect(b.inside).toBeCloseTo(50);
    expect(b.above).toBeCloseTo(25);
    expect(bandShare({ t: [0, 5], hr: [1, 2] }, 1, 2)).toBeNull();
  });
  it("medias por minuto completo", () => {
    const t = Array.from({ length: 180 }, (_, i) => i);
    const power = t.map((x) => (x < 60 ? 100 : x < 120 ? 150 : 200));
    expect(minuteAverages({ t, power })).toEqual([{ minute: 1, watts: 100 }, { minute: 2, watts: 150 }, { minute: 3, watts: 200 }]);
  });
});

describe("suavizado", () => {
  it("media móvil ignora huecos", () => {
    expect(movingAverage([1, 3, null, 5], 3)).toEqual([2, 2, 4, 5]);
    expect(movingAverage([1, 2], 1)).toEqual([1, 2]);
  });
  it("chartPoints devuelve minutos y vatios", () => {
    const p = chartPoints(flat(10, 120, 130));
    expect(p[0]).toEqual({ min: 0, power: 120, hr: 130 });
    expect(p.length).toBe(120);
  });
});

describe("cifras clave", () => {
  const input = { duration_minutes: "30.0", avg_power: "136.0", normalized_power: "172.0", tss: "33.7", avg_hr: 152, max_hr: 186, raw: { intensityFactor: 0.86, aerobicTrainingEffect: 3.1 } };
  it("calcula variabilidad y eficiencia", () => {
    const s = keyStats(input);
    expect(s.variabilityIndex).toBeCloseTo(1.265, 2);
    expect(s.efficiency).toBeCloseTo(172 / 152, 3);
    expect(s.intensityFactor).toBe(0.86);
    expect(s.aerobicEffect).toBe(3.1);
  });
  it("sin potencia no inventa nada", () => {
    const s = keyStats({ ...input, avg_power: null, normalized_power: null });
    expect(s.variabilityIndex).toBeNull();
    expect(s.efficiency).toBeNull();
  });
});

describe("qué aporta", () => {
  it("explica el tipo, la semana y la evolución", () => {
    const pts = buildContributionPoints(keyStats({ duration_minutes: 55, avg_power: 119, normalized_power: 122, tss: 31.6, avg_hr: 143, max_hr: 181, raw: null }), ctx());
    expect(pts.map((p) => p.title)).toEqual(["Para qué sirve este entreno", "Cómo encaja en la semana", "Qué cambia en tu evolución"]);
    expect(pts[1].body).toContain("32 TSS");
    expect(pts[1].body).toContain("100 de 200");
    expect(pts[1].body).toContain("pedía 50");
    expect(pts[2].body).toContain("20 %");
  });
  it("test de rampa: cita el FTP medido", () => {
    const pts = buildContributionPoints(keyStats({ duration_minutes: 30, avg_power: 136, normalized_power: 172, tss: 33.7, avg_hr: 152, max_hr: 186, raw: null }), ctx({ kind: "ramp_test", rampFtp: 215, rampBestMinute: 287, plannedTss: null }));
    expect(pts[2].body).toContain("215 W");
    expect(pts[2].body).toContain("287 W");
  });
  it("sin TSS no hay bloque de semana", () => {
    const pts = buildContributionPoints(keyStats({ duration_minutes: 20, avg_power: null, normalized_power: null, tss: null, avg_hr: 120, max_hr: 150, raw: null }), ctx({ kind: "other", planned: false, acwr: null }));
    expect(pts.map((p) => p.title)).toEqual(["Para qué sirve este entreno"]);
  });
});

describe("IA: datos, cifras permitidas y respaldo", () => {
  const data: ActivityDetailData = {
    activity: {
      id: 49,
      date: "2026-12-01",
      activityType: "cycling",
      name: "Z2",
      hrZoneSeconds: { z1: 300, z2: 1200, z3: 1500, z4: 300, z5: 0 },
      input: { duration_minutes: 55.3, avg_power: 119, normalized_power: 122, tss: 31.6, avg_hr: 143, max_hr: 181, raw: { maxAvgPower_300: 134, maxAvgPower_1200: 125 } },
    },
    session: { id: "s", status: "done", kind: "z2" },
    context: ctx(),
    series: flat(55, 119, 143),
    needsSeries: false,
    analysis: null,
  };
  const bundle = analyze(data);
  const input = factsInputFrom(data, bundle);
  const lines = buildFactLines(input);

  it("las líneas llevan las cifras reales", () => {
    const text = lines.join("\n");
    expect(text).toContain("TSS: 32");
    expect(text).toContain("Banda de zona 2 prescrita: 110-130 W");
    expect(text).toContain("Tiempo en la banda: 100 %");
    expect(text).toContain("Mejor potencia de 20 min: 125 W");
  });
  it("detecta cifras inventadas por la IA", () => {
    const allowed = allowedAnalysisNumbers(lines, bundle.points);
    expect(ungroundedNumbers("Rodaste 119 W con 143 ppm y sumaste 32 TSS.", allowed)).toEqual([]);
    expect(ungroundedNumbers("Rodaste a 250 W.", allowed)).toEqual([250]);
  });
  it("el prompt incluye los datos y prohíbe inventar", () => {
    const prompt = buildAnalysisPrompt(lines, bundle.points);
    expect(prompt).toContain("Potencia media: 119 W");
    expect(prompt).toContain("no inventes");
  });
  it("el respaldo usa solo datos propios", () => {
    const text = buildFallbackAnalysis(input);
    expect(text).toContain("55 min");
    expect(text).toContain("100 % del tiempo dentro de la banda");
    const allowed = allowedAnalysisNumbers(lines, bundle.points);
    expect(ungroundedNumbers(text, allowed)).toEqual([]);
  });
  it("sin serie, el análisis cae al resumen de Garmin", () => {
    const b = analyze({ ...data, series: null, activity: { ...data.activity, input: { ...data.activity.input, raw: { powerTimeInZone_2: 600 } } } });
    expect(b.powerZonesSource).toBe("garmin");
    expect(b.decoupling).toBeNull();
    expect(b.band).toBeNull();
  });
});

describe("parseStoredAnalysis", () => {
  it("solo vale si es de la misma actividad", () => {
    const stored = { text: "hola", source: "ai", generated_at: "2026-12-03T10:00:00Z", activity_id: 7 };
    expect(parseStoredAnalysis(stored, 7)?.text).toBe("hola");
    expect(parseStoredAnalysis(stored, 8)).toBeNull();
    expect(parseStoredAnalysis(null, 7)).toBeNull();
  });
});
