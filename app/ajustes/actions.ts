"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getActiveSeason, setSeasonMaxRideMinutes, setSeasonProvisionalFtp, updateSeasonGoals } from "@/lib/seasons";
import { buildGoalsUpdate, type GoalsInput } from "@/lib/goals";
import { validateMaxRideMinutes } from "@/lib/ride-limits";
import { todayISODate } from "@/lib/week";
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

  await setSeasonProvisionalFtp(supabase, user.id, season, parsed.value);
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
