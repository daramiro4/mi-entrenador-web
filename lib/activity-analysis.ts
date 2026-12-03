/**
 * Análisis de UN entreno hecho: zonas, curva de potencia, desacople, cumplimiento de la banda y el "qué aporta".
 *
 * Todo es puro (sin Supabase ni IA) para poder testearlo. La serie temporal (vatios/pulso) es opcional: sin ella
 * se usa el resumen de Garmin (`raw_data`), que ya trae el tiempo por zona y la curva de potencia.
 */

/** Serie guardada en `activity_details.series`; los huecos son null y todas las listas van alineadas con `t`. */
export interface ActivitySeries {
  /** Segundos desde el inicio. */
  t: number[];
  power?: (number | null)[];
  hr?: (number | null)[];
  cadence?: (number | null)[];
}

export function parseSeries(value: unknown): ActivitySeries | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (!Array.isArray(v.t) || v.t.length < 2 || !v.t.every((n) => typeof n === "number")) return null;
  const list = (x: unknown): (number | null)[] | undefined =>
    Array.isArray(x) && x.length === (v.t as unknown[]).length
      ? x.map((n) => (typeof n === "number" && Number.isFinite(n) ? n : null))
      : undefined;
  const power = list(v.power);
  const hr = list(v.hr);
  if (!power && !hr) return null;
  const cadence = list(v.cadence);
  return { t: v.t as number[], ...(power ? { power } : {}), ...(hr ? { hr } : {}), ...(cadence ? { cadence } : {}) };
}

// ---------------------------------------------------------------------------------------------------------------
// Zonas de potencia
// ---------------------------------------------------------------------------------------------------------------

export interface PowerZoneDef {
  zone: number;
  name: string;
  /** Límite superior como fracción del FTP (la última zona no tiene). */
  upperPct: number;
}

/** Zonas clásicas de Coggan sobre el FTP. */
export const POWER_ZONES: PowerZoneDef[] = [
  { zone: 1, name: "Recuperación", upperPct: 0.55 },
  { zone: 2, name: "Resistencia", upperPct: 0.75 },
  { zone: 3, name: "Tempo", upperPct: 0.9 },
  { zone: 4, name: "Umbral", upperPct: 1.05 },
  { zone: 5, name: "VO2max", upperPct: 1.2 },
  { zone: 6, name: "Anaeróbica", upperPct: 1.5 },
  { zone: 7, name: "Neuromuscular", upperPct: Infinity },
];

export interface ZoneShare {
  zone: number;
  name: string;
  seconds: number;
  /** 0-100. */
  pct: number;
}

function toShares(names: string[], seconds: number[]): ZoneShare[] {
  const total = seconds.reduce((a, b) => a + b, 0);
  return seconds.map((s, i) => ({ zone: i + 1, name: names[i], seconds: Math.round(s), pct: total > 0 ? (s / total) * 100 : 0 }));
}

/** Segundos que representa cada muestra (hasta la siguiente; los huecos largos se acotan para no inflar una zona). */
function sampleSeconds(series: ActivitySeries): number[] {
  const { t } = series;
  return t.map((x, i) => (i < t.length - 1 ? Math.min(Math.max(t[i + 1] - x, 0), 10) : 0));
}

/** Tiempo en cada zona de potencia a partir de la serie y el FTP. Las muestras sin potencia (parada) no cuentan. */
export function powerZonesFromSeries(series: ActivitySeries, ftp: number): ZoneShare[] | null {
  if (!series.power || !(ftp > 0)) return null;
  const secs = new Array<number>(POWER_ZONES.length).fill(0);
  const dt = sampleSeconds(series);
  series.power.forEach((p, i) => {
    if (p == null || p <= 0) return;
    const idx = POWER_ZONES.findIndex((z) => p <= z.upperPct * ftp);
    secs[idx === -1 ? POWER_ZONES.length - 1 : idx] += dt[i];
  });
  if (secs.every((s) => s === 0)) return null;
  return toShares(POWER_ZONES.map((z) => z.name), secs);
}

