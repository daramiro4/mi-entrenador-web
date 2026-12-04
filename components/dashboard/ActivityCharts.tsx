"use client";

import { useMemo } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { chartPoints, type ActivitySeries, type CurvePoint, type RampStep, type ZoneShare } from "@/lib/activity-analysis";

const TICK = { fontSize: 11 } as const;
const TOOLTIP_STYLE = {
  background: "var(--surface-solid)",
  border: "1px solid var(--separator)",
  borderRadius: 14,
  color: "var(--label)",
  fontSize: 12,
} as const;

/** Vatios (área en acento) y pulso (línea fina) a lo largo del entreno; la banda de la zona objetivo va sombreada. */
export function TimeSeriesChart({ series, band }: { series: ActivitySeries; band: { low: number; high: number } | null }) {
  const data = useMemo(() => chartPoints(series), [series]);
  const hasPower = !!series.power;
  const hasHr = !!series.hr;
  return (
    <div className="h-52 w-full -ml-2 sm:h-60" role="img" aria-label={`Gráfica de ${hasPower ? "potencia" : ""}${hasPower && hasHr ? " y " : ""}${hasHr ? "pulso" : ""} durante el entreno${band && hasPower ? `, con la zona objetivo de ${band.low} a ${band.high} W sombreada` : ""}`}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 6, right: 4, left: 4, bottom: 0 }}>
          <CartesianGrid stroke="var(--separator)" vertical={false} />
          <XAxis
            dataKey="min"
            type="number"
            domain={[0, "dataMax"]}
            tickFormatter={(m: number) => `${Math.round(m)}'`}
            stroke="var(--label-2)"
            tick={TICK}
            tickLine={false}
          />
          {hasPower && <YAxis yAxisId="p" width={36} stroke="var(--label-2)" tick={TICK} tickLine={false} axisLine={false} domain={[0, "auto"]} />}
          {hasHr && (
            <YAxis
              yAxisId="h"
              orientation="right"
              width={36}
              stroke="var(--label-2)"
              tick={TICK}
              tickLine={false}
              axisLine={false}
              domain={["dataMin - 10", "dataMax + 5"]}
            />
          )}
          {hasPower && band && <ReferenceArea yAxisId="p" y1={band.low} y2={band.high} fill="var(--accent)" fillOpacity={0.2} stroke="none" ifOverflow="hidden" />}
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            labelFormatter={(m) => `Min ${Math.round(Number(m))}`}
            formatter={(value, name) => [`${Math.round(Number(value))} ${name === "Potencia" ? "W" : "ppm"}`, name]}
          />
          {hasPower && (
            <Area yAxisId="p" dataKey="power" name="Potencia" type="monotone" stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.06} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
          )}
          {hasHr && (
            <Line yAxisId="h" dataKey="hr" name="Pulso" type="monotone" stroke="var(--m-rhr)" strokeOpacity={0.8} strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

const ZONE_COLORS = ["bg-label-2/40", "bg-accent/45", "bg-accent/60", "bg-accent/75", "bg-accent", "bg-warning-fill", "bg-danger-fill"];

/** Barras horizontales con el reparto del tiempo por zona. Las zonas vacías no estorban: se listan solo con tiempo. */
export function ZoneBars({ zones, title, note }: { zones: ZoneShare[]; title: string; note?: string }) {
  const visible = zones.filter((z) => z.seconds > 0);
  const minutes = (s: number) => (s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`);
  return (
    <div>
      <h3 className="mb-2 text-[13px] font-semibold text-label-2">{title}</h3>
      <ul className="space-y-1.5">
        {visible.map((z) => (
          <li key={z.zone} className="grid grid-cols-[84px_1fr_104px] items-center gap-2 text-xs sm:grid-cols-[112px_1fr_112px]">
            <span className="truncate text-label-2">
              Z{z.zone} <span className="hidden sm:inline">{z.name}</span>
            </span>
            <span className="h-2.5 overflow-hidden rounded-full bg-fill" aria-hidden="true">
              <span className={`block h-full rounded-full ${ZONE_COLORS[(z.zone - 1) % ZONE_COLORS.length]}`} style={{ width: `${Math.max(2, z.pct)}%` }} />
            </span>
            <span className="whitespace-nowrap text-right font-mono text-label">
              {Math.round(z.pct)} % <span className="text-label-2">· {minutes(z.seconds)}</span>
            </span>
          </li>
        ))}
      </ul>
      {note && <p className="mt-2 text-xs text-label-2">{note}</p>}
    </div>
  );
}

/** Mejor potencia media por duración en esta salida. */
export function PowerCurveChart({ curve }: { curve: CurvePoint[] }) {
  return (
    <div className="h-44 w-full -ml-2" role="img" aria-label="Mejor potencia media por duración">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={curve} margin={{ top: 14, right: 4, left: 4, bottom: 0 }}>
          <CartesianGrid stroke="var(--separator)" vertical={false} />
          <XAxis dataKey="label" stroke="var(--label-2)" tick={TICK} tickLine={false} />
          <YAxis width={36} stroke="var(--label-2)" tick={TICK} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "var(--fill)" }} formatter={(v) => [`${v} W`, "Mejor media"]} />
          <Bar dataKey="watts" fill="var(--accent)" radius={[6, 6, 0, 0]} isAnimationActive={false} label={{ position: "top", fill: "var(--label-2)", fontSize: 10 }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Escalera del test de rampa: vatios medios de cada minuto, con el mejor minuto resaltado. */
export function RampStepsChart({ steps }: { steps: RampStep[] }) {
  const best = steps.reduce((m, s) => Math.max(m, s.watts), 0);
  return (
    <div className="h-48 w-full -ml-2" role="img" aria-label="Vatios medios de cada minuto del test de rampa">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={steps} margin={{ top: 6, right: 4, left: 4, bottom: 0 }} barCategoryGap={1}>
          <CartesianGrid stroke="var(--separator)" vertical={false} />
          <XAxis dataKey="minute" stroke="var(--label-2)" tick={TICK} tickLine={false} interval={Math.max(0, Math.floor(steps.length / 10) - 1)} />
          <YAxis width={36} stroke="var(--label-2)" tick={TICK} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "var(--fill)" }} labelFormatter={(m) => `Minuto ${m}`} formatter={(v) => [`${v} W`, "Media"]} />
          <Bar dataKey="watts" radius={[3, 3, 0, 0]} isAnimationActive={false}>
            {steps.map((s) => (
              <Cell key={s.minute} fill="var(--accent)" fillOpacity={s.watts === best ? 1 : 0.45} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
