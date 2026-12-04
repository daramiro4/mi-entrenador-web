import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getActiveSeason } from "@/lib/seasons";
import { z2TargetContext } from "@/lib/z2-target";
import { getFatigueIndexHistory, getFtpHistory } from "@/lib/metrics";
import { getActivitiesBetween, getRecentActivities } from "@/lib/activities";
import { getPlannedSessionsSince } from "@/lib/planned-sessions";
import {
  getStrengthSessionsForActivities,
  getStrengthSessionsSince,
  groupStrengthSessionsByActivityId,
} from "@/lib/strength-sessions";
import { computeBadges, computeStreak, computeTotals, sumPlannedTss, sumTss } from "@/lib/dashboard-stats";
import { buildFitnessTrendPoints } from "@/lib/fitness-trend";
import { addDays, getMondayOfWeek, todayISODate } from "@/lib/week";
import { AppShell } from "@/components/ui/AppShell";
import { FtpProgressionChart } from "@/components/dashboard/FtpProgressionChart";
import { FitnessTrendChart } from "@/components/dashboard/FitnessTrendChart";
import { TotalsCard } from "@/components/dashboard/TotalsCard";
import { ActivityFeed } from "@/components/dashboard/ActivityFeed";

const ACTIVITY_FEED_PAGE_SIZE = 12;

/** Progreso: lo que antes vivía al final de Hoy (FTP, forma, totales y actividades). Mismos datos, solo cambia de sitio. */
export default async function ProgresoPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const season = await getActiveSeason(supabase, user.id);
  if (!season) redirect("/onboarding");

  const today = todayISODate();
  const weekStartDate = getMondayOfWeek(today);
  const [fatigueTrendRows, ftpHistory, recentActivities, activities84, plannedSince84, strengthSinceMonth] = await Promise.all([
    getFatigueIndexHistory(supabase, user.id, addDays(today, -89)),
    getFtpHistory(supabase, user.id),
    getRecentActivities(supabase, user.id, { limit: ACTIVITY_FEED_PAGE_SIZE, offset: 0 }),
    getActivitiesBetween(supabase, user.id, addDays(weekStartDate, -77), today),
    getPlannedSessionsSince(supabase, user.id, addDays(weekStartDate, -77), today),
    getStrengthSessionsSince(supabase, user.id, `${today.slice(0, 7)}-01`),
  ]);

  const strengthActivityIds = recentActivities.filter((a) => a.activity_type === "strength").map((a) => a.id);
  const initialStrengthSessions =
    strengthActivityIds.length > 0 ? await getStrengthSessionsForActivities(supabase, user.id, strengthActivityIds) : [];

  // Misma racha que en Hoy: la semana en curso solo cuenta si ya está cumplida.
  const weekTotals = Array.from({ length: 12 }, (_, i) => {
    const start = addDays(weekStartDate, -7 * i);
    const end = addDays(start, 6);
    return {
      plannedTss: sumPlannedTss(plannedSince84.filter((s) => s.date >= start && s.date <= end), z2TargetContext(season.notes)),
      completedTss: sumTss(activities84.filter((a) => a.date >= start && a.date <= end)),
    };
  });
  const current = weekTotals[0];
  const streak = computeStreak(
    current.plannedTss > 0 && current.completedTss / current.plannedTss >= 0.85 ? weekTotals : weekTotals.slice(1)
  );
  const totals = computeTotals(strengthSinceMonth, activities84, today);
  const badges = computeBadges({ streak, totals, activityCount: activities84.length });

  return (
    <AppShell active="progreso">
      <header className="mb-4 px-1 pb-2 pt-1">
        <h1 className="title-lg">Progreso</h1>
      </header>
      <div className="flex flex-wrap gap-3 sm:gap-4">
        <div className="min-w-0 flex-[1_1_460px]">
          <FtpProgressionChart history={ftpHistory} targetFtp={season.target_ftp} today={today} />
        </div>
        <div className="min-w-0 flex-[1_1_460px]">
          <FitnessTrendChart points90={buildFitnessTrendPoints(fatigueTrendRows)} />
        </div>
        <div className="min-w-0 flex-[1_1_420px]">
          <TotalsCard totals={totals} badges={badges} />
        </div>
        <div className="min-w-0 flex-[1.4_1_460px]">
          <ActivityFeed
            initialActivities={recentActivities}
            initialStrengthSessionsByActivityId={groupStrengthSessionsByActivityId(initialStrengthSessions)}
            initialHasMore={recentActivities.length === ACTIVITY_FEED_PAGE_SIZE}
            pageSize={ACTIVITY_FEED_PAGE_SIZE}
          />
        </div>
      </div>
    </AppShell>
  );
}
