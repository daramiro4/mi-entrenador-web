"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getPlannedSessionById,
  getPlannedSessionsForWeek,
  movePlannedSession,
  replacePlannedSessionContent,
  setPlannedSessionTss,
  skipPlannedSessionWithRedistribution,
  updatePlannedSessionStatus,
} from "@/lib/planned-sessions";
import { getValidMoveTargets } from "@/lib/postpone";
import { getValidRedistributionDates } from "@/lib/redistribute";
import { getMondayOfWeek, todayISODate } from "@/lib/week";
import {
  canRevertRampTest,
  canScheduleRampTest,
  rampTestConversionPatch,
  rampTestRevertPatch,
} from "@/lib/ramp-schedule";

export interface PlannedSessionActionResult {
  ok: boolean;
  error: string | null;
}

export async function markPlannedSessionDoneAction(
  plannedSessionId: string
): Promise<PlannedSessionActionResult> {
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

  await updatePlannedSessionStatus(supabase, user.id, plannedSessionId, "done");
  revalidatePath("/dashboard");
  return { ok: true, error: null };
}

export async function skipPlannedSessionAction(
  plannedSessionId: string,
  redistributeToDate: string | null
): Promise<PlannedSessionActionResult> {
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

  if (redistributeToDate === null) {
    await updatePlannedSessionStatus(supabase, user.id, plannedSessionId, "skipped");
    revalidatePath("/dashboard");
    return { ok: true, error: null };
  }

  const weekSessions = await getPlannedSessionsForWeek(
    supabase,
    user.id,
    getMondayOfWeek(session.date)
  );
  const validDates = getValidRedistributionDates(weekSessions, session, todayISODate());

  if (!validDates.includes(redistributeToDate)) {
    return { ok: false, error: "Ese día ya no está disponible para mover el TSS." };
  }

  const target = weekSessions.find((s) => s.date === redistributeToDate);
  if (!target || session.planned_tss == null) {
    return { ok: false, error: "No se encontró el día de destino." };
  }

  await skipPlannedSessionWithRedistribution(supabase, user.id, plannedSessionId, {
    ...(session.notes ?? {}),
    redistributed_to_session_id: target.id,
    redistributed_tss: session.planned_tss,
  });
  await setPlannedSessionTss(
    supabase,
    user.id,
    target.id,
    (target.planned_tss ?? 0) + session.planned_tss
  );
  revalidatePath("/dashboard");
  return { ok: true, error: null };
}

export async function undoPlannedSessionStatusAction(
  plannedSessionId: string
): Promise<PlannedSessionActionResult> {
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

  if (session.status !== "done" && session.status !== "skipped") {
    return { ok: false, error: "No hay nada que deshacer." };
  }

  if (session.notes?.redistributed_to_session_id) {
    return {
      ok: false,
      error: "No se puede deshacer: el TSS ya se movió a otro día.",
    };
  }

  await updatePlannedSessionStatus(supabase, user.id, plannedSessionId, "planned");
  revalidatePath("/dashboard");
  return { ok: true, error: null };
}

export async function postponePlannedSessionAction(
  plannedSessionId: string,
  newDate: string
): Promise<PlannedSessionActionResult> {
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

  const weekSessions = await getPlannedSessionsForWeek(
    supabase,
    user.id,
    getMondayOfWeek(session.date)
  );
  // Se revalida en el servidor con los datos actuales: el cliente pudo quedarse con la semana desactualizada.
  const target = getValidMoveTargets(weekSessions, session, todayISODate()).find((t) => t.date === newDate);
  if (!target) {
    return { ok: false, error: "Ese día ya no está disponible para mover la sesión." };
  }

  const restSession = weekSessions.find((s) => s.date === newDate && s.session_type === "rest");

  await movePlannedSession(supabase, user.id, session, {
    date: target.date,
    swapWith: target.swapWith,
    restSessionId: restSession?.id ?? null,
  });
  revalidatePath("/dashboard");
  return { ok: true, error: null };
}

/** Convierte esta sesión (Z2, calidad o descanso) en el test de rampa de la semana. Se puede deshacer. */
export async function scheduleRampTestAction(plannedSessionId: string): Promise<PlannedSessionActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const session = await getPlannedSessionById(supabase, user.id, plannedSessionId);
  if (!session) return { ok: false, error: "No se encontró la sesión planificada." };

  const weekSessions = await getPlannedSessionsForWeek(supabase, user.id, getMondayOfWeek(session.date));
  if (!canScheduleRampTest(session, weekSessions, todayISODate())) {
    return { ok: false, error: "Esta sesión no se puede convertir en test de rampa (ya hay uno esa semana, o es una sesión pasada o hecha)." };
  }

  await replacePlannedSessionContent(supabase, user.id, session.id, rampTestConversionPatch(session));
  revalidatePath("/dashboard");
  return { ok: true, error: null };
}

/** Quita un test de rampa añadido a mano y devuelve la sesión a lo que era. */
export async function revertRampTestAction(plannedSessionId: string): Promise<PlannedSessionActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const session = await getPlannedSessionById(supabase, user.id, plannedSessionId);
  if (!session) return { ok: false, error: "No se encontró la sesión planificada." };
  if (!canRevertRampTest(session)) return { ok: false, error: "Este test de rampa no se puede quitar." };

  await replacePlannedSessionContent(supabase, user.id, session.id, rampTestRevertPatch(session));
  revalidatePath("/dashboard");
  return { ok: true, error: null };
}
