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
  type FtpContext,
  type PreviewPlanResult,
  type SendToGarminResult,
} from "@/lib/garmin";
import { isGarminModality, type GarminModality } from "@/lib/garmin-modality";
import type { PlannedSession } from "@/lib/types";

const NO_MODALITY = "Elige una modalidad: rodillo, gimnasio o calle.";

async function loadSessionAndFtp(
  plannedSessionId: string
): Promise<{ session: PlannedSession; ftp: FtpContext } | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const session = await getPlannedSessionById(supabase, user.id, plannedSessionId);
  if (!session) return null;

  const latestFtp = await getLatestFtp(supabase, user.id);
  const season = await getActiveSeason(supabase, user.id);
  return {
    session,
    ftp: {
      measured: latestFtp?.ftp_watts ?? null,
      provisional: season?.notes?.provisional_ftp_watts ?? null,
      garmin: season?.notes?.garmin_ftp_watts ?? null,
      hrDiscountPct: season?.notes?.hr_discount_pct ?? 0,
      maxRideMinutes: resolveMaxRideMinutes(season?.notes),
    },
  };
}

/** Vista previa de la sesión en la modalidad elegida (rodillo, gimnasio o calle). */
export async function previewPlannedSessionToGarminAction(
  plannedSessionId: string,
  modality: GarminModality
): Promise<PreviewPlanResult> {
  if (!isGarminModality(modality)) return { ok: false, error: NO_MODALITY, preview: null, basis: null };
  const loaded = await loadSessionAndFtp(plannedSessionId);
  if (!loaded) return { ok: false, error: "No se encontró la sesión planificada.", preview: null, basis: null };
  return previewPlannedSessionForGarmin(loaded.session, loaded.ftp, modality);
}

export async function sendPlannedSessionToGarminAction(
  plannedSessionId: string,
  modality: GarminModality
): Promise<SendToGarminResult> {
  if (!isGarminModality(modality)) return { ok: false, error: NO_MODALITY };
  const loaded = await loadSessionAndFtp(plannedSessionId);
  if (!loaded) return { ok: false, error: "No se encontró la sesión planificada." };
  return sendPlannedSessionToGarmin(loaded.session, loaded.ftp, modality);
}
