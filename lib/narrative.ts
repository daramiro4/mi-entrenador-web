import { SESSION_TYPE_LABEL, isRampTest, RAMP_TEST_LABEL } from "./labels";
import type { ActivityRow, FatigueIndexRow, PlannedSession } from "./types";
import { plannedStrengthTssForSession } from "./strength/tss";
import { addDays, getWeekdayIndex } from "./week";

// Mismo modelo/endpoint que usa el resumen motivador diario de
// mi-entrenador-garmin/main.py.
const GEMINI_MODEL = "gemini-3.6-flash";

const WEEKDAY_NAME = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const STATUS_TEXT: Record<string, string> = {
  planned: "sin hacer",
  done: "hecha",
  skipped: "saltada",
  degraded: "sin hacer (degradada por fatiga)",
  postponed: "pospuesta",
};

/** Lo que se sabe de verdad de la semana: se le pasa a Gemini y se usa para comprobar sus números y para el texto de respaldo. */
export interface WeekFacts {
  weekStartDate: string;
  /** Una línea por sesión planificada. */
  sessionLines: string[];
  cyclingPlannedTss: number;
  cyclingRealTss: number;
  /** % de TSS de ciclismo real frente al planificado; null si no había TSS planificado. */
  cyclingPct: number | null;
  sessionsDone: number;
  sessionsTotal: number;
  /** Salidas de ciclismo de la semana que no están enlazadas a ninguna sesión del plan. */
  extraRides: number;
  /** Salidas de ciclismo sin potencia (no miden TSS ni sirven para un test). */
  ridesWithoutPower: number;
  fatigueDays: { normal: number; precaucion: number; descanso: number };
}

const round = (n: number) => Math.round(n);

function activityDetail(activity: ActivityRow | undefined): string {
  if (!activity) return "";
  const parts: string[] = [];
  if (activity.tss != null) parts.push(`TSS real ${round(Number(activity.tss))}`);
  else if (activity.activity_type === "cycling") parts.push("sin potencia (sin TSS)");
  if (activity.duration_minutes != null) parts.push(`${round(Number(activity.duration_minutes))} min`);
  if (activity.avg_power != null) parts.push(`${round(Number(activity.avg_power))} W de media`);
  if (activity.avg_hr != null) parts.push(`FC media ${round(Number(activity.avg_hr))}`);
  return parts.join(", ");
}

/** Reúne los datos reales de la semana (plan + actividades + fatiga) sin interpretar nada. */
export function buildWeekFacts(
  sessions: PlannedSession[],
  weekStartDate: string,
  activities: ActivityRow[] = [],
  fatigue: Pick<FatigueIndexRow, "date" | "recommendation">[] = []
): WeekFacts {
  const weekEnd = addDays(weekStartDate, 6);
  const byId = new Map(activities.map((a) => [a.id, a]));
  const linkedIds = new Set(sessions.map((s) => s.actual_activity_id).filter((id): id is number => id != null));

  const sessionLines: string[] = [];
  let cyclingPlannedTss = 0;
  let sessionsDone = 0;
  let sessionsTotal = 0;

  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    if (s.session_type === "rest") continue;
    sessionsTotal += 1;
    if (s.status === "done") sessionsDone += 1;

    const ramp = isRampTest(s);
    const label = ramp ? RAMP_TEST_LABEL : SESSION_TYPE_LABEL[s.session_type];
    const parts = [`${WEEKDAY_NAME[getWeekdayIndex(s.date)]}: ${label}`, STATUS_TEXT[s.status] ?? s.status];

    if (s.session_type !== "strength" && s.planned_tss != null) {
      cyclingPlannedTss += s.planned_tss;
      parts.push(`plan ${round(s.planned_tss)} TSS`);
    } else if (s.session_type === "strength") {
      const est = plannedStrengthTssForSession(s);
      if (est != null) parts.push(`plan ≈${round(est)} TSS (estimado)`);
    }
    if (typeof s.notes?.moved_from === "string") parts.push(`movida desde el ${WEEKDAY_NAME[getWeekdayIndex(s.notes.moved_from)]}`);
    if (ramp && s.notes?.ramp_result?.ftp_watts != null) parts.push(`FTP guardado ${s.notes.ramp_result.ftp_watts} W`);

    const detail = s.status === "done" ? activityDetail(s.actual_activity_id != null ? byId.get(s.actual_activity_id) : undefined) : "";
    if (detail) parts.push(detail);
    sessionLines.push(`- ${parts.join(" · ")}`);
  }

  const weekCycling = activities.filter((a) => a.activity_type === "cycling" && a.date >= weekStartDate && a.date <= weekEnd);
  const cyclingRealTss = weekCycling.reduce((sum, a) => sum + (a.tss != null ? Number(a.tss) : 0), 0);
  const fatigueDays = { normal: 0, precaucion: 0, descanso: 0 };
  for (const f of fatigue) {
    if (f.date < weekStartDate || f.date > weekEnd) continue;
    if (f.recommendation === "normal" || f.recommendation === "precaucion" || f.recommendation === "descanso") {
      fatigueDays[f.recommendation] += 1;
    }
  }

  return {
    weekStartDate,
    sessionLines,
    cyclingPlannedTss: round(cyclingPlannedTss),
    cyclingRealTss: round(cyclingRealTss),
    cyclingPct: cyclingPlannedTss > 0 ? round((cyclingRealTss / cyclingPlannedTss) * 100) : null,
    sessionsDone,
    sessionsTotal,
    extraRides: weekCycling.filter((a) => !linkedIds.has(a.id)).length,
    ridesWithoutPower: weekCycling.filter((a) => a.avg_power == null).length,
    fatigueDays,
  };
}

