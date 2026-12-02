import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "./supabase/database.types";
import type {
  PlannedSession,
  PlannedSessionDraft,
  PlannedSessionNotes,
  PlannedSessionStatus,
  SessionType,
} from "./types";
import { getMondayOfWeek, getWeekEndDate } from "./week";

type TypedSupabaseClient = SupabaseClient<Database>;

export async function getPlannedSessionsForWeek(
  supabase: TypedSupabaseClient,
  userId: string,
  weekStartDate: string
): Promise<PlannedSession[]> {
  const { data, error } = await supabase
    .from("planned_sessions")
    .select("*")
    .eq("user_id", userId)
    .gte("date", weekStartDate)
    .lte("date", getWeekEndDate(weekStartDate))
    .order("date");

  if (error) {
    throw new Error(`No se pudieron obtener las sesiones planificadas: ${error.message}`);
  }

  return data as PlannedSession[];
}

/** Todas las sesiones desde `sinceDate` hasta el domingo de la semana de `today`, inclusive. */
export async function getPlannedSessionsSince(
  supabase: TypedSupabaseClient,
  userId: string,
  sinceDate: string,
  today: string
): Promise<PlannedSession[]> {
  const { data, error } = await supabase
    .from("planned_sessions")
    .select("*")
    .eq("user_id", userId)
    .gte("date", sinceDate)
    .lte("date", getWeekEndDate(getMondayOfWeek(today)))
    .order("date");

  if (error) {
    throw new Error(`No se pudieron obtener las sesiones del bloque: ${error.message}`);
  }

  return data as PlannedSession[];
}

export async function getPlannedSessionById(
  supabase: TypedSupabaseClient,
  userId: string,
  plannedSessionId: string
): Promise<PlannedSession | null> {
  const { data, error } = await supabase
    .from("planned_sessions")
    .select("*")
    .eq("id", plannedSessionId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`No se pudo obtener la sesión planificada: ${error.message}`);
  }

  return data as PlannedSession | null;
}

export async function updatePlannedSessionStatus(
  supabase: TypedSupabaseClient,
  userId: string,
  plannedSessionId: string,
  status: PlannedSessionStatus
): Promise<void> {
  const { error } = await supabase
    .from("planned_sessions")
    .update({ status })
    .eq("id", plannedSessionId)
    .eq("user_id", userId);

  if (error) {
    throw new Error(`No se pudo actualizar el estado de la sesión: ${error.message}`);
  }
}

/**
 * Marca `plannedSessionId` como `skipped` y guarda en `notes` a qué sesión se
 * movió su TSS (fusionado con las notas ya existentes, ej. datos de la
 * ventana de reaclimatación — nunca se pisan). Esa marca es lo que impide
 * "deshacer" más tarde: revertir sin más dejaría el TSS duplicado.
 */
export async function skipPlannedSessionWithRedistribution(
  supabase: TypedSupabaseClient,
  userId: string,
  plannedSessionId: string,
  notes: PlannedSessionNotes
): Promise<void> {
  const { error } = await supabase
    .from("planned_sessions")
    .update({ status: "skipped", notes: notes as unknown as Json })
    .eq("id", plannedSessionId)
    .eq("user_id", userId);

  if (error) {
    throw new Error(`No se pudo saltar la sesión: ${error.message}`);
  }
}

/** Emparejamiento de actividades reales: marca `done` y enlaza `actual_activity_id`. */
export async function markPlannedSessionDoneFromActivity(
  supabase: TypedSupabaseClient,
  userId: string,
  plannedSessionId: string,
  activityId: number
): Promise<void> {
  const { error } = await supabase
    .from("planned_sessions")
    .update({ status: "done", actual_activity_id: activityId })
    .eq("id", plannedSessionId)
    .eq("user_id", userId);

  if (error) {
    throw new Error(`No se pudo enlazar la actividad a la sesión: ${error.message}`);
  }
}

/** Capa diaria adaptativa (decisión 4): baja el tipo/TSS de la sesión y la marca `degraded`. */
export async function degradePlannedSession(
  supabase: TypedSupabaseClient,
  userId: string,
  plannedSessionId: string,
  newSessionType: SessionType,
  newPlannedTss: number | null
): Promise<void> {
  const { error } = await supabase
    .from("planned_sessions")
    .update({ session_type: newSessionType, planned_tss: newPlannedTss, status: "degraded" })
    .eq("id", plannedSessionId)
    .eq("user_id", userId);

  if (error) {
    throw new Error(`No se pudo degradar la sesión: ${error.message}`);
  }
}

export async function setPlannedSessionTss(
  supabase: TypedSupabaseClient,
  userId: string,
  plannedSessionId: string,
  plannedTss: number
): Promise<void> {
  const { error } = await supabase
    .from("planned_sessions")
    .update({ planned_tss: plannedTss })
    .eq("id", plannedSessionId)
    .eq("user_id", userId);

  if (error) {
    throw new Error(`No se pudo actualizar el TSS de la sesión: ${error.message}`);
  }
}

