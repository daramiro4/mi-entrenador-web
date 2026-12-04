import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "./supabase/database.types";
import {
  parseSeries,
  parseStoredAnalysis,
  RAW_KEYS,
  type ActivityDetailData,
  type ActivitySeries,
  type AnalysisContext,
  type SessionKind,
  type StoredAnalysis,
} from "./activity-analysis";
import { getActivitiesForWeek } from "./activities";
import { sumPlannedTss, sumTss } from "./dashboard-stats";
import { resolveBaseFtp } from "./ftp-base";
import { hrAdjustedFtp, z2PowerRange } from "./hr-adjustment";
import { isRampTest } from "./labels";
import { getFatigueIndexForDate, getFtpHistory } from "./metrics";
import { getPlannedSessionsForWeek } from "./planned-sessions";
import { getActiveSeason } from "./seasons";
import { expectedZ2Tss, z2TargetContext } from "./z2-target";
import type { PlannedSession } from "./types";
import { getMondayOfWeek } from "./week";

type Client = SupabaseClient<Database>;

/** Actividades con potencia o pulso que merecen gráfica (la fuerza no tiene serie útil). */
export function hasChartableSeries(activityType: string, avgPower: number | null, avgHr: number | null): boolean {
  return activityType === "cycling" && (avgPower != null || avgHr != null);
}

function kindOf(session: PlannedSession | null, activityType: string): SessionKind {
  if (session) {
    if (isRampTest(session)) return "ramp_test";
    if (session.session_type === "z2" || session.session_type === "quality" || session.session_type === "strength") return session.session_type;
  }
  return activityType === "strength" ? "strength" : "other";
}

/** Todo lo que necesita el panel de una actividad, ya filtrado a lo propio del usuario (RLS + user_id). */
export async function loadActivityDetail(supabase: Client, userId: string, activityId: number): Promise<ActivityDetailData | null> {
  const { data: activity } = await supabase.from("activities").select("*").eq("id", activityId).eq("user_id", userId).maybeSingle();
  if (!activity) return null;

  const weekStart = getMondayOfWeek(activity.date);
  const [sessionRes, detailRes, ftpHistory, fatigue, weekActivities, weekSessions, season] = await Promise.all([
    supabase.from("planned_sessions").select("*").eq("user_id", userId).eq("actual_activity_id", activityId).maybeSingle(),
    supabase.from("activity_details").select("*").eq("activity_id", activityId).eq("user_id", userId).maybeSingle(),
    getFtpHistory(supabase, userId),
    getFatigueIndexForDate(supabase, userId, activity.date),
    getActivitiesForWeek(supabase, userId, weekStart),
    getPlannedSessionsForWeek(supabase, userId, weekStart),
    getActiveSeason(supabase, userId),
  ]);

  const session = (sessionRes.data as PlannedSession | null) ?? null;
  const kind = kindOf(session, activity.activity_type);

  // FTP vigente ese día: el último medido hasta esa fecha; si no hay, el provisional o el de Garmin.
  const measured = [...ftpHistory].reverse().find((r) => r.date <= activity.date);
  const base = resolveBaseFtp({
    measured: measured ? Number(measured.ftp_watts) : null,
    provisional: season?.notes?.provisional_ftp_watts ?? null,
    garmin: season?.notes?.garmin_ftp_watts ?? null,
    sessionType: session?.session_type,
    notes: session?.notes,
  });

  // Banda de Z2 que se prescribió ese día: solo si la sesión guardó qué descuento por pulso llevaba.
  const hrAdj = session?.notes?.hr_adjustment;
  const z2Band = kind === "z2" && base && hrAdj ? z2PowerRange(hrAdjustedFtp(base.watts, hrAdj.pct_before)) : null;

  const rampResult = session?.notes?.ramp_result;
  const context: AnalysisContext = {
    kind,
    planned: session != null,
    plannedTss: session ? expectedZ2Tss(session, z2TargetContext(season?.notes)) ?? session.planned_tss : null,
    ftp: base?.watts ?? null,
    z2Band,
    hrDiscountPct: hrAdj?.pct_before ?? 0,
    weekDoneTss: sumTss(weekActivities),
    weekPlannedTss: sumPlannedTss(weekSessions, z2TargetContext(season?.notes)),
    acwr: fatigue?.acwr_ratio != null ? Number(fatigue.acwr_ratio) : null,
    recommendation: fatigue?.recommendation ?? null,
    rampFtp: rampResult?.status === "saved" ? rampResult.ftp_watts ?? null : null,
    rampBestMinute: rampResult?.status === "saved" ? rampResult.best_minute_watts ?? null : null,
  };

  const rawFull = (activity.raw_data ?? {}) as Record<string, unknown>;
  const raw: Record<string, unknown> = {};
  for (const k of RAW_KEYS) if (rawFull[k] != null) raw[k] = rawFull[k];

  const series = parseSeries(detailRes.data?.series ?? null);
  const name = typeof raw.activityName === "string" ? raw.activityName : null;

  return {
    activity: {
      id: activity.id,
      date: activity.date,
      activityType: activity.activity_type,
      name,
      hrZoneSeconds: activity.hr_zone_seconds,
      input: {
        duration_minutes: activity.duration_minutes,
        avg_power: activity.avg_power,
        normalized_power: activity.normalized_power,
        tss: activity.tss,
        avg_hr: activity.avg_hr,
        max_hr: activity.max_hr,
        raw,
      },
    },
    session: session ? { id: session.id, status: session.status, kind } : null,
    context,
    series,
    needsSeries: series == null && hasChartableSeries(activity.activity_type, activity.avg_power, activity.avg_hr) && activity.source === "garmin",
    analysis: parseStoredAnalysis(detailRes.data?.analysis ?? null, activity.id),
  };
}

export async function getActivitySeries(supabase: Client, userId: string, activityId: number): Promise<ActivitySeries | null> {
  const { data } = await supabase.from("activity_details").select("series").eq("activity_id", activityId).eq("user_id", userId).maybeSingle();
  return parseSeries(data?.series ?? null);
}

/** Guarda solo el análisis; no toca la serie (la escribe el bot de Garmin). */
export async function saveActivityAnalysis(supabase: Client, userId: string, activityId: number, analysis: StoredAnalysis): Promise<void> {
  const { error } = await supabase.from("activity_details").upsert(
    { activity_id: activityId, user_id: userId, analysis: analysis as unknown as Json, updated_at: new Date().toISOString() },
    { onConflict: "activity_id" },
  );
  if (error) throw new Error(`No se pudo guardar el análisis: ${error.message}`);
}