/** Tiempo por zona que ya trae Garmin (`powerTimeInZone_1..7`, con las zonas de su propio FTP). */
export function powerZonesFromRaw(raw: Record<string, unknown> | null | undefined): ZoneShare[] | null {
  if (!raw) return null;
  const secs = POWER_ZONES.map((_, i) => {
    const v = raw[`powerTimeInZone_${i + 1}`];
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  });
  if (secs.every((s) => s == null)) return null;
  const filled = secs.map((s) => s ?? 0);
  if (filled.every((s) => s === 0)) return null;
  return toShares(POWER_ZONES.map((z) => z.name), filled);
}

export const HR_ZONE_NAMES = ["Muy suave", "Suave", "Aeróbica", "Umbral", "Máximo"];

export function hrZonesFromSummary(input: unknown): ZoneShare[] | null {
  if (!input || typeof input !== "object") return null;
  const z = input as Record<string, unknown>;
  const secs = ["z1", "z2", "z3", "z4", "z5"].map((k) => (typeof z[k] === "number" ? (z[k] as number) : 0));
  if (secs.every((s) => s === 0)) return null;
  return toShares(HR_ZONE_NAMES, secs);
}

// ---------------------------------------------------------------------------------------------------------------
// Curva de potencia, rampa, desacople, banda
// ---------------------------------------------------------------------------------------------------------------

export const CURVE_DURATIONS: { seconds: number; label: string }[] = [
  { seconds: 5, label: "5 s" },
  { seconds: 30, label: "30 s" },
  { seconds: 60, label: "1 min" },
  { seconds: 300, label: "5 min" },
  { seconds: 600, label: "10 min" },
  { seconds: 1200, label: "20 min" },
  { seconds: 1800, label: "30 min" },
];

export interface CurvePoint {
  seconds: number;
  label: string;
  watts: number;
}

/** Mejor potencia media por duración en ESTA salida (resumen de Garmin). Solo las duraciones que cubre la salida. */
export function powerCurveFromRaw(raw: Record<string, unknown> | null | undefined): CurvePoint[] {
  if (!raw) return [];
  const out: CurvePoint[] = [];
  for (const d of CURVE_DURATIONS) {
    const v = raw[`maxAvgPower_${d.seconds}`];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) out.push({ ...d, watts: Math.round(v) });
  }
  return out;
}

export interface RampStep {
  minute: number;
  watts: number;
}

/** Vatios medios de cada minuto completo (para dibujar la escalera de la rampa). */
export function minuteAverages(series: ActivitySeries): RampStep[] {
  if (!series.power) return [];
  const buckets = new Map<number, { sum: number; n: number }>();
  series.t.forEach((t, i) => {
    const p = series.power![i];
    if (p == null) return;
    const m = Math.floor(t / 60);
    const b = buckets.get(m) ?? { sum: 0, n: 0 };
    b.sum += p;
    b.n += 1;
    buckets.set(m, b);
  });
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .filter(([, b]) => b.n >= 3)
    .map(([m, b]) => ({ minute: m + 1, watts: Math.round(b.sum / b.n) }));
}

/**
 * Desacople potencia/pulso (%): cuánto cae la eficiencia (vatios por pulsación) de la segunda mitad respecto de la
 * primera. Menos de ~5 % es un ritmo aeróbico bien sostenido; más indica deriva cardíaca (calor, fatiga, ritmo alto).
 * Solo con ≥ 20 min de pedaleo con potencia y pulso, porque en menos tiempo es ruido.
 */
export function decouplingPct(series: ActivitySeries): number | null {
  if (!series.power || !series.hr) return null;
  const pairs: { t: number; p: number; h: number }[] = [];
  series.t.forEach((t, i) => {
    const p = series.power![i];
    const h = series.hr![i];
    if (p != null && h != null && p > 0 && h > 40) pairs.push({ t, p, h });
  });
  if (pairs.length < 120) return null;
  const span = pairs[pairs.length - 1].t - pairs[0].t;
  if (span < 20 * 60) return null;
  const mid = pairs[0].t + span / 2;
  const efOf = (rows: typeof pairs) => {
    if (rows.length === 0) return null;
    const p = rows.reduce((a, r) => a + r.p, 0) / rows.length;
    const h = rows.reduce((a, r) => a + r.h, 0) / rows.length;
    return p / h;
  };
  const first = efOf(pairs.filter((r) => r.t < mid));
  const second = efOf(pairs.filter((r) => r.t >= mid));
  if (first == null || second == null || first <= 0) return null;
  return ((first - second) / first) * 100;
}

