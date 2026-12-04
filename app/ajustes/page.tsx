import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/ui/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { PasswordForm } from "@/components/settings/PasswordForm";
import { ProvisionalFtpForm } from "@/components/settings/ProvisionalFtpForm";
import { MaxRideForm } from "@/components/settings/MaxRideForm";
import { HoursPerWeekForm } from "@/components/settings/HoursPerWeekForm";
import { GoalsForm } from "@/components/settings/GoalsForm";
import { ThemeSelector } from "@/components/settings/ThemeSelector";
import { RegenerateNarrativesButton } from "@/components/settings/RegenerateNarrativesButton";
import { resolveMaxRideMinutes } from "@/lib/ride-limits";
import { getActiveSeason } from "@/lib/seasons";
import { getLatestFtp } from "@/lib/metrics";

export default async function AjustesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [season, latestFtp] = await Promise.all([getActiveSeason(supabase, user.id), getLatestFtp(supabase, user.id)]);

  return (
    <AppShell active={null}>
      <h1 className="title-lg mb-6 px-1">Ajustes</h1>
      <div className="max-w-md space-y-6">
        <GlassCard aria-labelledby="apariencia-title">
          <h2 id="apariencia-title" className="mb-1 text-lg font-semibold">Apariencia</h2>
          <p className="mb-4 text-sm text-label-2">Automático sigue el modo claro u oscuro de tu dispositivo. Se guarda en este dispositivo.</p>
          <ThemeSelector />
        </GlassCard>
        {season && (
          <GlassCard>
            <h2 className="mb-1 text-lg font-semibold">FTP</h2>
            <p className="mb-4 text-sm text-label-2">
              {latestFtp
                ? `Tu FTP medido es ${latestFtp.ftp_watts} W (test de rampa) y es el que se usa para las zonas.`
                : "Aún no tienes un FTP medido. Mientras tanto las zonas usan el FTP que Garmin Connect tiene registrado o, si lo prefieres, el provisional que escribas aquí (tiene prioridad). Se sustituye solo cuando hagas el test de rampa."}
            </p>
            {!latestFtp && season.notes?.garmin_ftp_watts != null && (
              <p className="mb-4 text-sm text-label-2">
                Garmin Connect tiene registrado un FTP de <strong>{season.notes.garmin_ftp_watts} W</strong>
                {season.notes.garmin_ftp_date ? ` (leído el ${season.notes.garmin_ftp_date})` : ""}. Se usa solo si no escribes uno propio.
              </p>
            )}
            {!latestFtp && <ProvisionalFtpForm initialWatts={season.notes?.provisional_ftp_watts ?? null} />}
          </GlassCard>
        )}
        {season && (
          <GlassCard>
            <h2 className="mb-1 text-lg font-semibold">Objetivos</h2>
            <p className="mb-4 text-sm text-label-2">
              Puedes querer mejorar el FTP y el VO2max a la vez. La fecha de una carrera o evento es opcional.
            </p>
            {season.notes?.garmin_vo2max != null && (
              <p className="mb-4 text-sm text-label-2">
                Garmin Connect tiene registrado un VO2max de <strong>{season.notes.garmin_vo2max}</strong>
                {season.notes.garmin_vo2max_sport === "cycling" ? " (ciclismo)" : ""}
                {season.notes.garmin_vo2max_date ? ` (leído el ${season.notes.garmin_vo2max_date})` : ""}.
              </p>
            )}
            <GoalsForm
              initial={{
                wantsFtp: season.goal_type === "ftp_improvement" && (season.target_ftp != null || !(season.focus_areas ?? []).includes("vo2max")),
                targetFtp: season.target_ftp != null ? String(season.target_ftp) : "",
                wantsVo2max: (season.focus_areas ?? []).includes("vo2max"),
                targetVo2max: season.notes?.target_vo2max != null ? String(season.notes.target_vo2max) : "",
                eventDate: season.target_date ?? "",
                eventName: season.notes?.event_type ?? "",
              }}
            />
          </GlassCard>
        )}
        {season && (
          <GlassCard>
            <h2 className="mb-1 text-lg font-semibold">Volumen semanal</h2>
            <p className="mb-4 text-sm text-label-2">
              Cuánto tiempo puedes dedicar a la bici. El plan reparte el TSS de la semana a partir de aquí.
            </p>
            <HoursPerWeekForm initialHours={season.hours_per_week} />
          </GlassCard>
        )}
        {season && (
          <GlassCard>
            <h2 className="mb-1 text-lg font-semibold">Rodillo</h2>
            <p className="mb-4 text-sm text-label-2">
              Duración máxima de una salida de Z2. Las sesiones del plan y lo que envías a Garmin no pasan de aquí.
            </p>
            <MaxRideForm initialMinutes={resolveMaxRideMinutes(season.notes)} />
          </GlassCard>
        )}
        <GlassCard>
          <h2 className="mb-1 text-lg font-semibold">Narrativas semanales</h2>
          <p className="mb-4 text-sm text-label-2">
            Vuelve a escribir los resúmenes de semanas anteriores con los datos reales y un tono más honesto.
          </p>
          <RegenerateNarrativesButton />
        </GlassCard>
        <GlassCard>
          <h2 className="mb-1 text-lg font-semibold">Contraseña</h2>
          <p className="mb-4 text-sm text-label-2">
            Cuenta: {user.email}. Con una contraseña puedes entrar sin depender del correo.
          </p>
          <PasswordForm variant="secondary" />
        </GlassCard>
      </div>
    </AppShell>
  );
}
