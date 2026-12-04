"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { withExpectedZ2Tss, z2TargetContext } from "@/lib/z2-target";
import { getActiveSeason, resetSeasonHrAdjustment, setSeasonHoursPerWeek, setSeasonMaxRideMinutes, setSeasonProvisionalFtp, updateSeasonGoals } from "@/lib/seasons";
import { buildGoalsUpdate, type GoalsInput } from "@/lib/goals";
import { validateMaxRideMinutes } from "@/lib/ride-limits";
import { validateHoursPerWeek } from "@/lib/weekly-hours";
import { todayISODate } from "@/lib/week";
import { getPlannedSessionsForWeek } from "@/lib/planned-sessions";
import { getActivitiesForWeek } from "@/lib/activities";
import { getFatigueIndexHistory } from "@/lib/metrics";
import { generateGroundedWeeklyNarrativeDetailed } from "@/lib/narrative";
import { listWeeklyNarratives, updateWeeklyNarrativeText } from "@/lib/weekly-narratives";
import { validateProvisionalFtp } from "@/lib/ftp-base";

export type SaveFtpResult = { ok: true; value: number } | { ok: false; error: string };

/** Guarda el FTP provisional (p. ej. la estimación de Garmin) en la temporada activa. No toca `ftp_history`. */
export async function saveProvisionalFtpAction(raw: string): Promise<SaveFtpResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const parsed = validateProvisionalFtp(raw);
  if (!parsed.ok) return parsed;

  const season = await getActiveSeason(supabase, user.id);
  if (!season) return { ok: false, error: "Aún no tienes una temporada activa." };

  const changed = season.notes?.provisional_ftp_watts !== parsed.value;
  await setSeasonProvisionalFtp(supabase, user.id, season, parsed.value);
  // Con otro FTP provisional el descuento por pulso (calculado contra el anterior) ya no vale: se reinicia.
  // Se relee la temporada: setSeasonProvisionalFtp acaba de escribir las notas.
  if (changed) {
    const fresh = await getActiveSeason(supabase, user.id);
    if (fresh) await resetSeasonHrAdjustment(supabase, user.id, fresh);
  }
  revalidatePath("/ajustes");
  revalidatePath("/dashboard");
  return { ok: true, value: parsed.value };
}

export type SaveMaxRideResult = { ok: true; value: number } | { ok: false; error: string };

/** Duración máxima de una salida de rodillo (Z2). Afecta a las semanas que se generen y al envío a Garmin. */
export async function saveMaxRideMinutesAction(raw: string): Promise<SaveMaxRideResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const parsed = validateMaxRideMinutes(raw);
  if (!parsed.ok) return parsed;

  const season = await getActiveSeason(supabase, user.id);
  if (!season) return { ok: false, error: "Aún no tienes una temporada activa." };

  await setSeasonMaxRideMinutes(supabase, user.id, season, parsed.value);
  revalidatePath("/ajustes");
  revalidatePath("/dashboard");
  return { ok: true, value: parsed.value };
}

export type SaveHoursResult = { ok: true; value: number } | { ok: false; error: string };

/** Horas de bici por semana. El plan reparte horas · 55 TSS; se aplica desde la próxima semana que se genere. */
export async function saveHoursPerWeekAction(raw: string): Promise<SaveHoursResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const parsed = validateHoursPerWeek(raw);
  if (!parsed.ok) return parsed;

  const season = await getActiveSeason(supabase, user.id);
  if (!season) return { ok: false, error: "Aún no tienes una temporada activa." };

  await setSeasonHoursPerWeek(supabase, user.id, season, parsed.value);
  revalidatePath("/ajustes");
  return { ok: true, value: parsed.value };
}

export type SaveGoalsResult = { ok: true } | { ok: false; error: string };

/** Objetivos de la temporada: FTP y/o VO2max, y una fecha (carrera/evento) opcional. */
export async function saveGoalsAction(input: GoalsInput): Promise<SaveGoalsResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const season = await getActiveSeason(supabase, user.id);
  if (!season) return { ok: false, error: "Aún no tienes una temporada activa." };

  const built = buildGoalsUpdate(input, season, todayISODate());
  if (!built.ok) return built;

  await updateSeasonGoals(supabase, user.id, season, built.update);
  revalidatePath("/ajustes");
  revalidatePath("/dashboard");
  return { ok: true };
}

export type RegenerateNarrativesResult =
  | { ok: true; regenerated: number; fallback: number; skipped: number }
  | { ok: false; error: string };

/**
 * Regenera las narrativas semanales ya guardadas con el prompt actual (datos reales, tono honesto, cifras
 * comprobadas). Sobrescribe el texto; las semanas sin sesiones se dejan como están.
 */
export async function regenerateWeeklyNarrativesAction(): Promise<RegenerateNarrativesResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const narratives = await listWeeklyNarratives(supabase, user.id);
  if (narratives.length === 0) return { ok: false, error: "No hay narrativas guardadas que regenerar." };
  const z2Ctx = z2TargetContext((await getActiveSeason(supabase, user.id))?.notes);

  const results = await Promise.all(
    narratives.map(async (n) => {
      const sessions = await getPlannedSessionsForWeek(supabase, user.id, n.week_start_date);
      if (sessions.length === 0) return "skipped" as const;
      const [activities, fatigue] = await Promise.all([
        getActivitiesForWeek(supabase, user.id, n.week_start_date),
        getFatigueIndexHistory(supabase, user.id, n.week_start_date),
      ]);
      const result = await generateGroundedWeeklyNarrativeDetailed(withExpectedZ2Tss(sessions, z2Ctx), n.week_start_date, activities, fatigue);
      await updateWeeklyNarrativeText(supabase, user.id, n.id, result.text);
      return result.source;
    })
  );

  revalidatePath("/dashboard");
  return {
    ok: true,
    regenerated: results.filter((r) => r === "ai").length,
    fallback: results.filter((r) => r === "fallback").length,
    skipped: results.filter((r) => r === "skipped").length,
  };
}