/**
 * Mueve `plannedSessionId` a `newDate`. Si ese día ya tiene una fila `rest`
 * (el caso normal — `getValidPostponeDates` solo permite días vacíos o de
 * descanso), esa fila de descanso se borra para no dejar dos filas con la
 * misma fecha.
 */
export async function postponePlannedSession(
  supabase: TypedSupabaseClient,
  userId: string,
  plannedSessionId: string,
  newDate: string,
  conflictingRestSessionId: string | null
): Promise<void> {
  if (conflictingRestSessionId) {
    const { error: deleteError } = await supabase
      .from("planned_sessions")
      .delete()
      .eq("id", conflictingRestSessionId)
      .eq("user_id", userId);

    if (deleteError) {
      throw new Error(`No se pudo liberar el día de descanso: ${deleteError.message}`);
    }
  }

  const { error } = await supabase
    .from("planned_sessions")
    .update({ date: newDate })
    .eq("id", plannedSessionId)
    .eq("user_id", userId);

  if (error) {
    throw new Error(`No se pudo posponer la sesión: ${error.message}`);
  }
}

/**
 * Mueve `session` a `target.date`. Si ese día tenía una sesión de descanso se elimina (como al posponer); si tenía
 * otra sesión sin hacer, se INTERCAMBIAN (la otra pasa al día de origen). Ambas guardan `notes.moved_from`.
 */
export async function movePlannedSession(
  supabase: TypedSupabaseClient,
  userId: string,
  session: PlannedSession,
  target: { date: string; swapWith: PlannedSession | null; restSessionId: string | null }
): Promise<void> {
  const setDate = async (s: PlannedSession, date: string, from: string) => {
    const { error } = await supabase
      .from("planned_sessions")
      .update({ date, notes: { ...(s.notes ?? {}), moved_from: from } as unknown as Json })
      .eq("id", s.id)
      .eq("user_id", userId);
    if (error) throw new Error(`No se pudo mover la sesión: ${error.message}`);
  };

  if (target.swapWith) {
    // Primero la otra (al día que se libera); si falla la segunda, se deshace la primera para no dejar dos sesiones el mismo día.
    await setDate(target.swapWith, session.date, target.date);
    try {
      await setDate(session, target.date, session.date);
    } catch (e) {
      await supabase
        .from("planned_sessions")
        .update({ date: target.swapWith.date, notes: (target.swapWith.notes ?? null) as unknown as Json })
        .eq("id", target.swapWith.id)
        .eq("user_id", userId);
      throw e;
    }
    return;
  }

  if (target.restSessionId) {
    const { error } = await supabase
      .from("planned_sessions")
      .delete()
      .eq("id", target.restSessionId)
      .eq("user_id", userId);
    if (error) throw new Error(`No se pudo liberar el día de descanso: ${error.message}`);
  }
  await setDate(session, target.date, session.date);
}

export async function insertPlannedSessions(
  supabase: TypedSupabaseClient,
  userId: string,
  seasonId: number,
  drafts: PlannedSessionDraft[]
): Promise<PlannedSession[]> {
  const { data, error } = await supabase
    .from("planned_sessions")
    .insert(
      drafts.map((draft) => ({
        user_id: userId,
        season_id: seasonId,
        date: draft.date,
        session_type: draft.session_type,
        planned_tss: draft.planned_tss,
        notes: draft.notes as unknown as Json,
      }))
    )
    .select("*");

  if (error) {
    throw new Error(`No se pudieron guardar las sesiones planificadas: ${error.message}`);
  }

  return data as PlannedSession[];
}

/** Mezcla `patch` en `notes` de una sesión planificada sin perder el resto de claves. */
export async function mergePlannedSessionNotes(
  supabase: TypedSupabaseClient,
  userId: string,
  session: PlannedSession,
  patch: Record<string, unknown>
): Promise<void> {
  const notes = { ...(session.notes ?? {}), ...patch } as Json;
  const { error } = await supabase.from("planned_sessions").update({ notes }).eq("id", session.id).eq("user_id", userId);
  if (error) throw new Error(`No se pudieron guardar las notas de la sesión: ${error.message}`);
}

/** Reescribe tipo, TSS, estado y notas de una sesión (convertir en test de rampa o deshacerlo, lib/ramp-schedule.ts). */
export async function replacePlannedSessionContent(
  supabase: TypedSupabaseClient,
  userId: string,
  plannedSessionId: string,
  patch: { session_type: SessionType; planned_tss: number | null; status: PlannedSessionStatus; notes: PlannedSessionNotes | null }
): Promise<void> {
  const { error } = await supabase
    .from("planned_sessions")
    .update({
      session_type: patch.session_type,
      planned_tss: patch.planned_tss,
      status: patch.status,
      notes: patch.notes as unknown as Json,
    })
    .eq("id", plannedSessionId)
    .eq("user_id", userId);
  if (error) throw new Error(`No se pudo actualizar la sesión: ${error.message}`);
}
