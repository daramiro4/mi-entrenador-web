"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { analyze, allowedAnalysisNumbers, buildAnalysisPrompt, buildFactLines, buildFallbackAnalysis, factsInputFrom, type ActivityDetailData, type ActivitySeries, type StoredAnalysis } from "@/lib/activity-analysis";
import { getActivitySeries, loadActivityDetail, saveActivityAnalysis } from "@/lib/activity-details";
import { requestActivitySeries } from "@/lib/garmin-sync";
import { generateWeeklyNarrativeText, ungroundedNumbers } from "@/lib/narrative";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, userId: user.id };
}

/** Datos del panel de una actividad (rápido: sin tocar Garmin ni la IA). */
export async function loadActivityDetailAction(activityId: number): Promise<ActivityDetailData | null> {
  const { supabase, userId } = await requireUser();
  return loadActivityDetail(supabase, userId, activityId);
}

export interface SeriesResult {
  ok: boolean;
  error: string | null;
  series: ActivitySeries | null;
}

/** Descarga la serie de una salida antigua que aún no la tiene (Garmin → Supabase) y la devuelve. */
export async function fetchActivitySeriesAction(activityId: number): Promise<SeriesResult> {
  const { supabase, userId } = await requireUser();
  const existing = await getActivitySeries(supabase, userId, activityId);
  if (existing) return { ok: true, error: null, series: existing };

  const result = await requestActivitySeries(activityId);
  if (!result.ok) return { ok: false, error: result.error, series: null };
  const series = await getActivitySeries(supabase, userId, activityId);
  return series
    ? { ok: true, error: null, series }
    : { ok: false, error: "Garmin no tiene la gráfica de esta actividad.", series: null };
}

export interface AnalysisResult {
  ok: boolean;
  error: string | null;
  analysis: StoredAnalysis | null;
}

/**
 * Análisis didáctico del entreno (Gemini, con las cifras comprobadas como la narrativa semanal). Se guarda en
 * `activity_details.analysis`: abrir de nuevo el entreno no vuelve a llamar a la IA. `force` lo regenera.
 */
export async function generateActivityAnalysisAction(activityId: number, force = false): Promise<AnalysisResult> {
  const { supabase, userId } = await requireUser();
  const data = await loadActivityDetail(supabase, userId, activityId);
  if (!data) return { ok: false, error: "No se encontró la actividad.", analysis: null };
  if (data.analysis && !force) return { ok: true, error: null, analysis: data.analysis };

  const bundle = analyze(data);
  const factsInput = factsInputFrom(data, bundle);
  const lines = buildFactLines(factsInput);
  const allowed = allowedAnalysisNumbers(lines, bundle.points);
  const prompt = buildAnalysisPrompt(lines, bundle.points);
  const options = { temperature: 0.3, maxOutputTokens: 1024 };

  let text: string;
  let source: StoredAnalysis["source"] = "ai";
  try {
    text = await generateWeeklyNarrativeText(prompt, options);
    let bad = ungroundedNumbers(text, allowed);
    if (bad.length > 0) {
      text = await generateWeeklyNarrativeText(
        `${prompt}\n\nTu borrador anterior usaba cifras que no están en los datos (${bad.join(", ")}). Reescríbelo usando solo las cifras de los datos.`,
        options,
      );
      bad = ungroundedNumbers(text, allowed);
    }
    if (bad.length > 0) {
      text = buildFallbackAnalysis(factsInput);
      source = "fallback";
    }
  } catch (e) {
    console.error("[analysis] Gemini falló, se usa el resumen sin IA:", e instanceof Error ? e.message : e);
    text = buildFallbackAnalysis(factsInput);
    source = "fallback";
  }

  const analysis: StoredAnalysis = { text, source, generated_at: new Date().toISOString(), activity_id: activityId };
  // Un resumen sin IA no se guarda: así la próxima vez que se abra se vuelve a intentar con Gemini.
  if (source === "ai") await saveActivityAnalysis(supabase, userId, activityId, analysis);
  return { ok: true, error: null, analysis };
}
