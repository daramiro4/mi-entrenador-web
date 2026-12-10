"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getPlannedSessionById } from "@/lib/planned-sessions";
import { getLatestFtp } from "@/lib/metrics";
import { getActiveSeason } from "@/lib/seasons";
import { resolveMaxRideMinutes } from "@/lib/ride-limits";
import {
  previewPlannedSessionAsSpinning,
  previewPlannedSessionForGarmin,
  sendPlannedSessionAsSpinning,
  sendPlannedSessionToGarmin,
  type GarminSendOptions,
  type PreviewGarminResult,
  type SendToGarminResult,
} from "@/lib/garmin";

export async function previewPlannedSessionToGarminAction(
  plannedSessionId: string,
  options: GarminSendOptions = {}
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
  }, { lapStart: options.lapStart === true });
}

export async function sendPlannedSessionToGarminAction(
  plannedSessionId: string,
  options: GarminSendOptions = {}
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
  }, { lapStart: options.lapStart === true });
}

/** Vista previa de la sesión de hoy en spinning por pulso (lib/spinning.ts). */
export async function previewSpinningAction(plannedSessionId: string): Promise<PreviewGarminResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const session = await getPlannedSessionById(supabase, user.id, plannedSessionId);
  if (!session) return { ok: false, error: "No se encontró la sesión planificada.", preview: null };
  const season = await getActiveSeason(supabase, user.id);
  return previewPlannedSessionAsSpinning(session, resolveMaxRideMinutes(season?.notes));
}

export async function sendSpinningAction(plannedSessionId: string): Promise<SendToGarminResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const session = await getPlannedSessionById(supabase, user.id, plannedSessionId);
  if (!session) return { ok: false, error: "No se encontró la sesión planificada." };
  const season = await getActiveSeason(supabase, user.id);
  return sendPlannedSessionAsSpinning(session, resolveMaxRideMinutes(season?.notes));
}
