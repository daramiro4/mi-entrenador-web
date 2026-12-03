"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActiveSeason, resetSeasonHrAdjustment, setSeasonFtpSuggestionDismissed } from "@/lib/seasons";
import { getLatestFtp } from "@/lib/metrics";
import { validateProvisionalFtp } from "@/lib/ftp-base";
import { classifyFtp } from "@/lib/ramp-test";
import { todayISODate } from "@/lib/week";
import type { SaveRampFtpResult } from "./ramp-test-actions";

type Source = "best_effort" | "garmin";

const METHOD_NOTE: Record<Source, string> = {
  best_effort: "Estimado desde el mejor esfuerzo de 20 min",
  garmin: "Estimado desde el FTP que detecta Garmin",
};

/** Acepta una propuesta de FTP (el valor sugerido o el que el usuario haya editado) y la guarda como FTP estimado. */
export async function acceptFtpSuggestionAction(rawFtp: string, source: Source): Promise<SaveRampFtpResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const parsed = validateProvisionalFtp(rawFtp);
  if (!parsed.ok) return parsed;
  if (source !== "best_effort" && source !== "garmin") return { ok: false, error: "Origen de la propuesta no válido." };

  const previous = await getLatestFtp(supabase, user.id);
  const outcome = classifyFtp(previous?.ftp_watts != null ? Number(previous.ftp_watts) : null, parsed.value);

  const { error } = await supabase.from("ftp_history").insert({
    user_id: user.id,
    date: todayISODate(),
    ftp_watts: parsed.value,
    method: "estimated",
    source,
    notes: METHOD_NOTE[source],
  });
  if (error) return { ok: false, error: `No se pudo guardar el FTP: ${error.message}` };

  const season = await getActiveSeason(supabase, user.id);
  if (season) await resetSeasonHrAdjustment(supabase, user.id, season);

  revalidatePath("/dashboard");
  revalidatePath("/ajustes");
  return { ok: true, outcome };
}

/** Descarta la propuesta: no vuelve a salir durante un tiempo salvo que el candidato suba claramente. */
export async function dismissFtpSuggestionAction(candidateFtp: number): Promise<{ ok: boolean; error: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const season = await getActiveSeason(supabase, user.id);
  if (!season) return { ok: false, error: "Aún no tienes una temporada activa." };
  if (!Number.isFinite(candidateFtp)) return { ok: false, error: "Valor no válido." };

  await setSeasonFtpSuggestionDismissed(supabase, user.id, season, {
    ftp_watts: Math.round(candidateFtp),
    date: todayISODate(),
  });
  revalidatePath("/dashboard");
  return { ok: true, error: null };
}
