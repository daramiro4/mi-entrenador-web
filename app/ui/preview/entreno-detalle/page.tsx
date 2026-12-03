import { notFound } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { DetailPreview } from "./DetailPreview";

export default async function PreviewActivityDetail({ searchParams }: { searchParams: Promise<{ k?: string }> }) {
  const k = (await searchParams).k;
  if (process.env.UI_PREVIEW !== "1" && process.env.NODE_ENV === "production") notFound();
  return (
    <AppShell active="hoy">
      <h1 className="mb-6 text-3xl font-semibold">Detalle del entreno</h1>
      <DetailPreview initial={k === "ramp" || k === "nochart" ? k : "z2"} />
    </AppShell>
  );
}
