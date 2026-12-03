"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { fetchActivitySeriesAction, generateActivityAnalysisAction, loadActivityDetailAction } from "@/app/dashboard/activity-detail-actions";
import { analyze, type ActivityDetailData, type ActivitySeries, type SessionKind, type StoredAnalysis } from "@/lib/activity-analysis";
import { getActivityTypeLabel } from "@/lib/labels";
import { PowerCurveChart, RampStepsChart, TimeSeriesChart, ZoneBars } from "./ActivityCharts";

const KIND_LABEL: Record<SessionKind, string> = {
  z2: "Zona 2",
  quality: "Calidad",
  ramp_test: "Test de rampa",
  strength: "Fuerza",
  other: "Fuera del plan",
};

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

function longDate(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

const nf = (n: number, digits = 0) => n.toFixed(digits).replace(".", ",");

interface Tile {
  label: string;
  value: string;
  hint?: string;
}

function tilesFor(data: ActivityDetailData, stats: ReturnType<typeof analyze>["stats"], decoupling: number | null): Tile[] {
  const tiles: Tile[] = [];
  if (stats.durationMin != null) tiles.push({ label: "Duración", value: `${Math.round(stats.durationMin)} min` });
  if (stats.avgPower != null) tiles.push({ label: "Potencia media", value: `${Math.round(stats.avgPower)} W` });
  if (stats.normalizedPower != null) tiles.push({ label: "Pot. normalizada", value: `${Math.round(stats.normalizedPower)} W`, hint: "Lo que costó de verdad, contando los picos" });
  if (stats.tss != null) tiles.push({ label: "TSS", value: String(Math.round(stats.tss)), hint: "Carga del entreno" });
  if (stats.avgHr != null) tiles.push({ label: "Pulso medio", value: `${Math.round(stats.avgHr)} ppm` });
  if (stats.maxHr != null) tiles.push({ label: "Pulso máximo", value: `${Math.round(stats.maxHr)} ppm` });
  if (stats.intensityFactor != null) tiles.push({ label: "Intensidad (IF)", value: nf(stats.intensityFactor, 2), hint: "1,00 = un esfuerzo a tu FTP durante una hora" });
  if (stats.variabilityIndex != null) tiles.push({ label: "Variabilidad", value: nf(stats.variabilityIndex, 2), hint: "1,00 = ritmo constante" });
  if (stats.efficiency != null && data.context.kind === "z2") tiles.push({ label: "Eficiencia", value: `${nf(stats.efficiency, 2)} W/ppm`, hint: "Vatios por pulsación: si sube con el tiempo, mejoras" });
  if (decoupling != null) tiles.push({ label: "Desacople", value: `${nf(decoupling, 1)} %`, hint: decoupling <= 5 ? "Pulso estable: ritmo aeróbico sostenido" : "El pulso derivó respecto a los vatios" });
  if (stats.aerobicEffect != null) tiles.push({ label: "Efecto aeróbico", value: nf(stats.aerobicEffect, 1), hint: "De 0 a 5, según Garmin" });
  return tiles;
}

export interface ActivityDetailViewProps {
  data: ActivityDetailData;
  series: ActivitySeries | null;
  seriesState: "idle" | "loading" | "error";
  seriesError: string | null;
  onRetrySeries: () => void;
  analysis: StoredAnalysis | null;
  analysisState: "idle" | "loading" | "error";
  regenerating: boolean;
  onRegenerate: () => void;
  onRetryAnalysis: () => void;
  onManage?: () => void;
}

/** Contenido del globo: solo pinta (sin acceso a datos), para poder verlo con datos de ejemplo en /ui/preview. */
export function ActivityDetailView({ data, series, seriesState, seriesError, onRetrySeries, analysis, analysisState, regenerating, onRegenerate, onRetryAnalysis, onManage }: ActivityDetailViewProps) {
  const merged = useMemo(() => ({ ...data, series }), [data, series]);
  const bundle = useMemo(() => analyze(merged), [merged]);
  const ctx = data.context;
  const isRamp = ctx.kind === "ramp_test";
  const sport = getActivityTypeLabel(data.activity.activityType);
  const tiles = tilesFor(data, bundle.stats, bundle.decoupling);
  const showChartArea = data.activity.activityType !== "strength";
  const analysisLoading = analysis == null && analysisState !== "error";

  return (
    <div className="flex flex-col gap-5 pb-2">
      <header>
        <p className="font-mono text-[11px] uppercase tracking-wider text-label-2">{longDate(data.activity.date)}</p>
        <h2 className="mt-1 flex flex-wrap items-center gap-2 text-2xl leading-tight">
          {data.activity.name ?? sport}
          <span className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${isRamp ? "border-ember text-ember" : "border-separator text-label-2"}`}>
            {KIND_LABEL[ctx.kind]}
          </span>
        </h2>
        {ctx.planned && ctx.plannedTss != null && bundle.stats.tss != null && (
          <p className="mt-1 text-sm text-label-2">
            Planificado: {Math.round(ctx.plannedTss)} TSS · Hecho: {Math.round(bundle.stats.tss)} TSS ({Math.round((bundle.stats.tss / ctx.plannedTss) * 100)} %)
          </p>
        )}
      </header>

      {tiles.length > 0 && (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tiles.map((t) => (
            <div key={t.label} className="rounded-[12px] bg-surface-2 px-3 py-2.5" title={t.hint}>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-label-2">{t.label}</dt>
              <dd className="mt-0.5 font-mono text-lg text-label">{t.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {showChartArea && (
        <section aria-label="Gráfica del entreno">
          <h3 className="mb-2 font-mono text-[11px] uppercase tracking-wider text-label-2">
            Potencia y pulso
            {series?.power && series?.hr && (
              <span className="ml-3 normal-case tracking-normal">
                <span className="text-accent">● vatios</span> <span className="ml-2 text-volt">● pulso</span>
                {ctx.z2Band && <span className="ml-2 text-label-2">▮ banda prescrita {ctx.z2Band.low}-{ctx.z2Band.high} W</span>}
              </span>
            )}
          </h3>
          {series ? (
            <TimeSeriesChart series={series} band={ctx.z2Band} />
          ) : seriesState === "loading" ? (
            <p className="rounded-[12px] bg-surface-2 px-3 py-6 text-center text-sm text-label-2" role="status">Descargando la gráfica desde Garmin…</p>
          ) : seriesState === "error" ? (
            <p className="rounded-[12px] bg-surface-2 px-3 py-4 text-sm text-label-2">
              {seriesError ?? "No se pudo descargar la gráfica."}{" "}
              <button type="button" className="cursor-pointer font-medium text-accent" onClick={onRetrySeries}>
                Reintentar
              </button>
            </p>
          ) : (
            <p className="rounded-[12px] bg-surface-2 px-3 py-4 text-sm text-label-2">Esta actividad no tiene gráfica de potencia ni de pulso.</p>
          )}
        </section>
      )}

      {isRamp && bundle.rampSteps.length > 0 && (
        <section aria-label="Escalones del test de rampa">
          <h3 className="mb-2 font-mono text-[11px] uppercase tracking-wider text-label-2">Escalones de la rampa (vatios medios por minuto)</h3>
          <RampStepsChart steps={bundle.rampSteps} />
          {ctx.rampBestMinute != null && ctx.rampFtp != null && (
            <p className="mt-1 text-xs text-label-2">Tu mejor minuto fue de {ctx.rampBestMinute} W; el 75 % de esa marca es tu FTP de {ctx.rampFtp} W.</p>
          )}
        </section>
      )}

      {(bundle.powerZones || bundle.hrZones) && (
        <section aria-label="Tiempo por zonas" className="grid gap-5 sm:grid-cols-2">
          {bundle.powerZones && (
            <ZoneBars
              zones={bundle.powerZones}
              title="Zonas de potencia"
              note={bundle.powerZonesSource === "series" && ctx.ftp != null ? `Según tu FTP de ${ctx.ftp} W.` : "Según las zonas de Garmin."}
            />
          )}
          {bundle.hrZones && <ZoneBars zones={bundle.hrZones} title="Zonas de pulso" />}
        </section>
      )}

      {bundle.band && ctx.z2Band && (
        <section aria-label="Cumplimiento de la banda">
          <h3 className="mb-2 font-mono text-[11px] uppercase tracking-wider text-label-2">Banda de zona 2 prescrita ({ctx.z2Band.low}-{ctx.z2Band.high} W)</h3>
          <div className="flex h-3 overflow-hidden rounded-full bg-fill" aria-hidden="true">
            <span className="bg-label/30" style={{ width: `${bundle.band.below}%` }} />
            <span className="bg-volt" style={{ width: `${bundle.band.inside}%` }} />
            <span className="bg-accent" style={{ width: `${bundle.band.above}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-label-2">
            Por debajo {Math.round(bundle.band.below)} % · <span className="text-label">dentro {Math.round(bundle.band.inside)} %</span> · por encima {Math.round(bundle.band.above)} %
          </p>
        </section>
      )}

      {bundle.curve.length > 1 && (
        <section aria-label="Curva de potencia">
          <h3 className="mb-2 font-mono text-[11px] uppercase tracking-wider text-label-2">Mejor potencia media por duración</h3>
          <PowerCurveChart curve={bundle.curve} />
        </section>
      )}

      <section aria-label="Qué aporta esta sesión" className="flex flex-col gap-2">
        <h3 className="font-mono text-[11px] uppercase tracking-wider text-label-2">Qué aporta a tu plan</h3>
        {bundle.points.map((p) => (
          <div key={p.title} className="rounded-[12px] bg-surface-2 px-3 py-2.5">
            <p className="text-sm font-semibold text-label">{p.title}</p>
            <p className="mt-0.5 text-sm text-label-2">{p.body}</p>
          </div>
        ))}
      </section>

      <section aria-label="Análisis del entreno" className="rounded-[12px] border border-separator px-3 py-3">
        <p className="mb-1.5 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-label-2">
          <Sparkles size={12} aria-hidden="true" /> Análisis de tu entrenador
        </p>
        {analysis ? (
          <>
            <div className="space-y-2 text-sm text-label">
              {analysis.text.split(/\n{2,}/).map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
              {analysis.source === "fallback" ? <span className="text-xs text-label-2">Resumen básico: la IA no está disponible ahora.</span> : <span />}
              <button type="button" onClick={onRegenerate} disabled={regenerating} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-xs font-medium text-accent disabled:opacity-50" aria-label="Volver a generar el análisis">
                <RefreshCw size={13} aria-hidden="true" className={regenerating ? "animate-spin" : ""} /> {regenerating ? "Regenerando…" : "Regenerar"}
              </button>
            </div>
          </>
        ) : analysisState === "error" ? (
          <p className="text-sm text-label-2">
            No se pudo generar el análisis ahora mismo.{" "}
            <button type="button" className="cursor-pointer font-medium text-accent" onClick={onRetryAnalysis}>
              Reintentar
            </button>
          </p>
        ) : (
          <p className="text-sm text-label-2" role="status">{analysisLoading ? "Analizando tu entreno…" : ""}</p>
        )}
      </section>

      {onManage && (
        <div className="flex justify-end">
          <Button type="button" variant="secondary" onClick={onManage}>Gestionar la sesión</Button>
        </div>
      )}
    </div>
  );
}

