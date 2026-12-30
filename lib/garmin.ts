import type { ExtraSessionVariant } from "./extra-session";
import type { PlannedSession } from "./types";
import { hrAdjustedFtp } from "./hr-adjustment";
import { resolveBaseFtp } from "./ftp-base";
import { RIDE_LIMITS } from "./ride-limits";
import { isRampTest } from "./labels";
import { isGarminModality, type FtpBasis, type GarminModality, type GarminPlanPreview } from "./garmin-modality";

export interface SendToGarminResult {
  ok: boolean;
  error: string | null;
}

export interface GarminWorkoutStepPreview {
  label: string;
  duration_minutes: number;
  target_low_watts?: number;
  target_high_watts?: number;
  /** Solo en los entrenos por pulso (bici extra): número de zona de pulso de Garmin (1-5). */
  target_hr_zone?: number;
}

/** Vista previa de la sesión extra por pulso (summarize_workout del servicio). */
export interface GarminWorkoutPreview {
  workout_name: string;
  estimated_duration_minutes: number;
  steps: GarminWorkoutStepPreview[];
}

export interface PreviewGarminResult {
  ok: boolean;
  error: string | null;
  preview: GarminWorkoutPreview | null;
}

/** Vista previa de una sesión del plan en una modalidad, más el FTP con el que se calculan los vatios. */
export interface PreviewPlanResult {
  ok: boolean;
  error: string | null;
  preview: GarminPlanPreview | null;
  basis: FtpBasis | null;
}

/** session_type que sí tienen contenido traducible a un workout de Garmin. */
const GARMIN_SUPPORTED_SESSION_TYPES = new Set(["quality", "z2"]);

type GarminPayloadResult =
  | { ok: true; payload: Record<string, unknown>; basis: FtpBasis }
  | { ok: false; error: string };

/** Contexto de FTP de la cuenta para calcular zonas: medido, provisional y descuento por pulso vigente. */
export interface FtpContext {
  measured: number | null;
  provisional: number | null;
  garmin: number | null;
  hrDiscountPct: number;
  /** Duración máxima de una salida de rodillo en minutos (lib/ride-limits.ts); 60 si no se indica. */
  maxRideMinutes?: number;
}

/**
 * Cuerpo para el servicio de envío (api/send_workout.py) de una sesión del plan en la modalidad elegida. La
 * duración va entera: el tope del rodillo lo aplica el servicio (`max_minutes`) y avisa del recorte.
 */
export function buildGarminPayload(session: PlannedSession, ftp: FtpContext, modality: GarminModality): GarminPayloadResult {
  if (!isGarminModality(modality)) {
    return { ok: false, error: "Elige una modalidad: rodillo, gimnasio o calle." };
  }
  if (!GARMIN_SUPPORTED_SESSION_TYPES.has(session.session_type)) {
    return { ok: false, error: "Este tipo de sesión no se puede enviar a Garmin." };
  }

  // El test de rampa es calidad sin TSS a propósito: el servicio construye la rampa a partir del FTP.
  const rampTest = isRampTest(session);
  if (rampTest && modality !== "rodillo") {
    return { ok: false, error: "El test de rampa solo se puede hacer en rodillo (modo ERG)." };
  }

  // Las z2 de la ventana de reaclimatación (decisión 5) no llevan planned_tss
  // a propósito -- llevan una duración fija en su lugar (lib/plan-generator.ts).
  const durationMinutes = session.session_type === "z2" ? session.notes?.duration_minutes ?? null : null;
  if (!rampTest && session.planned_tss == null && durationMinutes == null) {
    return { ok: false, error: "La sesión no tiene un TSS planificado." };
  }

  const sessionPart = rampTest
    ? { ramp_test: true }
    : durationMinutes != null
      ? { duration_minutes: durationMinutes }
      : { planned_tss: session.planned_tss };
  const common = {
    date: session.date,
    session_type: session.session_type,
    modality,
    max_minutes: ftp.maxRideMinutes ?? RIDE_LIMITS.default,
    ...sessionPart,
  };

  // En el gimnasio todo va por pulso: no hace falta FTP.
  if (modality === "gimnasio") {
    return { ok: true, payload: common, basis: { ftp_watts: null, ftp_source: null, hr_discount_pct: 0 } };
  }

  // FTP base por fiabilidad (lib/ftp-base.ts): medido > provisional del usuario > legado del objetivo.
  const base = resolveBaseFtp({
    measured: ftp.measured,
    provisional: ftp.provisional,
    garmin: ftp.garmin,
    sessionType: session.session_type,
    notes: session.notes,
  });
  if (base == null) {
    return {
      ok: false,
      error: "No hay un FTP para calcular las zonas. Indica tu FTP provisional en Ajustes (sirve el que estima Garmin Connect).",
    };
  }

  // Ajuste por pulso (lib/hr-adjustment.ts): solo Z2, encima del FTP efectivo (que ya trae la reaclimatación).
  const hrApplied = session.session_type === "z2" && ftp.hrDiscountPct > 0;
  const ftpForZones = hrApplied ? hrAdjustedFtp(base.watts, ftp.hrDiscountPct) : base.watts;

  return {
    ok: true,
    payload: { ...common, ftp_watts: ftpForZones },
    basis: { ftp_watts: ftpForZones, ftp_source: base.source, hr_discount_pct: hrApplied ? ftp.hrDiscountPct : 0 },
  };
}

