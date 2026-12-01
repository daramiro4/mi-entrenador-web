"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getPlannedSessionById } from "@/lib/planned-sessions";
import { getLatestFtp } from "@/lib/metrics";
import { getActiveSeason } from "@/lib/seasons";
import { resolveMaxRideMinutes } from "@/lib/ride-limits";
import {
  previewPlannedSessionForGarmin,
  sendPlannedSessionToGarmin,
  type PreviewGarminResult,
  type SendToGarminResult,
} from "@/lib/garmin";

export async function previewPlannedSessionToGarminAction(
  plannedSessionId: string
): Promise<PreviewGarminResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const session = await getPlannedSessionById(supabase, user.id, plannedSessionId);
  if (!session) {
    return { ok: false, error: "No se encontró la sesión planificada.", preview: null };
  }

  const latestFtp = await getLatestFtp(supabase, user.id);
  const season = await getActiveSeason(supabase, user.id);

  return previewPlannedSessionForGarmin(session, {
    measured: latestFtp?.ftp_watts ?? null,
    provisional: season?.notes?.provisional_ftp_watts ?? null,
    garmin: season?.notes?.garmin_ftp_watts ?? null,
    hrDiscountPct: season?.notes?.hr_discount_pct ?? 0,
    maxRideMinutes: resolveMaxRideMinutes(season?.notes),
  });
}

export async function sendPlannedSessionToGarminAction(
  plannedSessionId: string
): Promise<SendToGarminResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const session = await getPlannedSessionById(supabase, user.id, plannedSessionId);
  if (!session) {
    return { ok: false, error: "No se encontró la sesión planificada." };
  }

  const latestFtp = await getLatestFtp(supabase, user.id);
  const season = await getActiveSeason(supabase, user.id);

  return sendPlannedSessionToGarmin(session, {
    measured: latestFtp?.ftp_watts ?? null,
    provisional: season?.notes?.provisional_ftp_watts ?? null,
    garmin: season?.notes?.garmin_ftp_watts ?? null,
    hrDiscountPct: season?.notes?.hr_discount_pct ?? 0,
    maxRideMinutes: resolveMaxRideMinutes(season?.notes),
  });
}
