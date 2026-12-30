import { notFound } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { ModalitySheetDemo } from "./ModalitySheetDemo";

/**
 * Ejemplo de la hoja «Enviar a Garmin» (elegir modalidad) con datos de muestra: la real necesita sesión y el
 * servicio de Garmin. `?modalidad=rodillo|gimnasio|calle` la abre con una ya elegida; `?rampa=1`, como test de rampa.
 */
export default async function PreviewEnvioGarmin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (process.env.UI_PREVIEW !== "1" && process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  return (
    <AppShell active="hoy">
      <ModalitySheetDemo initial={params.modalidad ?? null} ramp={params.rampa === "1"} />
    </AppShell>
  );
}
