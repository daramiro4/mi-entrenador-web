"use client";

import { useState } from "react";
import { ActivityDetailView } from "@/components/dashboard/ActivityDetailSheet";
import type { ActivityDetailData, ActivitySeries, AnalysisContext } from "@/lib/activity-analysis";

/** Ruido determinista (sin Math.random: mismo render en servidor y cliente). */
const wobble = (i: number, amp: number) => Math.round(Math.sin(i * 0.9) * amp + Math.sin(i * 0.23) * amp * 0.6);

function z2Series(): ActivitySeries {
  const n = 660; // 55 min a 5 s
  const t = Array.from({ length: n }, (_, i) => i * 5);
  return {
    t,
    power: t.map((_, i) => (i < 60 ? 85 + i : 122 + wobble(i, 8))),
    hr: t.map((_, i) => 100 + Math.min(i, 120) * 0.25 + (i / n) * 14 + wobble(i, 2)),
  };
}

function rampSeries(): ActivitySeries {
  const n = 360; // 30 min a 5 s
  const t = Array.from({ length: n }, (_, i) => i * 5);
  const watts = (sec: number) => (sec < 600 ? 95 : Math.min(290, 95 + Math.floor((sec - 600) / 60) * 15));
  return {
    t,
    power: t.map((x, i) => (x > 1500 ? 80 : watts(x) + wobble(i, 5))),
    hr: t.map((x, i) => Math.min(186, 95 + x / 22 + wobble(i, 1))),
  };
}

const base = (over: Partial<AnalysisContext>): AnalysisContext => ({
  kind: "z2", planned: true, plannedTss: 37, ftp: 215, z2Band: { low: 112, high: 130 }, hrDiscountPct: 20,
  weekDoneTss: 65, weekPlannedTss: 180, acwr: 1.26, recommendation: "precaucion", rampFtp: null, rampBestMinute: null, ...over,
});

const Z2: ActivityDetailData = {
  activity: {
    id: 49, date: "2026-12-01", activityType: "cycling", name: "Z2 2026-12-01",
    hrZoneSeconds: { z1: 420, z2: 1380, z3: 1100, z4: 420, z5: 0 },
    input: {
      duration_minutes: 55.3, avg_power: 119, normalized_power: 122, tss: 31.6, avg_hr: 143, max_hr: 181,
      raw: { intensityFactor: 0.57, aerobicTrainingEffect: 2.4, maxAvgPower_5: 280, maxAvgPower_30: 190, maxAvgPower_60: 165, maxAvgPower_300: 134, maxAvgPower_1200: 125, maxAvgPower_1800: 123 },
    },
  },
  session: { id: "s1", status: "done", kind: "z2" },
  context: base({}),
  series: null, needsSeries: false, analysis: null,
};

const RAMP: ActivityDetailData = {
  activity: {
    id: 52, date: "2026-12-02", activityType: "cycling", name: "Test de rampa 2026-12-02",
    hrZoneSeconds: { z1: 200, z2: 500, z3: 500, z4: 400, z5: 200 },
    input: {
      duration_minutes: 30, avg_power: 136, normalized_power: 172, tss: 33.7, avg_hr: 152, max_hr: 186,
      raw: { intensityFactor: 0.8, aerobicTrainingEffect: 3.3, anaerobicTrainingEffect: 1.2, maxAvgPower_5: 380, maxAvgPower_30: 320, maxAvgPower_60: 287, maxAvgPower_300: 247, maxAvgPower_1200: 162 },
    },
  },
  session: { id: "s2", status: "done", kind: "ramp_test" },
  context: base({ kind: "ramp_test", plannedTss: null, z2Band: null, hrDiscountPct: 0, rampFtp: 215, rampBestMinute: 287 }),
  series: null, needsSeries: false, analysis: null,
};

const TEXT = "Rodaste 55 minutos con una potencia media de 119 W, justo en la parte baja de tu banda: eso es lo que buscaba esta sesión.\n\nEl pulso medio fue de 143 ppm y subió hacia el final, así que vigila que no se vaya por encima de lo previsto.\n\nEsta salida suma base aeróbica y te deja listo para la siguiente sesión de calidad.";

export function DetailPreview({ initial }: { initial: "z2" | "ramp" | "nochart" }) {
  const [which, setWhich] = useState<"z2" | "ramp" | "nochart">(initial);
  const data = which === "ramp" ? RAMP : Z2;
  const series = which === "ramp" ? rampSeries() : which === "z2" ? z2Series() : null;
  return (
    <div className="max-w-[760px]">
      <div className="mb-4 flex gap-2">
        {(["z2", "ramp", "nochart"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setWhich(k)} className="min-h-11 rounded-full bg-fill px-4 text-sm text-accent aria-pressed:bg-accent-fill aria-pressed:text-on-accent" aria-pressed={which === k}>
            {k === "z2" ? "Z2" : k === "ramp" ? "Test de rampa" : "Sin gráfica"}
          </button>
        ))}
      </div>
      <div className="rounded-[28px] bg-bg p-4 sm:p-6">
        <ActivityDetailView
          key={which}
          data={data}
          series={series}
          seriesState={which === "nochart" ? "error" : "idle"}
          seriesError="Garmin no tiene la gráfica de esta actividad."
          onRetrySeries={() => {}}
          analysis={{ text: TEXT, source: "ai", generated_at: "2026-12-03T10:00:00Z", activity_id: data.activity.id }}
          analysisState="idle"
          regenerating={false}
          onRegenerate={() => {}}
          onRetryAnalysis={() => {}}
          onManage={() => {}}
          onUndo={() => {}}
        />
      </div>
    </div>
  );
}
