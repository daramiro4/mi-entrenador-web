import type { ExtraSessionVariant } from "./extra-session";
import type { PlannedSession } from "./types";
import { hrAdjustedFtp } from "./hr-adjustment";
import { resolveBaseFtp, type FtpSource } from "./ftp-base";
import { RIDE_LIMITS, z2MinutesForTss } from "./ride-limits";
import { buildSpinningPayload } from "./spinning";
import { isRampTest } from "./labels";

export interface SendToGarminResult {
  ok: boolean;
  error: string | null;
}

export interface GarminWorkoutStepPreview {
  label: string;
  duration_minutes: number;
  target_low_watts?: number;
  target_high_watts?: number;
  /** Solo en los entrenos por pulso (bici extra, spinning): número de zona de pulso de Garmin (1-5). */
  target_hr_zone?: number;
  /** Paso sin duración que termina al pulsar Lap (calidad en carretera, `lap_start`). `duration_minutes` es 0. */
  until_lap?: boolean;
}

export interface GarminWorkoutPreview {
  workout_name: string;
  estimated_duration_minutes: number;
  steps: GarminWorkoutStepPreview[];
}

/** De dónde salen las zonas de una sesión: lo que la vista previa usa para explicarse (solo sesiones del plan, no la extra por pulso). */
export interface GarminPreviewContext {
  date: string;
  session_type: "quality" | "z2";
  planned_tss: number | null;
  /** Duración fija de las Z2 de reaclimatación (sin TSS planificado). */
  duration_minutes: number | null;
  /** FTP con el que el servicio calcula los vatios (ya con los descuentos). */
  ftp_watts: number | null;
  ftp_source: FtpSource | null;
  /** Descuento de reaclimatación aplicado, en fracción negativa (-0.15 = -15 %); 0 si no se aplicó. */
  reacclimatization_discount_pct: number;
  /** Descuento por pulso aplicado, en % (8 = -8 %); 0 si no se aplicó. */
  hr_discount_pct: number;
  /** Se puede enviar en versión carretera (cada serie empieza al pulsar Lap): calidad que no es el test de rampa. */
  lap_start_available: boolean;
  /** Esta vista previa es la versión carretera. */
  lap_start: boolean;
}

/** Opciones de envío elegidas en la vista previa. */
export interface GarminSendOptions {
  /** Calidad en carretera: cada serie empieza al pulsar Lap (se ignora fuera de la calidad o en el test de rampa). */
  lapStart?: boolean;
}

export interface PreviewGarminResult {
  ok: boolean;
  error: string | null;
  preview: GarminWorkoutPreview | null;
  context?: GarminPreviewContext | null;
}

/** session_type que sí tienen contenido de potencia traducible a un workout de Garmin. */
const GARMIN_SUPPORTED_SESSION_TYPES = new Set(["quality", "z2"]);

type GarminPayloadResult =
  | { ok: true; payload: Record<string, unknown>; context: GarminPreviewContext }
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