function factsBlock(facts: WeekFacts): string {
  const lines = [
    `Sesiones del plan hechas: ${facts.sessionsDone} de ${facts.sessionsTotal}`,
    ...facts.sessionLines,
    `TSS de ciclismo planificado: ${facts.cyclingPlannedTss}`,
    `TSS de ciclismo real: ${facts.cyclingRealTss}${facts.cyclingPct != null ? ` (${facts.cyclingPct} % de lo planificado)` : ""}`,
  ];
  if (facts.extraRides > 0) lines.push(`Salidas de ciclismo fuera del plan: ${facts.extraRides}`);
  if (facts.ridesWithoutPower > 0) lines.push(`Salidas de ciclismo sin potencia: ${facts.ridesWithoutPower}`);
  const f = facts.fatigueDays;
  if (f.normal + f.precaucion + f.descanso > 0) {
    lines.push(`Días según tu fatiga: ${f.normal} normal, ${f.precaucion} precaución, ${f.descanso} descanso`);
  }
  return lines.join("\n");
}

/**
 * Prompt para el resumen de la semana que acaba de cerrar (decisión 7). Solo usa datos reales (plan + actividades +
 * fatiga). Pide un tono honesto, no adulador: si se cumplió menos de lo planificado, se dice con claridad.
 */
export function buildWeeklyNarrativePrompt(
  sessions: PlannedSession[],
  weekStartDate: string,
  activities: ActivityRow[] = [],
  fatigue: Pick<FatigueIndexRow, "date" | "recommendation">[] = []
): string {
  const facts = buildWeekFacts(sessions, weekStartDate, activities, fatigue);
  return `
Eres un entrenador personal de ciclismo, cercano pero honesto. Resume en 3-4 frases (máximo 100 palabras) cómo fue la semana que empezó el ${weekStartDate}, hablándole directamente a la persona.

Datos de la semana (son lo único que sabes):
${factsBlock(facts)}

Reglas:
- Usa SOLO estos datos. No inventes sesiones, sensaciones, kilómetros, series ni motivos. Si algo no está en los datos, no lo menciones.
- Sé fiel a los números: compara lo real con lo planificado y di con claridad si se quedó corto o se pasó. No uses "perfecta", "impecable", "clavaste" ni elogios exagerados salvo que el cumplimiento real sea de al menos el 90 % y no haya sesiones sin hacer.
- Una sesión "sin hacer", "saltada" o sin potencia NO cuenta como cumplida; dilo tal cual, sin dramatizar.
- Una salida sin potencia no mide el TSS ni sirve como test de rampa.
- Cita como máximo 3 cifras y solo las que aparecen arriba.
- Termina con UNA sugerencia concreta para la semana siguiente que se deduzca de los datos.
- Texto corrido, sin listas ni títulos, sin consejos médicos. Como mucho un emoji al final.
`.trim();
}

/** Números que aparecen en los datos (más los pequeños, que valen para contar días y sesiones). */
export function allowedNumbers(facts: WeekFacts): Set<number> {
  const allowed = new Set<number>([0, 1, 2, 3, 4, 5, 6, 7]);
  for (const m of factsBlock(facts).matchAll(/\d+(?:[.,]\d+)?/g)) {
    allowed.add(Number(m[0].replace(",", ".")));
  }
  for (const m of facts.weekStartDate.matchAll(/\d+/g)) allowed.add(Number(m[0]));
  return allowed;
}

