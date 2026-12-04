"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Check, ChevronDown, RefreshCw, Sparkles } from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { undoPlannedSessionStatusAction } from "@/app/dashboard/planned-session-actions";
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
  /** Deshacer el "hecho" de la sesión enlazada (misma acción que el panel del día). */
  onUndo?: () => void;
  undoing?: boolean;
  undoError?: string | null;
}

const STATUS_TEXT: Record<string, string> = { done: "Hecho", skipped: "Saltado", degraded: "Adaptado", planned: "Previsto", postponed: "Movido" };

function BigFigures({ items }: { items: { label: string; value: string }[] }) {
  if (items.length === 0) return null;
  return (
    <dl className="flex overflow-hidden rounded-[20px] bg-surface-2" aria-label="Resumen del entreno">
      {items.map((it, i) => (
        <div key={it.label} className={`flex-1 px-3 py-3.5 text-center ${i > 0 ? "border-l border-separator" : ""}`}>
          <dd className="text-[26px] font-bold leading-[1.1] tracking-[-0.025em]">{it.value}</dd>
          <dt className="mt-0.5 text-xs text-label-2">{it.label}</dt>
        </div>
      ))}
    </dl>
  );
}

/** Pulso por zonas: siempre Z1–Z5 con sus minutos (también las vacías, para comparar entre salidas). */
function HrZoneBars({ zones, avgHr, maxHr }: { zones: NonNullable<ReturnType<typeof analyze>["hrZones"]>; avgHr: number | null; maxHr: number | null }) {
  const max = Math.max(...zones.map((z) => z.seconds), 1);
  const summary = zones.map((z) => `Z${z.zone} ${Math.round(z.seconds / 60)} min`).join(", ");
  return (
    <section aria-labelledby="det-pulso" className="rounded-[20px] bg-surface-2 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 id="det-pulso" className="whitespace-nowrap text-[17px]">Pulso por zonas</h3>
        {(avgHr != null || maxHr != null) && (
          <p className="text-[13px] text-label-2">
            {avgHr != null && <>media {Math.round(avgHr)}</>}
            {avgHr != null && maxHr != null && " · "}
            {maxHr != null && <>máx {Math.round(maxHr)}</>} ppm
          </p>
        )}
      </div>
      <ul className="mt-3 flex flex-col gap-2" aria-label={`Minutos por zona de pulso: ${summary}`}>
        {zones.map((z) => (
          <li key={z.zone} className="flex items-center gap-2.5 text-[13px]" aria-hidden="true">
            <span className="w-6 text-label-2">Z{z.zone}</span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-fill">
              <span
                className="block h-full rounded-full"
                style={{ width: `${(z.seconds / max) * 100}%`, background: `color-mix(in srgb, var(--accent) ${40 + z.zone * 12}%, transparent)` }}
              />
            </span>
            <span className="w-14 text-right">{Math.round(z.seconds / 60)} min</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Contenido del globo: solo pinta (sin acceso a datos), para poder verlo con datos de ejemplo en /ui/preview. */
export function ActivityDetailView({ data, series, seriesState, seriesError, onRetrySeries, analysis, analysisState, regenerating, onRegenerate, onRetryAnalysis, onManage, onUndo, undoing = false, undoError = null }: ActivityDetailViewProps) {
  const merged = useMemo(() => ({ ...data, series }), [data, series]);
  const bundle = useMemo(() => analyze(merged), [merged]);
  const ctx = data.context;
  const isRamp = ctx.kind === "ramp_test";
  const sport = getActivityTypeLabel(data.activity.activityType);
  const tiles = tilesFor(data, bundle.stats, bundle.decoupling);
  const showChartArea = data.activity.activityType !== "strength";
  const analysisLoading = analysis == null && analysisState !== "error";
  const st = bundle.stats;
  const statusText = data.session ? STATUS_TEXT[data.session.status] ?? data.session.status : "Fuera del plan";
  const done = data.session?.status === "done";

  // Las 3 cifras grandes: minutos, TSS y vatios medios (o pulso medio si no hubo potencia).
  const figures: { label: string; value: string }[] = [];
  if (st.durationMin != null) figures.push({ label: "minutos", value: String(Math.round(st.durationMin)) });
  if (st.tss != null) figures.push({ label: "TSS", value: String(Math.round(st.tss)) });
  if (st.avgPower != null) figures.push({ label: "W media", value: String(Math.round(st.avgPower)) });
  else if (st.avgHr != null) figures.push({ label: "ppm media", value: String(Math.round(st.avgHr)) });

  const hasBar = !!onManage || (!!onUndo && done);
  const hasDetails = tiles.length > 0 || bundle.powerZones || (bundle.band && ctx.z2Band) || bundle.curve.length > 1 || bundle.points.length > 0;

  return (
    <div className="flex flex-col gap-3 pb-2">
      <header className="px-1">
        <p className="text-[13px] font-semibold text-label-2 first-letter:uppercase">{longDate(data.activity.date)}</p>
        <p className={`mt-1 flex items-center gap-1.5 text-[13px] font-semibold ${done ? "text-success" : "text-label-2"}`}>
          {done && <Check size={14} strokeWidth={3} aria-hidden="true" />}
          {statusText}
          <span className="font-normal text-label-2">· {KIND_LABEL[ctx.kind]}</span>
        </p>
        <h2 className="mt-0.5 text-[28px] leading-[1.1] tracking-[-0.03em] sm:text-[34px]">{data.activity.name ?? sport}</h2>
        {ctx.planned && ctx.plannedTss != null && st.tss != null && (
          <p className="mt-1 text-sm text-label-2">
            Planificado {Math.round(ctx.plannedTss)} TSS · hecho {Math.round(st.tss)} TSS ({Math.round((st.tss / ctx.plannedTss) * 100)} %)
          </p>
        )}
      </header>

      <BigFigures items={figures} />

      {showChartArea && (
        <section aria-labelledby="det-potencia" className="rounded-[20px] bg-surface-2 px-4 pb-3 pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 id="det-potencia" className="whitespace-nowrap text-[17px]">{series?.power || !series ? "Potencia" : "Pulso"}</h3>
            <p className="text-[13px] text-label-2">
              {st.avgPower != null ? `media ${Math.round(st.avgPower)} W` : ""}
              {ctx.z2Band && series?.power ? ` · objetivo ${ctx.z2Band.low}–${ctx.z2Band.high} W` : ""}
            </p>
          </div>
          {series ? (
            <TimeSeriesChart series={series} band={ctx.z2Band} />
          ) : seriesState === "loading" ? (
            <p className="py-6 text-center text-sm text-label-2" role="status">Descargando la gráfica desde Garmin…</p>
          ) : seriesState === "error" ? (
            <p className="py-4 text-sm text-label-2">
              {seriesError ?? "No se pudo descargar la gráfica."}{" "}
              <button type="button" className="min-h-11 cursor-pointer font-medium text-accent" onClick={onRetrySeries}>
                Reintentar
              </button>
            </p>
          ) : (
            <p className="py-4 text-sm text-label-2">Esta actividad no tiene gráfica de potencia ni de pulso.</p>
          )}
          {series?.power && series?.hr && (
            <p className="mt-1 text-xs text-label-2">
              <span className="font-semibold text-accent">—</span> vatios · <span className="font-semibold" style={{ color: "var(--m-rhr)" }}>—</span> pulso
              {ctx.z2Band && " · banda sombreada: zona objetivo"}
            </p>
          )}
        </section>
      )}

      {isRamp && bundle.rampSteps.length > 0 && (
        <section aria-labelledby="det-rampa" className="rounded-[20px] bg-surface-2 p-4">
          <h3 id="det-rampa" className="mb-2 text-[17px]">Escalones de la rampa</h3>
          <RampStepsChart steps={bundle.rampSteps} />
          {ctx.rampBestMinute != null && ctx.rampFtp != null && (
            <p className="mt-1 text-xs text-label-2">Tu mejor minuto fue de {ctx.rampBestMinute} W; el 75 % de esa marca es tu FTP de {ctx.rampFtp} W.</p>
          )}
        </section>
      )}

      {bundle.hrZones && <HrZoneBars zones={bundle.hrZones} avgHr={st.avgHr} maxHr={st.maxHr} />}

      <section aria-labelledby="det-resena" className="rounded-[20px] bg-surface-2 p-4">
        <h3 id="det-resena" className="flex items-center gap-1.5 text-xs font-semibold text-label-2">
          <Sparkles size={12} aria-hidden="true" /> Reseña · IA
        </h3>
        {analysis ? (
          <>
            <div className="mt-1.5 space-y-2 text-[15px] text-label">
              {analysis.text.split(/\n{2,}/).map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
            <div className="mt-1 flex items-center justify-between gap-3">
              {analysis.source === "fallback" ? <span className="text-xs text-label-2">Resumen básico: la IA no está disponible ahora.</span> : <span />}
              <button type="button" onClick={onRegenerate} disabled={regenerating} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-[13px] font-medium text-accent disabled:opacity-50" aria-label="Volver a generar la reseña">
                <RefreshCw size={13} aria-hidden="true" className={regenerating ? "animate-spin" : ""} /> {regenerating ? "Regenerando…" : "Regenerar"}
              </button>
            </div>
          </>
        ) : analysisState === "error" ? (
          <p className="mt-1.5 text-sm text-label-2">
            No se pudo generar la reseña ahora mismo.{" "}
            <button type="button" className="min-h-11 cursor-pointer font-medium text-accent" onClick={onRetryAnalysis}>
              Reintentar
            </button>
          </p>
        ) : (
          <p className="mt-1.5 text-sm text-label-2" role="status">{analysisLoading ? "Analizando tu entreno…" : ""}</p>
        )}
      </section>

      {hasDetails && (
        <details className="group rounded-[20px] bg-surface-2 px-4">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-[15px] font-medium text-accent [&::-webkit-details-marker]:hidden">
            Más datos del entreno
            <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
          </summary>
          <div className="flex flex-col gap-5 pb-4">
            {tiles.length > 0 && (
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {tiles.map((t) => (
                  <div key={t.label} className="rounded-[14px] bg-fill px-3 py-2.5" title={t.hint}>
                    <dt className="text-[11px] text-label-2">{t.label}</dt>
                    <dd className="mt-0.5 text-lg font-semibold text-label">{t.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {bundle.powerZones && (
              <ZoneBars
                zones={bundle.powerZones}
                title="Zonas de potencia"
                note={bundle.powerZonesSource === "series" && ctx.ftp != null ? `Según tu FTP de ${ctx.ftp} W.` : "Según las zonas de Garmin."}
              />
            )}
            {bundle.band && ctx.z2Band && (
              <section aria-label="Cumplimiento de la banda">
                <h3 className="mb-2 text-[13px] font-semibold text-label-2">Banda de zona 2 prescrita ({ctx.z2Band.low}-{ctx.z2Band.high} W)</h3>
                <div className="flex h-3 overflow-hidden rounded-full bg-fill" aria-hidden="true">
                  <span className="bg-label-2/40" style={{ width: `${bundle.band.below}%` }} />
                  <span className="bg-accent" style={{ width: `${bundle.band.inside}%` }} />
                  <span className="bg-warning-fill" style={{ width: `${bundle.band.above}%` }} />
                </div>
                <p className="mt-1.5 text-xs text-label-2">
                  Por debajo {Math.round(bundle.band.below)} % · <span className="text-label">dentro {Math.round(bundle.band.inside)} %</span> · por encima {Math.round(bundle.band.above)} %
                </p>
              </section>
            )}
            {bundle.curve.length > 1 && (
              <section aria-label="Curva de potencia">
                <h3 className="mb-2 text-[13px] font-semibold text-label-2">Mejor potencia media por duración</h3>
                <PowerCurveChart curve={bundle.curve} />
              </section>
            )}
            {bundle.points.length > 0 && (
              <section aria-label="Qué aporta esta sesión" className="flex flex-col gap-2">
                <h3 className="text-[13px] font-semibold text-label-2">Qué aporta a tu plan</h3>
                {bundle.points.map((p) => (
                  <div key={p.title} className="rounded-[14px] bg-fill px-3 py-2.5">
                    <p className="text-sm font-semibold text-label">{p.title}</p>
                    <p className="mt-0.5 text-sm text-label-2">{p.body}</p>
                  </div>
                ))}
              </section>
            )}
          </div>
        </details>
      )}

      {hasBar && (
        <div className="glass-bar sticky bottom-0 z-10 -mx-4 mt-2 flex flex-wrap items-center gap-3 rounded-[24px] px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+12px)] sm:-mx-2 sm:px-3 sm:pb-3">
          {onManage && (
            <Button type="button" className="flex-1" onClick={onManage}>
              Gestionar
            </Button>
          )}
          {onUndo && done && (
            <Button type="button" variant="secondary" disabled={undoing} onClick={onUndo} className={onManage ? "" : "flex-1"}>
              {undoing ? "Deshaciendo…" : "Deshacer"}
            </Button>
          )}
          {undoError && <p className="w-full text-sm text-danger" role="alert">{undoError}</p>}
        </div>
      )}
    </div>
  );
}

function DetailBody({ activityId, onManage, onClose }: { activityId: number; onManage?: () => void; onClose: () => void }) {
  const [undoing, startUndo] = useTransition();
  const [undoError, setUndoError] = useState<string | null>(null);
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
      onUndo={
        data.session
          ? () => {
              const id = data.session!.id;
              setUndoError(null);
              startUndo(async () => {
                const r = await undoPlannedSessionStatusAction(id);
                if (r.ok) onClose();
                else setUndoError(r.error);
              });
            }
          : undefined
      }
      undoing={undoing}
      undoError={undoError}
    />
  );
}

/** Globo con gráficas y análisis de un entreno ya hecho. `activityId = null` lo cierra. */
export function ActivityDetailSheet({ activityId, onClose, onManage }: { activityId: number | null; onClose: () => void; onManage?: () => void }) {
  return (
    <Sheet open={activityId != null} onClose={onClose} label="Detalle del entreno">
      {activityId != null && <DetailBody key={activityId} activityId={activityId} onManage={onManage} onClose={onClose} />}
    </Sheet>
  );
}