function buildGarminPayload(session: PlannedSession, ftp: FtpContext, options: GarminSendOptions = {}): GarminPayloadResult {
  if (!GARMIN_SUPPORTED_SESSION_TYPES.has(session.session_type)) {
    return { ok: false, error: "Este tipo de sesión no se puede enviar a Garmin." };
  }

  // Las z2 de la ventana de reaclimatación (decisión 5) no llevan planned_tss
  // a propósito -- llevan una duración fija en su lugar (lib/plan-generator.ts).
  let durationMinutes =
    session.session_type === "z2" ? session.notes?.duration_minutes ?? null : null;

  // Tope de duración de las Z2 (rodillo): se aplica al enviar, así también recorta sesiones ya generadas.
  const maxRideMinutes = ftp.maxRideMinutes ?? RIDE_LIMITS.default;
  let cappedPlannedTss = session.planned_tss;
  if (session.session_type === "z2") {
    const naturalMinutes = durationMinutes ?? (session.planned_tss != null ? z2MinutesForTss(session.planned_tss) : null);
    if (naturalMinutes != null && naturalMinutes > maxRideMinutes) {
      durationMinutes = maxRideMinutes;
      cappedPlannedTss = null;
    }
  }

  // El test de rampa es calidad sin TSS a propósito: el servicio construye la rampa a partir del FTP.
  const rampTest = isRampTest(session);
  const lapStartAvailable = session.session_type === "quality" && !rampTest;
  const lapStart = lapStartAvailable && options.lapStart === true;

  if (!rampTest && session.planned_tss == null && durationMinutes == null) {
    return { ok: false, error: "La sesión no tiene un TSS planificado." };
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
  const effectiveFtpWatts = base.watts;

  // Ajuste por pulso (lib/hr-adjustment.ts): solo Z2, encima del FTP efectivo (que ya trae la reaclimatación).
  const ftpForZones =
    session.session_type === "z2" && ftp.hrDiscountPct > 0
      ? hrAdjustedFtp(effectiveFtpWatts, ftp.hrDiscountPct)
      : effectiveFtpWatts;

  const hrApplied = session.session_type === "z2" && ftp.hrDiscountPct > 0;
  const reaclimatization =
    session.session_type === "z2" && base.source === "measured"
      ? Math.min(0, session.notes?.reacclimatization_discount_pct ?? 0)
      : 0;

  return {
    ok: true,
    context: {
      date: session.date,
      session_type: session.session_type as "quality" | "z2",
      planned_tss: cappedPlannedTss,
      duration_minutes: durationMinutes,
      ftp_watts: ftpForZones,
      ftp_source: base.source,
      reacclimatization_discount_pct: reaclimatization,
      hr_discount_pct: hrApplied ? ftp.hrDiscountPct : 0,
      lap_start_available: lapStartAvailable,
      lap_start: lapStart,
    },
    payload: {
      date: session.date,
      session_type: session.session_type,
      ftp_watts: ftpForZones,
      ...(rampTest
        ? { ramp_test: true }
        : cappedPlannedTss != null
          ? { planned_tss: cappedPlannedTss }
          : { duration_minutes: durationMinutes }),
      ...(lapStart ? { lap_start: true } : {}),
    },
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
  | { ok: true; preview: GarminWorkoutPreview | null }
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
      preview?: GarminWorkoutPreview;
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
  return { ok: true, error: null, preview: result.preview };
}

async function sendGarminPayload(payload: Record<string, unknown>): Promise<SendToGarminResult> {
  const result = await postToGarminService(payload);
  return result.ok ? { ok: true, error: null } : { ok: false, error: result.error };
}

export async function previewPlannedSessionForGarmin(
  session: PlannedSession,
  ftp: FtpContext,
  options: GarminSendOptions = {}
): Promise<PreviewGarminResult> {
  const built = buildGarminPayload(session, ftp, options);
  if (!built.ok) return { ok: false, error: built.error, preview: null };
  const result = await previewGarminPayload(built.payload);
  return { ...result, context: built.context };
}

export async function sendPlannedSessionToGarmin(
  session: PlannedSession,
  ftp: FtpContext,
  options: GarminSendOptions = {}
): Promise<SendToGarminResult> {
  const built = buildGarminPayload(session, ftp, options);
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

/**
 * Sesión del plan hecha en spinning por pulso (lib/spinning.ts): el servicio construye el entreno por zonas
 * de pulso, sin FTP. La duración de la Z2 respeta el mismo tope que el rodillo.
 */
export async function previewPlannedSessionAsSpinning(session: PlannedSession, maxRideMinutes: number): Promise<PreviewGarminResult> {
  const built = buildSpinningPayload(session, maxRideMinutes);
  if (!built.ok) return { ok: false, error: built.error, preview: null };
  return previewGarminPayload(built.payload);
}

export async function sendPlannedSessionAsSpinning(session: PlannedSession, maxRideMinutes: number): Promise<SendToGarminResult> {
  const built = buildSpinningPayload(session, maxRideMinutes);
  if (!built.ok) return { ok: false, error: built.error };
  return sendGarminPayload(built.payload);
}