/** Números del texto generado que no están en los datos: señal de que Gemini se ha inventado una cifra. */
export function ungroundedNumbers(text: string, allowed: Set<number>): number[] {
  const bad: number[] = [];
  for (const m of text.matchAll(/\d+(?:[.,]\d+)?/g)) {
    const n = Number(m[0].replace(",", "."));
    if (!allowed.has(n) && !allowed.has(Math.round(n))) bad.push(n);
  }
  return bad;
}

/** Resumen sin IA, solo con los datos: se usa si Gemini falla o se inventa cifras. */
export function buildFallbackNarrative(facts: WeekFacts): string {
  const parts = [`Semana del ${facts.weekStartDate}: hiciste ${facts.sessionsDone} de ${facts.sessionsTotal} sesiones del plan.`];
  if (facts.cyclingPct != null) {
    parts.push(`En bici acumulaste ${facts.cyclingRealTss} de ${facts.cyclingPlannedTss} TSS planificados (${facts.cyclingPct} %).`);
  }
  if (facts.ridesWithoutPower > 0) parts.push("Alguna salida no tuvo potencia, así que no cuenta para el TSS.");
  if (facts.extraRides > 0) parts.push(`Hubo ${facts.extraRides} salida(s) fuera del plan.`);
  return parts.join(" ");
}

export interface GenerateOptions {
  temperature?: number;
  maxOutputTokens?: number;
}

export async function generateWeeklyNarrativeText(prompt: string, options: GenerateOptions = {}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Falta GEMINI_API_KEY");
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;
  const generationConfig =
    options.temperature != null || options.maxOutputTokens != null
      ? { generationConfig: { temperature: options.temperature, maxOutputTokens: options.maxOutputTokens } }
      : {};
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], ...generationConfig }),
  });

  if (!response.ok) {
    throw new Error(`Gemini respondió ${response.status}: ${await response.text()}`);
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== "string") {
    throw new Error(`Respuesta de Gemini sin texto: ${JSON.stringify(data)}`);
  }

  return text.trim();
}

export interface GroundedNarrative {
  text: string;
  /** "ai": texto de Gemini con las cifras comprobadas; "fallback": resumen sin IA (Gemini falló o inventó cifras). */
  source: "ai" | "fallback";
}

/**
 * Narrativa semanal comprobada: temperatura baja, y si el texto trae cifras que no están en los datos se reintenta
 * una vez avisando; si vuelve a fallar (o Gemini no responde) se usa el resumen sin IA.
 */
export async function generateGroundedWeeklyNarrativeDetailed(
  sessions: PlannedSession[],
  weekStartDate: string,
  activities: ActivityRow[],
  fatigue: Pick<FatigueIndexRow, "date" | "recommendation">[],
  generate: (prompt: string, options?: GenerateOptions) => Promise<string> = generateWeeklyNarrativeText
): Promise<GroundedNarrative> {
  const facts = buildWeekFacts(sessions, weekStartDate, activities, fatigue);
  const allowed = allowedNumbers(facts);
  const prompt = buildWeeklyNarrativePrompt(sessions, weekStartDate, activities, fatigue);
  const options = { temperature: 0.3, maxOutputTokens: 1024 };

  try {
    let text = await generate(prompt, options);
    let bad = ungroundedNumbers(text, allowed);
    if (bad.length > 0) {
      text = await generate(
        `${prompt}\n\nTu borrador anterior usaba cifras que no están en los datos (${bad.join(", ")}). Reescríbelo usando solo las cifras de los datos.`,
        options
      );
      bad = ungroundedNumbers(text, allowed);
    }
    return bad.length > 0 ? { text: buildFallbackNarrative(facts), source: "fallback" } : { text, source: "ai" };
  } catch (e) {
    console.error("Narrativa semanal: Gemini falló, se usa el resumen sin IA:", e instanceof Error ? e.message : e);
    return { text: buildFallbackNarrative(facts), source: "fallback" };
  }
}

export async function generateGroundedWeeklyNarrative(
  sessions: PlannedSession[],
  weekStartDate: string,
  activities: ActivityRow[],
  fatigue: Pick<FatigueIndexRow, "date" | "recommendation">[],
  generate: (prompt: string, options?: GenerateOptions) => Promise<string> = generateWeeklyNarrativeText
): Promise<string> {
  return (await generateGroundedWeeklyNarrativeDetailed(sessions, weekStartDate, activities, fatigue, generate)).text;
}
