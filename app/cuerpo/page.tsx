import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getDailyMetricsHistory } from "@/lib/metrics";
import { addDays, todayISODate } from "@/lib/week";
import { AppShell } from "@/components/ui/AppShell";
import { CuerpoView } from "@/components/dashboard/CuerpoView";

/** Cuerpo: señales de recuperación de Garmin (daily_metrics). Solo lectura; no toca el cálculo de fatiga. */
export default async function CuerpoPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const today = todayISODate();
  const history = await getDailyMetricsHistory(supabase, user.id, addDays(today, -364));

  return (
    <AppShell active="cuerpo">
      <CuerpoView history={history} today={today} />
    </AppShell>
  );
}
