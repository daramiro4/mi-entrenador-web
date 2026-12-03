"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getLatestFtp } from "@/lib/metrics";
import { getPlannedSessionById, mergePlannedSessionNotes } from "@/lib/planned-sessions";
import { getActiveSeason, resetSeasonHrAdjustment } from "@/lib/seasons";
import { validateProvisionalFtp } from "@/lib/ftp-base";
import { isRampTest } from "@/lib/labels";
import { bestMinuteWatts, classifyFtp, type FtpOutcome } from "@/lib/ramp-test";

export type SaveRampFtpResult = { ok: true; outcome: FtpOutcome } | { ok: false; error: string };
export type DismissRampResult = { ok: true } | { ok: false; error: string };

async function loadRampSession(plannedSessionId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const session = await getPlannedSessionById(supabase, user.id, plannedSessionId);
  if (!session || !isRampTest(session) || session.status !== "done") {
    return { supabase, user, session: null } as const;
  }
  return { supabase, user, session } as const;
}

/** Guarda el FTP medido del test de rampa (el sugerido o el que el usuario haya editado) en `ftp_history`. */
export async function saveRampTestFtpAction(plannedSessionId: string, rawFtp: string): Promise<SaveRampFtpResult> {
  const { supabase, user, session } = await loadRampSession(plannedSessionId);
  if (!session) return { ok: false, error: "No se encontró el test de rampa." };
  if ((session.notes as { ramp_result?: unknown } | null)?.ramp_result != null) {
    return { ok: false, error: "El resultado de este test ya está resuelto." };
  }

  const parsed = validateProvisionalFtp(rawFtp);
  if (!parsed.ok) return parsed;

  let bestMinute: number | null = null;
  if (session.actual_activity_id != null) {
    const { data } = await supabase
      .from("activities")
      .select("raw_data")
      .eq("id", session.actual_activity_id)
      .eq("user_id", user.id)
      .maybeSingle();
    bestMinute = data ? bestMinuteWatts(data) : null;
  }

  const previous = await getLatestFtp(supabase, user.id);
  const outcome = classifyFtp(previous?.ftp_watts != null ? Number(previous.ftp_watts) : null, parsed.value);

  const { error } = await supabase.from("ftp_history").insert({
    user_id: user.id,
    date: session.date,
    ftp_watts: parsed.value,
    method: "ramp_test",
    source: "garmin",
    notes: bestMinute != null ? `Test de rampa: mejor minuto ${bestMinute} W` : "Test de rampa",
  });
  if (error) return { ok: false, error: `No se pudo guardar el FTP: ${error.message}` };

  await mergePlannedSessionNotes(supabase, user.id, session, {
    ramp_result: {
      status: "saved",
      ftp_watts: parsed.value,
      ...(bestMinute != null ? { best_minute_watts: bestMinute } : {}),
      resolved_at: new Date().toISOString(),
    },
  });

  // El descuento por pulso se calculó contra el FTP anterior: con un FTP medido nuevo se empieza de cero.
  const season = await getActiveSeason(supabase, user.id);
  if (season) await resetSeasonHrAdjustment(supabase, user.id, season);

  revalidatePath("/dashboard");
  revalidatePath("/ajustes");
  return { ok: true, outcome };
}

/** Descarta el resultado del test (no se guarda ningún FTP) para que la tarjeta no vuelva a salir. */
export async function dismissRampTestResultAction(plannedSessionId: string): Promise<DismissRampResult> {
  const { supabase, user, session } = await loadRampSession(plannedSessionId);
  if (!session) return { ok: false, error: "No se encontró el test de rampa." };
  await mergePlannedSessionNotes(supabase, user.id, session, {
    ramp_result: { status: "dismissed", resolved_at: new Date().toISOString() },
  });
  revalidatePath("/dashboard");
  return { ok: true };
}
