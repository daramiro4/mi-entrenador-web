export interface SyncGarminResult {
  ok: boolean;
  error: string | null;
  date: string | null;
  activitiesSynced: number | null;
  fatigue: { acwrRatio: number | null; recommendation: string | null } | null;
}

function getGarminSyncConfig(): { serviceUrl: string; secret: string } | null {
  const serviceUrl = process.env.GARMIN_SYNC_SERVICE_URL;
  // Reutiliza el mismo secreto que ya protege api/send_workout.py -- ambos
  // endpoints viven en el mismo proyecto Vercel de mi-entrenador-garmin.
  const secret = process.env.GARMIN_SEND_SECRET;
  if (!serviceUrl || !secret) return null;
  return { serviceUrl, secret };
}

export async function triggerGarminSync(): Promise<SyncGarminResult> {
  const config = getGarminSyncConfig();
  if (!config) {
    return {
      ok: false,
      error: "El servicio de sincronización con Garmin no está configurado.",
      date: null,
      activitiesSynced: null,
      fatigue: null,
    };
  }

  try {
    const response = await fetch(config.serviceUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.secret}` },
    });

    const payload = (await response.json()) as {
      ok?: boolean;
      error?: string;
      date?: string;
      activities_synced?: number;
      fatigue?: { acwr_ratio: number | null; recommendation: string | null } | null;
    };

    if (!response.ok || !payload.ok) {
      return {
        ok: false,
        error: payload.error ?? `Error del servicio de Garmin (${response.status}).`,
        date: null,
        activitiesSynced: null,
        fatigue: null,
      };
    }

    return {
      ok: true,
      error: null,
      date: payload.date ?? null,
      activitiesSynced: payload.activities_synced ?? null,
      fatigue: payload.fatigue
        ? {
            acwrRatio: payload.fatigue.acwr_ratio,
            recommendation: payload.fatigue.recommendation,
          }
        : null,
    };
  } catch (e) {
    console.error("[garmin-sync] fallo de red al contactar con el servicio:", e instanceof Error ? e.message : e);
    return {
      ok: false,
      error: "Error de red al contactar con Garmin.",
      date: null,
      activitiesSynced: null,
      fatigue: null,
    };
  }
}

/** URL del endpoint de series: vive junto al de sincronización (mismo proyecto Vercel de mi-entrenador-garmin). */
function activityDetailsUrl(): string | null {
  const explicit = process.env.GARMIN_ACTIVITY_DETAILS_SERVICE_URL;
  if (explicit) return explicit;
  const sync = process.env.GARMIN_SYNC_SERVICE_URL;
  if (!sync) return null;
  try {
    return new URL("/api/activity_details", sync).toString();
  } catch {
    return null;
  }
}

export interface FetchSeriesResult {
  ok: boolean;
  /** La serie quedó guardada en Supabase (se lee de ahí). */
  stored: boolean;
  error: string | null;
}

/** Pide al servicio de Garmin que descargue y guarde la serie de vatios/pulso de una actividad antigua. */
export async function requestActivitySeries(activityId: number): Promise<FetchSeriesResult> {
  const url = activityDetailsUrl();
  const secret = process.env.GARMIN_SEND_SECRET;
  if (!url || !secret) return { ok: false, stored: false, error: "El servicio de Garmin no está configurado." };
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ activity_id: activityId }),
      signal: AbortSignal.timeout(45_000),
    });
    const payload = (await response.json()) as { ok?: boolean; stored?: boolean; error?: string };
    if (!response.ok || !payload.ok) {
      return { ok: false, stored: false, error: payload.error ?? `Error del servicio de Garmin (${response.status}).` };
    }
    return { ok: true, stored: payload.stored === true, error: null };
  } catch (e) {
    console.error("[activity-series] fallo al contactar con el servicio:", e instanceof Error ? e.message : e);
    return { ok: false, stored: false, error: "No se pudo contactar con Garmin." };
  }
}