function DetailBody({ activityId, onManage }: { activityId: number; onManage?: () => void }) {
  const [data, setData] = useState<ActivityDetailData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [series, setSeries] = useState<ActivitySeries | null>(null);
  const [seriesState, setSeriesState] = useState<"idle" | "loading" | "error">("idle");
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const [seriesAttempt, setSeriesAttempt] = useState(0);
  const [analysis, setAnalysis] = useState<StoredAnalysis | null>(null);
  const [analysisState, setAnalysisState] = useState<"idle" | "loading" | "error">("idle");
  const [analysisAttempt, setAnalysisAttempt] = useState(0);
  const [regenerating, setRegenerating] = useState(false);
  const analysisRequested = useRef<number | null>(null);

  // 1. Datos del panel (rápido: sin Garmin ni IA).
  useEffect(() => {
    let cancelled = false;
    loadActivityDetailAction(activityId)
      .then((d) => {
        if (cancelled) return;
        if (!d) {
          setLoadError("No se encontró el entreno.");
          return;
        }
        setData(d);
        setSeries(d.series);
        setAnalysis(d.analysis);
        setSeriesState(d.needsSeries ? "loading" : "idle");
      })
      .catch(() => !cancelled && setLoadError("No se pudo cargar el entreno."));
    return () => {
      cancelled = true;
    };
  }, [activityId]);

  // 2. Serie de una salida antigua: se pide a Garmin y se guarda para las próximas veces.
  const needsSeries = data?.needsSeries === true;
  useEffect(() => {
    if (!needsSeries) return;
    let cancelled = false;
    fetchActivitySeriesAction(activityId)
      .then((r) => {
        if (cancelled) return;
        if (r.ok && r.series) {
          setSeries(r.series);
          setSeriesState("idle");
        } else {
          setSeriesError(r.error);
          setSeriesState("error");
        }
      })
      .catch(() => {
        if (cancelled) return;
        setSeriesError("No se pudo descargar la gráfica.");
        setSeriesState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [activityId, needsSeries, seriesAttempt]);

  // 3. Análisis de IA: espera a la serie (si la hay en camino) para que el texto cuente con ella.
  const dataReady = data != null;
  const hasAnalysis = analysis != null;
  const seriesPending = seriesState === "loading";
  useEffect(() => {
    if (!dataReady || hasAnalysis || seriesPending) return;
    if (analysisRequested.current === analysisAttempt) return;
    analysisRequested.current = analysisAttempt;
    let cancelled = false;
    // Estado "loading" sin setState síncrono en el efecto: se refleja con `analysisRequested` al renderizar.
    generateActivityAnalysisAction(activityId)
      .then((r) => {
        if (cancelled) return;
        if (r.ok && r.analysis) {
          setAnalysis(r.analysis);
          setAnalysisState("idle");
        } else {
          setAnalysisState("error");
        }
      })
      .catch(() => !cancelled && setAnalysisState("error"));
    return () => {
      cancelled = true;
    };
  }, [activityId, dataReady, hasAnalysis, seriesPending, analysisAttempt]);

  if (loadError) return <p className="py-8 text-center text-sm text-label-2">{loadError}</p>;
  if (!data) return <p className="py-10 text-center text-sm text-label-2" role="status">Cargando el entreno…</p>;

  const regenerate = () => {
    // El texto anterior se queda a la vista hasta que llegue el nuevo; el efecto de arriba no interviene (ya hay análisis).
    setRegenerating(true);
    generateActivityAnalysisAction(activityId, true)
      .then((r) => {
        if (r.ok && r.analysis) setAnalysis(r.analysis);
      })
      .catch(() => {})
      .finally(() => setRegenerating(false));
  };

  return (
    <ActivityDetailView
      data={data}
      series={series}
      seriesState={seriesState}
      seriesError={seriesError}
      onRetrySeries={() => {
        setSeriesError(null);
        setSeriesState("loading");
        setSeriesAttempt((n) => n + 1);
      }}
      analysis={analysis}
      analysisState={analysisState}
      regenerating={regenerating}
      onRegenerate={regenerate}
      onRetryAnalysis={() => {
        setAnalysisState("idle");
        setAnalysisAttempt((n) => n + 1);
      }}
      onManage={onManage}
    />
  );
}

/** Globo con gráficas y análisis de un entreno ya hecho. `activityId = null` lo cierra. */
export function ActivityDetailSheet({ activityId, onClose, onManage }: { activityId: number | null; onClose: () => void; onManage?: () => void }) {
  return (
    <Sheet open={activityId != null} onClose={onClose} label="Detalle del entreno">
      {activityId != null && <DetailBody key={activityId} activityId={activityId} onManage={onManage} />}
    </Sheet>
  );
}