export interface BandShare {
  below: number;
  inside: number;
  above: number;
}

/** % del tiempo pedaleando por debajo, dentro y por encima de la banda de vatios prescrita (se ignoran las paradas). */
export function bandShare(series: ActivitySeries, low: number, high: number): BandShare | null {
  if (!series.power) return null;
  const dt = sampleSeconds(series);
  let below = 0;
  let inside = 0;
  let above = 0;
  series.power.forEach((p, i) => {
    if (p == null || p <= 0) return;
    if (p < low) below += dt[i];
    else if (p > high) above += dt[i];
    else inside += dt[i];
  });
  const total = below + inside + above;
  if (total <= 0) return null;
  return { below: (below / total) * 100, inside: (inside / total) * 100, above: (above / total) * 100 };
}

// ---------------------------------------------------------------------------------------------------------------
// Cifras clave
// ---------------------------------------------------------------------------------------------------------------

export interface KeyStats {
  durationMin: number | null;
  avgPower: number | null;
  normalizedPower: number | null;
  /** NP / potencia media: 1,00 = ritmo constante; > 1,10 = muy irregular. */
  variabilityIndex: number | null;
  avgHr: number | null;
  maxHr: number | null;
  tss: number | null;
  intensityFactor: number | null;
  /** NP / pulso medio: vatios por pulsación, comparable entre salidas aeróbicas. */
  efficiency: number | null;
  aerobicEffect: number | null;
  anaerobicEffect: number | null;
  cadence: number | null;
}

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export interface ActivityInput {
  duration_minutes: number | string | null;
  avg_power: number | string | null;
  normalized_power: number | string | null;
  tss: number | string | null;
  avg_hr: number | string | null;
  max_hr: number | string | null;
  raw: Record<string, unknown> | null;
}