function getGarminServiceConfig(): { serviceUrl: string; secret: string } | null {
  const serviceUrl = process.env.GARMIN_SEND_SERVICE_URL;
  const secret = process.env.GARMIN_SEND_SECRET;
  if (!serviceUrl || !secret) return null;
  return { serviceUrl, secret };
}

/** POST al servicio de envío de mi-entrenador-garmin (api/send_workout.py). */
async function postToGarminService(
  body: Record<string, unknown>
): Promise<
  | { ok: true; preview: unknown }
  | { ok: false; error: string }
> {
  const config = getGarminServiceConfig();
  if (!config) {
    return { ok: false, error: "El servicio de envío a Garmin no está configurado." };
  }

  try {
    const response = await fetch(config.serviceUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.secret}`,
      },
      body: JSON.stringify(body),
    });

    const payload = (await response.json()) as {
      ok?: boolean;
      error?: string;
      preview?: unknown;
    };

    if (!response.ok || !payload.ok) {
      return { ok: false, error: payload.error ?? `Error del servicio de Garmin (${response.status}).` };
    }

    return { ok: true, preview: payload.preview ?? null };
  } catch (e) {
    // Detalle solo en el log del servidor: el mensaje de red puede revelar hosts o rutas internas.
    console.error("[garmin] fallo de red al contactar con el servicio:", e instanceof Error ? e.message : e);
    return { ok: false, error: "Error de red al contactar con Garmin." };
  }
}

async function previewGarminPayload(payload: Record<string, unknown>): Promise<PreviewGarminResult> {
  const result = await postToGarminService({ ...payload, preview: true });
  if (!result.ok) return { ok: false, error: result.error, preview: null };
  if (!result.preview) {
    return { ok: false, error: "El servicio de Garmin no devolvió la vista previa.", preview: null };
  }
  return { ok: true, error: null, preview: result.preview as GarminWorkoutPreview };
}

async function sendGarminPayload(payload: Record<string, unknown>): Promise<SendToGarminResult> {
  const result = await postToGarminService(payload);
  return result.ok ? { ok: true, error: null } : { ok: false, error: result.error };
}

export async function previewPlannedSessionForGarmin(
  session: PlannedSession,
  ftp: FtpContext,
  modality: GarminModality
): Promise<PreviewPlanResult> {
  const built = buildGarminPayload(session, ftp, modality);
  if (!built.ok) return { ok: false, error: built.error, preview: null, basis: null };
  const result = await postToGarminService({ ...built.payload, preview: true });
  if (!result.ok) return { ok: false, error: result.error, preview: null, basis: null };
  const preview = result.preview as GarminPlanPreview | null;
  if (!preview || !Array.isArray(preview.steps)) {
    return { ok: false, error: "El servicio de Garmin no devolvió la vista previa.", preview: null, basis: null };
  }
  return { ok: true, error: null, preview, basis: built.basis };
}

export async function sendPlannedSessionToGarmin(
  session: PlannedSession,
  ftp: FtpContext,
  modality: GarminModality
): Promise<SendToGarminResult> {
  const built = buildGarminPayload(session, ftp, modality);
  if (!built.ok) return { ok: false, error: built.error };
  return sendGarminPayload(built.payload);
}

/**
 * Sesión extra en el gimnasio (lib/extra-session.ts): por pulso, sin FTP ni
 * TSS — el servicio construye el workout a partir de la variante.
 */
function buildExtraSessionPayload(variant: ExtraSessionVariant, date: string, spice: boolean) {
  return { date, session_type: "extra_hr", variant, ...(spice ? { spice: true } : {}) };
}

export async function previewExtraSessionForGarmin(
  variant: ExtraSessionVariant,
  date: string,
  spice = false
): Promise<PreviewGarminResult> {
  return previewGarminPayload(buildExtraSessionPayload(variant, date, spice));
}

export async function sendExtraSessionToGarmin(
  variant: ExtraSessionVariant,
  date: string,
  spice = false
): Promise<SendToGarminResult> {
  return sendGarminPayload(buildExtraSessionPayload(variant, date, spice));
}
