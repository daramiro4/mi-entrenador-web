import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "./supabase/database.types";
import type { GoalsUpdate } from "./goals";
import type { NewSeasonInput, Season } from "./types";

type TypedSupabaseClient = SupabaseClient<Database>;

export async function getActiveSeason(
  supabase: TypedSupabaseClient,
  userId: string
): Promise<Season | null> {
  const { data, error } = await supabase
    .from("seasons")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();

  if (error) {
    throw new Error(`No se pudo obtener la temporada activa: ${error.message}`);
  }

  return data as Season | null;
}

export async function archiveActiveSeason(
  supabase: TypedSupabaseClient,
  userId: string
): Promise<void> {
  const { error } = await supabase
    .from("seasons")
    .update({ status: "archived" })
    .eq("user_id", userId)
    .eq("status", "active");

  if (error) {
    throw new Error(`No se pudo archivar la temporada activa: ${error.message}`);
  }
}

export async function createSeason(
  supabase: TypedSupabaseClient,
  userId: string,
  input: NewSeasonInput
): Promise<{ data: Season | null; error: string | null }> {
  const { data, error } = await supabase
    .from("seasons")
    .insert({
      user_id: userId,
      name: input.name,
      goal_type: input.goal_type,
      target_date: input.target_date,
      target_ftp: input.target_ftp,
      target_weight_kg: input.target_weight_kg,
      focus_areas: input.focus_areas,
      hours_per_week: input.hours_per_week,
      strength_days_per_week: input.strength_days_per_week,
      notes: input.notes as unknown as Json,
      status: "active",
    })
    .select("*")
    .single();

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data as Season, error: null };
}

/** Guarda el descuento por pulso vigente en `seasons.notes` (mezcla con el resto de notas). */
export async function setSeasonHrDiscount(
  supabase: TypedSupabaseClient,
  userId: string,
  season: Season,
  pct: number
): Promise<void> {
  const notes = { ...(season.notes ?? {}), hr_discount_pct: pct } as Json;
  const { error } = await supabase.from("seasons").update({ notes }).eq("id", season.id).eq("user_id", userId);
  if (error) throw new Error(`No se pudo guardar el ajuste por pulso: ${error.message}`);
}

/** Guarda el descuento por pulso y el estado de su histéresis (racha de Z2 buenas y bloqueo de bajadas). */
export async function setSeasonHrAdjustmentState(
  supabase: TypedSupabaseClient,
  userId: string,
  season: Season,
  state: { pct: number; goodStreak: number; noDecreaseUntil: string | null }
): Promise<void> {
  const { hr_no_decrease_until: _old, ...rest } = (season.notes ?? {}) as Record<string, unknown>;
  void _old;
  const notes = {
    ...rest,
    hr_discount_pct: state.pct,
    hr_good_streak: state.goodStreak,
    ...(state.noDecreaseUntil ? { hr_no_decrease_until: state.noDecreaseUntil } : {}),
  } as Json;
  const { error } = await supabase.from("seasons").update({ notes }).eq("id", season.id).eq("user_id", userId);
  if (error) throw new Error(`No se pudo guardar el ajuste por pulso: ${error.message}`);
}

/**
 * Pone a cero el ajuste por pulso. Se llama cuando cambia la base del FTP (un FTP medido nuevo o un provisional
 * distinto): el descuento se calculó contra el FTP anterior y mantenerlo penalizaría dos veces.
 */
export async function resetSeasonHrAdjustment(supabase: TypedSupabaseClient, userId: string, season: Season): Promise<void> {
  if (season.notes?.hr_discount_pct == null && season.notes?.hr_good_streak == null && season.notes?.hr_no_decrease_until == null) return;
  await setSeasonHrAdjustmentState(supabase, userId, season, { pct: 0, goodStreak: 0, noDecreaseUntil: null });
}

/** Guarda el FTP provisional en `seasons.notes` (mezcla con el resto de notas). */
export async function setSeasonProvisionalFtp(
  supabase: TypedSupabaseClient,
  userId: string,
  season: Season,
  watts: number
): Promise<void> {
  const notes = { ...(season.notes ?? {}), provisional_ftp_watts: watts } as Json;
  const { error } = await supabase.from("seasons").update({ notes }).eq("id", season.id).eq("user_id", userId);
  if (error) throw new Error(`No se pudo guardar el FTP provisional: ${error.message}`);
}

/** Recuerda qué propuesta de FTP descartó el usuario y cuándo (`seasons.notes.ftp_suggestion_dismissed`). */
export async function setSeasonFtpSuggestionDismissed(
  supabase: TypedSupabaseClient,
  userId: string,
  season: Season,
  dismissed: { ftp_watts: number; date: string }
): Promise<void> {
  const notes = { ...(season.notes ?? {}), ftp_suggestion_dismissed: dismissed } as Json;
  const { error } = await supabase.from("seasons").update({ notes }).eq("id", season.id).eq("user_id", userId);
  if (error) throw new Error(`No se pudo guardar el descarte: ${error.message}`);
}

/** Guarda la duración máxima de rodillo en `seasons.notes` (mezcla con el resto de notas). */
export async function setSeasonMaxRideMinutes(
  supabase: TypedSupabaseClient,
  userId: string,
  season: Season,
  minutes: number
): Promise<void> {
  const notes = { ...(season.notes ?? {}), max_ride_minutes: minutes } as Json;
  const { error } = await supabase.from("seasons").update({ notes }).eq("id", season.id).eq("user_id", userId);
  if (error) throw new Error(`No se pudo guardar la duración máxima: ${error.message}`);
}

/** Horas de bici por semana. Solo afecta a las semanas que se generen a partir de ahora, no a la ya generada. */
export async function setSeasonHoursPerWeek(
  supabase: TypedSupabaseClient,
  userId: string,
  season: Season,
  hours: number
): Promise<void> {
  const { error } = await supabase.from("seasons").update({ hours_per_week: hours }).eq("id", season.id).eq("user_id", userId);
  if (error) throw new Error(`No se pudieron guardar las horas: ${error.message}`);
}

/** Guarda los objetivos de la temporada activa (lib/goals.ts). No toca `ftp_history` ni el plan ya generado. */
export async function updateSeasonGoals(
  supabase: TypedSupabaseClient,
  userId: string,
  season: Season,
  update: GoalsUpdate
): Promise<void> {
  const { error } = await supabase
    .from("seasons")
    .update({
      goal_type: update.goal_type,
      target_ftp: update.target_ftp,
      target_date: update.target_date,
      focus_areas: update.focus_areas,
      notes: update.notes as unknown as Json,
    })
    .eq("id", season.id)
    .eq("user_id", userId);
  if (error) throw new Error(`No se pudieron guardar los objetivos: ${error.message}`);
}