export function keyStats(a: ActivityInput): KeyStats {
  const avgPower = num(a.avg_power);
  const np = num(a.normalized_power);
  const avgHr = num(a.avg_hr);
  const vi = avgPower && np ? np / avgPower : null;
  const efSource = np ?? avgPower;
  return {
    durationMin: num(a.duration_minutes),
    avgPower,
    normalizedPower: np,
    variabilityIndex: vi,
    avgHr,
    maxHr: num(a.max_hr),
    tss: num(a.tss),
    intensityFactor: num(a.raw?.intensityFactor),
    efficiency: efSource && avgHr ? efSource / avgHr : null,
    aerobicEffect: num(a.raw?.aerobicTrainingEffect),
    anaerobicEffect: num(a.raw?.anaerobicTrainingEffect),
    cadence: num(a.raw?.averageBikingCadenceInRevPerMinute),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Contexto y "qué aporta"
// ---------------------------------------------------------------------------------------------------------------

export type SessionKind = "z2" | "quality" | "ramp_test" | "strength" | "other";

export interface AnalysisContext {
  kind: SessionKind;
  /** Estaba en el plan (hay sesión enlazada). */
  planned: boolean;
  plannedTss: number | null;
  /** FTP con el que se evalúa (el vigente ese día). */
  ftp: number | null;
  z2Band: { low: number; high: number } | null;
  hrDiscountPct: number;
  /** Semana de la actividad: TSS hecho (incluye esta salida) y TSS planificado. */
  weekDoneTss: number;
  weekPlannedTss: number;
  /** ACWR y recomendación del día de la salida (de `fatigue_index`). */
  acwr: number | null;
  recommendation: string | null;
  /** Resultado guardado de un test de rampa. */
  rampFtp: number | null;
  rampBestMinute: number | null;
}

export interface ContributionPoint {
  title: string;
  body: string;
}

const round = (n: number) => Math.round(n);

const PURPOSE: Record<SessionKind, string> = {
  z2: "Las salidas de zona 2 construyen tu base aeróbica: entrenan al cuerpo a producir energía de forma eficiente y a recuperarse mejor entre sesiones duras. Se hacen suaves a propósito; si pasan a ser un esfuerzo, dejan de cumplir su función.",
  quality: "Las sesiones de calidad empujan tu umbral y tu potencia aeróbica máxima: son el estímulo que hace subir el FTP. Funcionan porque se hacen con piernas frescas y se pagan con descanso después.",
  ramp_test: "El test de rampa mide tu FTP: subes la potencia cada minuto hasta que no puedes más, y el mejor minuto fija tu nivel. Con ese número se calculan todas tus zonas y vatios.",
  strength: "La fuerza protege articulaciones y sostiene la potencia cuando te cansas. Se programa lejos de las sesiones intensas de bici para que no se estorben.",
  other: "Esta actividad no estaba en el plan, pero suma carga igual: el cuerpo no distingue entre una salida planificada y otro deporte.",
};

/** Las 3 ideas deterministas de "qué aporta": para qué sirve, cómo encaja en la semana y qué cambia en tu evolución. */
export function buildContributionPoints(stats: KeyStats, ctx: AnalysisContext): ContributionPoint[] {
  const points: ContributionPoint[] = [{ title: "Para qué sirve este entreno", body: PURPOSE[ctx.kind] }];

  if (stats.tss != null) {
    const share = ctx.weekDoneTss > 0 ? round((stats.tss / ctx.weekDoneTss) * 100) : null;
    const target = ctx.weekPlannedTss > 0 ? `Llevas ${round(ctx.weekDoneTss)} de ${round(ctx.weekPlannedTss)} TSS de la semana` : `Llevas ${round(ctx.weekDoneTss)} TSS esta semana`;
    points.push({
      title: "Cómo encaja en la semana",
      body: `Sumó ${round(stats.tss)} TSS${share != null && share < 100 ? ` (el ${share} % de lo que llevas)` : ""}. ${target}.${
        ctx.plannedTss != null && ctx.plannedTss > 0 ? ` La sesión pedía ${round(ctx.plannedTss)}: ${stats.tss >= ctx.plannedTss * 0.9 ? "cumplida" : `te quedaste en el ${round((stats.tss / ctx.plannedTss) * 100)} %`}.` : ""
      }`,
    });
  }

  const evolution: string[] = [];
  if (ctx.kind === "ramp_test" && ctx.rampFtp != null) {
    evolution.push(`El test fijó tu FTP en ${ctx.rampFtp} W${ctx.rampBestMinute != null ? ` (el 75 % de tu mejor minuto, ${ctx.rampBestMinute} W)` : ""}. Desde aquí se recalculan tus zonas.`);
  } else if (stats.tss != null) {
    evolution.push(`Esta carga suma ${(stats.tss / 28).toFixed(1).replace(".", ",")} puntos a tu carga crónica de 28 días (tu forma de fondo).`);
  }
  if (ctx.kind === "z2" && ctx.hrDiscountPct > 0) {
    evolution.push(`Tu pulso se dispara a ritmos más altos, por eso los vatios de la zona 2 llevan un descuento del ${ctx.hrDiscountPct} %: se retira cuando el pulso se mantenga estable.`);
  }
  if (ctx.acwr != null) {
    evolution.push(`Ese día tu ratio de carga aguda/crónica era ${ctx.acwr.toFixed(2).replace(".", ",")}${ctx.acwr > 1.3 ? ", por encima de lo recomendable" : ctx.acwr < 0.8 ? ", bajo (hay margen para cargar más)" : ", en rango"}.`);
  }
  if (evolution.length > 0) points.push({ title: "Qué cambia en tu evolución", body: evolution.join(" ") });
  return points;
}

// ---------------------------------------------------------------------------------------------------------------
// Datos para la IA, comprobación de cifras y texto de respaldo
// ---------------------------------------------------------------------------------------------------------------

export interface AnalysisFactsInput {
  date: string;
  stats: KeyStats;
  ctx: AnalysisContext;
  powerZones: ZoneShare[] | null;
  hrZones: ZoneShare[] | null;
  decoupling: number | null;
  band: BandShare | null;
  curve: CurvePoint[];
}

const TYPE_TEXT: Record<SessionKind, string> = {
  z2: "Zona 2 (base aeróbica)",
  quality: "Sesión de calidad (intervalos)",
  ramp_test: "Test de rampa para medir el FTP",
  strength: "Fuerza",
  other: "Actividad fuera del plan",
};

const fmt1 = (n: number) => n.toFixed(1).replace(".", ",");

/** Líneas de datos que se le dan a la IA (y de las que sale la lista de cifras permitidas). */
export function buildFactLines(input: AnalysisFactsInput): string[] {
  const { stats: s, ctx } = input;
  const lines: string[] = [`Tipo: ${TYPE_TEXT[ctx.kind]}`, `Fecha: ${input.date}`];
  if (s.durationMin != null) lines.push(`Duración: ${round(s.durationMin)} min`);
  if (s.tss != null) lines.push(`TSS: ${round(s.tss)}`);
  if (ctx.plannedTss != null && ctx.planned) lines.push(`TSS planificado: ${round(ctx.plannedTss)}`);
  if (s.avgPower != null) lines.push(`Potencia media: ${round(s.avgPower)} W`);
  if (s.normalizedPower != null) lines.push(`Potencia normalizada: ${round(s.normalizedPower)} W`);
  if (s.variabilityIndex != null) lines.push(`Índice de variabilidad: ${s.variabilityIndex.toFixed(2)}`);
  if (s.avgHr != null) lines.push(`Pulso medio: ${round(s.avgHr)} ppm`);
  if (s.maxHr != null) lines.push(`Pulso máximo: ${round(s.maxHr)} ppm`);
  if (ctx.ftp != null) lines.push(`FTP vigente: ${ctx.ftp} W`);
  if (ctx.z2Band) lines.push(`Banda de zona 2 prescrita: ${ctx.z2Band.low}-${ctx.z2Band.high} W`);
  if (ctx.kind === "z2" && ctx.hrDiscountPct > 0) lines.push(`Descuento por pulso vigente: ${ctx.hrDiscountPct} %`);
  if (input.band) {
    lines.push(`Tiempo en la banda: ${round(input.band.inside)} %, por debajo ${round(input.band.below)} %, por encima ${round(input.band.above)} %`);
  }
  if (input.decoupling != null) lines.push(`Desacople potencia/pulso: ${fmt1(input.decoupling)} %`);
  if (input.powerZones) lines.push(`Tiempo por zona de potencia: ${input.powerZones.filter((z) => z.pct >= 1).map((z) => `Z${z.zone} ${round(z.pct)} %`).join(", ")}`);
  if (input.hrZones) lines.push(`Tiempo por zona de pulso: ${input.hrZones.filter((z) => z.pct >= 1).map((z) => `Z${z.zone} ${round(z.pct)} %`).join(", ")}`);
  if (s.aerobicEffect != null) lines.push(`Efecto de entrenamiento aeróbico: ${fmt1(s.aerobicEffect)}`);
  if (s.anaerobicEffect != null) lines.push(`Efecto de entrenamiento anaeróbico: ${fmt1(s.anaerobicEffect)}`);
  const best = (sec: number) => input.curve.find((c) => c.seconds === sec);
  for (const [sec, label] of [[60, "1 min"], [300, "5 min"], [1200, "20 min"]] as const) {
    const c = best(sec);
    if (c) lines.push(`Mejor potencia de ${label}: ${c.watts} W`);
  }
  lines.push(`TSS de la semana hasta ahora: ${round(ctx.weekDoneTss)}${ctx.weekPlannedTss > 0 ? ` de ${round(ctx.weekPlannedTss)} planificados` : ""}`);
  if (ctx.acwr != null) lines.push(`Ratio de carga aguda/crónica ese día: ${ctx.acwr.toFixed(2).replace(".", ",")}`);
  if (ctx.rampFtp != null) lines.push(`FTP medido en el test: ${ctx.rampFtp} W${ctx.rampBestMinute != null ? ` (mejor minuto ${ctx.rampBestMinute} W)` : ""}`);
  return lines;
}

export function buildAnalysisPrompt(lines: string[], points: ContributionPoint[]): string {
  return `
Eres un entrenador personal de ciclismo que explica a la persona, con cariño y sin jerga, qué ha pasado en su entreno y por qué importa. Habla directamente (tú), en español.

Datos del entreno (son los únicos que puedes usar):
${lines.map((l) => `- ${l}`).join("\n")}

Ideas que ya se muestran en pantalla (no las repitas, conéctalas):
${points.map((p) => `- ${p.title}: ${p.body}`).join("\n")}

Escribe un análisis didáctico de unas 110 palabras en 3 párrafos cortos:
1. Qué salió bien (con una cifra concreta de los datos).
2. Qué hay que vigilar o mejorar, explicado de forma sencilla (por ejemplo qué significa el desacople o el pulso respecto a los vatios), solo si los datos lo justifican.
3. Qué aporta esta sesión al plan y a su evolución, y qué hacer en la próxima parecida.

Reglas:
- Usa solo cifras de los datos; no inventes ninguna. Si falta algo, no lo menciones.
- No des consejos médicos. Sin listas ni títulos, solo texto en párrafos. No uses emojis.
`.trim();
}

/** Cifras que el texto generado puede usar: las de los datos (y las pequeñas, para contar). */
export function allowedAnalysisNumbers(lines: string[], points: ContributionPoint[]): Set<number> {
  const allowed = new Set<number>([0, 1, 2, 3, 4, 5, 6, 7]);
  const text = [...lines, ...points.map((p) => `${p.title} ${p.body}`)].join("\n");
  for (const m of text.matchAll(/\d+(?:[.,]\d+)?/g)) allowed.add(Number(m[0].replace(",", ".")));
  return allowed;
}

/** Resumen sin IA, solo con los datos: se usa si Gemini falla o se inventa cifras. */
export function buildFallbackAnalysis(input: AnalysisFactsInput): string {
  const { stats: s, ctx } = input;
  const parts: string[] = [];
  const dur = s.durationMin != null ? `${round(s.durationMin)} min` : null;
  const power = s.avgPower != null ? `a ${round(s.avgPower)} W de media` : null;
  parts.push(`Hiciste ${[dur, power].filter(Boolean).join(" ") || "este entreno"}${s.tss != null ? ` y sumaste ${round(s.tss)} TSS` : ""}.`);
  if (input.band) {
    parts.push(`Pasaste el ${round(input.band.inside)} % del tiempo dentro de la banda de potencia prescrita.`);
  }
  if (input.decoupling != null) {
    parts.push(
      input.decoupling <= 5
        ? `El desacople fue del ${fmt1(input.decoupling)} %: el pulso se mantuvo estable respecto a los vatios.`
        : `El desacople fue del ${fmt1(input.decoupling)} %: el pulso subió más de lo normal para los mismos vatios, señal de cansancio o de ritmo alto.`,
    );
  }
  if (ctx.kind === "ramp_test" && ctx.rampFtp != null) parts.push(`El test fijó tu FTP en ${ctx.rampFtp} W.`);
  return parts.join(" ");
}

/** Texto guardado en `activity_details.analysis`. `activity_id` evita enseñar un análisis de otra actividad. */
export interface StoredAnalysis {
  text: string;
  source: "ai" | "fallback";
  generated_at: string;
  activity_id: number;
}

export function parseStoredAnalysis(value: unknown, activityId: number): StoredAnalysis | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<StoredAnalysis>;
  if (typeof v.text !== "string" || v.activity_id !== activityId) return null;
  return { text: v.text, source: v.source === "ai" ? "ai" : "fallback", generated_at: String(v.generated_at ?? ""), activity_id: activityId };
}

// ---------------------------------------------------------------------------------------------------------------
// Paquete completo que viaja del servidor al panel
// ---------------------------------------------------------------------------------------------------------------

/** Subconjunto de `raw_data` de Garmin que usa el panel (el resto no hace falta mandarlo al navegador). */
export const RAW_KEYS = [
  "activityName",
  "intensityFactor",
  "aerobicTrainingEffect",
  "anaerobicTrainingEffect",
  "trainingEffectLabel",
  "averageBikingCadenceInRevPerMinute",
  "maxPower",
  ...CURVE_DURATIONS.map((d) => `maxAvgPower_${d.seconds}`),
  ...POWER_ZONES.map((z) => `powerTimeInZone_${z.zone}`),
] as const;

export interface ActivityDetailData {
  activity: {
    id: number;
    date: string;
    activityType: string;
    name: string | null;
    hrZoneSeconds: unknown;
    input: ActivityInput;
  };
  session: { id: string; status: string; kind: SessionKind } | null;
  context: AnalysisContext;
  series: ActivitySeries | null;
  /** Salida con potencia o pulso cuya serie aún no se ha descargado de Garmin. */
  needsSeries: boolean;
  analysis: StoredAnalysis | null;
}

export interface AnalysisBundle {
  stats: KeyStats;
  powerZones: ZoneShare[] | null;
  /** "series": con los vatios reales y el FTP vigente; "garmin": con las zonas del propio Garmin. */
  powerZonesSource: "series" | "garmin" | null;
  hrZones: ZoneShare[] | null;
  curve: CurvePoint[];
  decoupling: number | null;
  band: BandShare | null;
  rampSteps: RampStep[];
  points: ContributionPoint[];
}

export function analyze(data: ActivityDetailData): AnalysisBundle {
  const { activity, context: ctx, series } = data;
  const stats = keyStats(activity.input);
  const fromSeries = series && ctx.ftp != null ? powerZonesFromSeries(series, ctx.ftp) : null;
  const fromRaw = fromSeries ? null : powerZonesFromRaw(activity.input.raw);
  const isRamp = ctx.kind === "ramp_test";
  return {
    stats,
    powerZones: fromSeries ?? fromRaw,
    powerZonesSource: fromSeries ? "series" : fromRaw ? "garmin" : null,
    hrZones: hrZonesFromSummary(activity.hrZoneSeconds),
    curve: powerCurveFromRaw(activity.input.raw),
    // El desacople no tiene sentido en una rampa (la potencia sube a propósito) ni en una salida de calidad con intervalos.
    decoupling: series && ctx.kind === "z2" ? decouplingPct(series) : null,
    band: series && ctx.z2Band ? bandShare(series, ctx.z2Band.low, ctx.z2Band.high) : null,
    rampSteps: series && isRamp ? minuteAverages(series) : [],
    points: buildContributionPoints(stats, ctx),
  };
}

export function factsInputFrom(data: ActivityDetailData, bundle: AnalysisBundle): AnalysisFactsInput {
  return {
    date: data.activity.date,
    stats: bundle.stats,
    ctx: data.context,
    powerZones: bundle.powerZones,
    hrZones: bundle.hrZones,
    decoupling: bundle.decoupling,
    band: bundle.band,
    curve: bundle.curve,
  };
}

/** Media móvil centrada (ignora huecos): suaviza la serie para dibujarla sin el ruido de cada pedalada. */
export function movingAverage(values: (number | null)[], window: number): (number | null)[] {
  if (window <= 1) return values;
  const half = Math.floor(window / 2);
  return values.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(values.length - 1, i + half); j++) {
      const v = values[j];
      if (v != null) {
        sum += v;
        n += 1;
      }
    }
    return n > 0 ? sum / n : null;
  });
}

export interface ChartPoint {
  /** Minutos desde el inicio. */
  min: number;
  power: number | null;
  hr: number | null;
}

/** Puntos para la gráfica temporal: potencia suavizada (~20 s) y pulso (~10 s). */
export function chartPoints(series: ActivitySeries): ChartPoint[] {
  const stepSec = series.t.length > 1 ? (series.t[series.t.length - 1] - series.t[0]) / (series.t.length - 1) : 1;
  const win = (sec: number) => Math.max(1, Math.round(sec / Math.max(stepSec, 1)));
  const power = series.power ? movingAverage(series.power, win(20)) : null;
  const hr = series.hr ? movingAverage(series.hr, win(10)) : null;
  return series.t.map((t, i) => ({
    min: Math.round((t / 60) * 100) / 100,
    power: power?.[i] != null ? Math.round(power[i]!) : null,
    hr: hr?.[i] != null ? Math.round(hr[i]!) : null,
  }));
}
