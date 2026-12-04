import Link from "next/link";
import { userHasPassword } from "@/lib/auth-validation";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getActiveSeason } from "@/lib/seasons";
import { adaptationPhrase } from "@/lib/dashboard-v2";
import { DEMO_NARRATIVE, demoWeek } from "@/lib/demo-data";
import { getActivitiesBetween, getActivitiesForWeek } from "@/lib/activities";
import { TodayHeader } from "@/components/dashboard/TodayHeader";
import { resolveBaseFtp } from "@/lib/ftp-base";
import { hrAdjustedFtp, HR_ADJUSTMENT, z2PowerRange } from "@/lib/hr-adjustment";
import type { FatigueRecommendation } from "@/lib/types";
import { getLatestFtp, getLatestFatigueIndex } from "@/lib/metrics";
import { getPlannedSessionsForWeek, getPlannedSessionsSince } from "@/lib/planned-sessions";
import { getStrengthSessionsForWeek } from "@/lib/strength-sessions";
import { computeProgressSignal } from "@/lib/progress";
import { z2TargetContext } from "@/lib/z2-target";
import { getLatestWeeklyNarrative } from "@/lib/weekly-narratives";
import { addDays, getMondayOfWeek, todayISODate } from "@/lib/week";
import { AppShell } from "@/components/ui/AppShell";
import { StatusCard } from "@/components/dashboard/StatusCard";
import { WeekHeader } from "@/components/dashboard/WeekHeader";
import { getProfileName } from "@/lib/profile";
import {
  computeStreak, greeting, plannedTssIsEstimated, redistributionLine, sumPlannedTss, sumTss,
} from "@/lib/dashboard-stats";
import { TodaySessionCard, type PowerInfo } from "@/components/dashboard/TodaySessionCard";
import { SeasonSummaryCard } from "@/components/dashboard/SeasonSummaryCard";
import { WeeklyNarrativeCard } from "@/components/dashboard/WeeklyNarrativeCard";
import { WeeklyStrip } from "@/components/dashboard/WeeklyStrip";
import { ChangeGoalButton } from "@/components/dashboard/ChangeGoalButton";
import { DashboardSyncEffect } from "@/components/dashboard/DashboardSyncEffect";
import { RampTestResultCard } from "@/components/dashboard/RampTestResultCard";
import { findPendingRampResult } from "@/lib/ramp-test";
import { FtpSuggestionCard } from "@/components/dashboard/FtpSuggestionCard";
import { proposeFtpUpdate } from "@/lib/ftp-suggestion";
import { pickRampTestDay } from "@/lib/ramp-schedule";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ demo?: string }> }) {
  // Modo demo: ?demo=1, solo fuera de producción. Rellena con datos de ejemplo lo que no tiene datos reales.
  const demoOn = (await searchParams).demo === "1" && process.env.NODE_ENV !== "production";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const season = await getActiveSeason(supabase, user.id);
  if (!season) {
    redirect("/onboarding");
  }
  // Objetivo de las Z2 tal como se envían al reloj (tope del rodillo y descuento por pulso): lib/z2-target.ts.
  const z2Ctx = z2TargetContext(season.notes);

  const today = todayISODate();
  const weekStartDate = getMondayOfWeek(today);
  const [
    latestFtp,
    fatigueIndex,
    weeklySessions,
    latestNarrative,
    weeklyActivities,
    weeklyStrengthSessions,
    profileName,
    activities84,
    plannedSince84,
  ] = await Promise.all([
    getLatestFtp(supabase, user.id),
    getLatestFatigueIndex(supabase, user.id),
    getPlannedSessionsForWeek(supabase, user.id, weekStartDate),
    getLatestWeeklyNarrative(supabase, user.id),
    getActivitiesForWeek(supabase, user.id, weekStartDate),
    getStrengthSessionsForWeek(supabase, user.id, weekStartDate),
    getProfileName(supabase, user.id),
    getActivitiesBetween(supabase, user.id, addDays(weekStartDate, -77), today),
    getPlannedSessionsSince(supabase, user.id, addDays(weekStartDate, -77), today),
  ]);

  const progress = latestFtp
    ? computeProgressSignal(
        await getPlannedSessionsSince(supabase, user.id, latestFtp.date, today),
        z2Ctx
      )
    : null;

  // Test de rampa hecho con potencia y aún sin resolver (guardar/descartar el FTP). Las últimas 12 semanas bastan.
  const pendingRamp = findPendingRampResult(plannedSince84, activities84);

  // Actualización periódica del FTP sin test nuevo (mejor 20 min o FTP de Garmin). No compite con la tarjeta del test.
  const ftpProposal =
    pendingRamp || !latestFtp
      ? null
      : proposeFtpUpdate({
          today,
          measured: { ftp_watts: Number(latestFtp.ftp_watts), date: latestFtp.date },
          garminFtp: season.notes?.garmin_ftp_watts ?? null,
          activities: activities84,
          dismissed: season.notes?.ftp_suggestion_dismissed ?? null,
        });

  // Semana actual + 11 anteriores (de la más reciente a la más antigua) para la racha.
  const weekTotals = Array.from({ length: 12 }, (_, i) => {
    const start = addDays(weekStartDate, -7 * i);
    const end = addDays(start, 6);
    return {
      plannedTss: sumPlannedTss(plannedSince84.filter((s) => s.date >= start && s.date <= end), z2Ctx),
      plannedIsEstimate: plannedTssIsEstimated(plannedSince84.filter((s) => s.date >= start && s.date <= end), z2Ctx),
      completedTss: sumTss(activities84.filter((a) => a.date >= start && a.date <= end)),
    };
  });
  const currentWeek = weekTotals[0];
  // La semana en curso solo suma a la racha si ya está cumplida; si no, cuenta desde la anterior.
  const streak = computeStreak(
    currentWeek.plannedTss > 0 && currentWeek.completedTss / currentWeek.plannedTss >= 0.85
      ? weekTotals
      : weekTotals.slice(1)
  );

  // --- Datos de la vista (con relleno de ejemplo solo en modo demo) ---
  const sessionsView = weeklySessions.length === 0 && demoOn ? demoWeek(today) : weeklySessions;
  const usingDemoWeek = sessionsView !== weeklySessions;
  const completedTssView = usingDemoWeek ? sessionsView.filter((s) => s.status === "done").reduce((a, s) => a + (s.planned_tss ?? 0), 0) : currentWeek.completedTss;
  const plannedTssView = usingDemoWeek ? sumPlannedTss(sessionsView) : currentWeek.plannedTss;
  const narrativeView = latestNarrative ?? (demoOn ? { narrative: DEMO_NARRATIVE } : null);

  const todaySession = sessionsView.find((s) => s.date === today) ?? null;
  const recommendation = (fatigueIndex?.recommendation as FatigueRecommendation | null) ?? null;
  const hrDiscountPct = season.notes?.hr_discount_pct ?? 0;

  // Potencia de la Z2 de hoy: % del FTP y vatios, con el ajuste por pulso vigente.
  let power: PowerInfo | null = null;
  if (todaySession?.session_type === "z2") {
    const base = resolveBaseFtp({
      measured: latestFtp?.ftp_watts ?? null,
      provisional: season.notes?.provisional_ftp_watts ?? null,
      garmin: season.notes?.garmin_ftp_watts ?? null,
      sessionType: "z2",
      notes: todaySession.notes,
    });
    const factor = 1 - hrDiscountPct / 100;
    const range = base ? z2PowerRange(hrAdjustedFtp(base.watts, hrDiscountPct)) : null;
    power = {
      pctLow: Math.round(HR_ADJUSTMENT.Z2_LOW_PCT * 100 * factor),
      pctHigh: Math.round(HR_ADJUSTMENT.Z2_HIGH_PCT * 100 * factor),
      wattsLow: range?.low ?? null,
      wattsHigh: range?.high ?? null,
    };
  }
  const adaptation = adaptationPhrase({ session: todaySession, recommendation, hrDiscountPct });

  const dateLabel = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${today}T12:00:00`));

  return (
    <AppShell active="hoy">
      <DashboardSyncEffect />
      {!userHasPassword(user) && (
        <Link
          href="/ajustes"
          className="glass-card mb-3 block !px-4 !py-3 text-sm text-label"
        >
          Aún no tienes contraseña. <span className="font-semibold text-accent">Fíjala en Ajustes</span> para entrar sin depender del correo.
        </Link>
      )}
      {!latestFtp && season.notes?.provisional_ftp_watts == null && season.notes?.garmin_ftp_watts == null && (
        <Link
          href="/ajustes"
          className="glass-card mb-3 block !px-4 !py-3 text-sm text-label"
        >
          Aún no tienes un FTP. <span className="font-semibold text-accent">Indica uno provisional en Ajustes</span> (sirve el que estima Garmin) para calcular bien las zonas.
        </Link>
      )}

      <TodayHeader dateLabel={dateLabel} greeting={greeting(new Date().getHours(), profileName)} />

      <div className="flex flex-col gap-3 sm:gap-4">
        {pendingRamp && (
          <RampTestResultCard
            plannedSessionId={pendingRamp.session.id}
            testDate={pendingRamp.session.date}
            bestMinuteWatts={pendingRamp.bestMinuteWatts}
            suggestedFtp={pendingRamp.suggestedFtp}
            previousFtp={latestFtp?.ftp_watts != null ? Number(latestFtp.ftp_watts) : null}
          />
        )}
        {ftpProposal && latestFtp && (
          <FtpSuggestionCard
            proposal={ftpProposal}
            measuredFtp={Number(latestFtp.ftp_watts)}
            rampSlot={ftpProposal.kind === "retest" ? pickRampTestDay(weeklySessions, today) : undefined}
            today={today}
          />
        )}

        {/* 1. Estado + sesión de hoy */}
        <div className="flex flex-wrap gap-3 sm:gap-4">
          <div className="min-w-0 flex-[5_1_320px]">
            <StatusCard fatigueIndex={fatigueIndex} />
          </div>
          <div className="min-w-0 flex-[7_1_400px]">
            <TodaySessionCard
              todaySession={todaySession}
              weekSessions={sessionsView}
              activities={weeklyActivities}
              strengthSessions={weeklyStrengthSessions}
              today={today}
              adaptation={adaptation}
              power={power}
              z2Ctx={z2Ctx}
            />
          </div>
        </div>

        {/* 2. Esta semana */}
        <WeeklyStrip
          sessions={sessionsView}
          activities={weeklyActivities}
          strengthSessions={weeklyStrengthSessions}
          today={today}
          weekStartDate={weekStartDate}
          z2Ctx={z2Ctx}
          header={
            <WeekHeader
              completedTss={completedTssView}
              targetTss={plannedTssView}
              targetIsEstimate={usingDemoWeek ? false : currentWeek.plannedIsEstimate}
              blockPct={progress?.pct ?? null}
              streak={streak}
              redistribution={redistributionLine(sessionsView)}
            />
          }
        />

        {/* 3. Lectura semanal + temporada/FTP */}
        <div className="flex flex-wrap gap-3 sm:gap-4">
          <div className="min-w-0 flex-[7_1_400px]">
            <WeeklyNarrativeCard narrative={narrativeView} />
          </div>
          <div className="min-w-0 flex-[5_1_320px]">
            <SeasonSummaryCard season={season} currentFtpWatts={latestFtp?.ftp_watts ?? null} progress={progress} />
          </div>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2 px-1">
        <ChangeGoalButton />
        <Link href="/ajustes" className="inline-flex min-h-11 items-center px-3 text-[15px] font-medium text-accent">
          Ajustes
        </Link>
      </div>
      {demoOn && (
        <p className="mt-6 text-center text-xs text-label-2">Datos de ejemplo</p>
      )}
    </AppShell>
  );
}
