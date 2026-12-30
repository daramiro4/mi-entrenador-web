"use client";

import { useState } from "react";
import { GarminModalitySheet } from "@/components/dashboard/SendToGarminButton";
import { isGarminModality, modalityOptions, type GarminModality, type GarminPlanPreview } from "@/lib/garmin-modality";

// Respuestas reales del servicio: summarize_plan_workout(build_plan_workout(m, "z2", ..., ftp_watts=172, duration_minutes=75)).
const PREVIEWS: Record<GarminModality, GarminPlanPreview> = {
  "rodillo": {
    "modality": "rodillo",
    "workout_name": "Z2 2026-12-30",
    "estimated_duration_minutes": 60,
    "approximate": false,
    "steps": [
      {
        "name": "Z2 continuo",
        "detail": "65–75 % FTP",
        "zone": 2,
        "reps": 1,
        "end": "time",
        "duration_minutes": 22.0,
        "target_low_watts": 112,
        "target_high_watts": 129
      },
      {
        "name": "Picante",
        "detail": "4 × 30″ a 120–130 % FTP",
        "zone": 6,
        "reps": 4,
        "end": "time",
        "duration_minutes": 2.0,
        "target_low_watts": 206,
        "target_high_watts": 224
      },
      {
        "name": "Z2 entre picantes",
        "detail": "4 × 3′30″ · 65–75 % FTP",
        "zone": 2,
        "reps": 4,
        "end": "time",
        "duration_minutes": 14.0,
        "target_low_watts": 112,
        "target_high_watts": 129
      },
      {
        "name": "Z2 continuo",
        "detail": "65–75 % FTP",
        "zone": 2,
        "reps": 1,
        "end": "time",
        "duration_minutes": 22.0,
        "target_low_watts": 112,
        "target_high_watts": 129
      }
    ],
    "chips": [
      "Potencia",
      "Sin LAP",
      "60 min máx."
    ],
    "warnings": [
      "Se recorta a 60 min: la sesión dura 75 min y el rodillo admite 60 como máximo."
    ],
    "note": {
      "head": "Por potencia.",
      "body": "Todo por tiempo, sin pulsar LAP. El picante va en mitad de la sesión."
    }
  },
  "gimnasio": {
    "modality": "gimnasio",
    "workout_name": "Gimnasio Z2 2026-12-30",
    "estimated_duration_minutes": 75,
    "approximate": false,
    "steps": [
      {
        "name": "Calentamiento",
        "detail": "Z1 · por pulso",
        "zone": 1,
        "reps": 1,
        "end": "time",
        "duration_minutes": 10.0,
        "target_hr_zone": 1
      },
      {
        "name": "Series",
        "detail": "6 × 8′ · Z2 por pulso",
        "zone": 2,
        "reps": 6,
        "end": "time",
        "duration_minutes": 48.0,
        "target_hr_zone": 2
      },
      {
        "name": "Recuperación",
        "detail": "6 × 2′ · Z1 por pulso",
        "zone": 1,
        "reps": 6,
        "end": "time",
        "duration_minutes": 12.0,
        "target_hr_zone": 1
      },
      {
        "name": "Enfriamiento",
        "detail": "Z1 · por pulso",
        "zone": 1,
        "reps": 1,
        "end": "time",
        "duration_minutes": 5.0,
        "target_hr_zone": 1
      }
    ],
    "chips": [
      "Pulso",
      "Series ≤ 8′",
      "75 min"
    ],
    "warnings": [],
    "note": {
      "head": "Sin picante.",
      "body": "El pulso no reacciona en 30″: se sustituye por series de 8′ como máximo."
    }
  },
  "calle": {
    "modality": "calle",
    "workout_name": "Z2 calle 2026-12-30",
    "estimated_duration_minutes": 75,
    "approximate": true,
    "steps": [
      {
        "name": "Z2 continuo",
        "detail": "65–75 % FTP",
        "zone": 2,
        "reps": 1,
        "end": "time",
        "duration_minutes": 29.5,
        "target_low_watts": 112,
        "target_high_watts": 129
      },
      {
        "name": "Descansos",
        "detail": "4 × Z2 · terminan con LAP",
        "zone": 2,
        "reps": 4,
        "end": "lap",
        "duration_minutes": null,
        "target_low_watts": 112,
        "target_high_watts": 129
      },
      {
        "name": "Picante",
        "detail": "4 × 30″ a 120–130 % FTP",
        "zone": 6,
        "reps": 4,
        "end": "time",
        "duration_minutes": 2.0,
        "target_low_watts": 206,
        "target_high_watts": 224
      },
      {
        "name": "Z2 continuo",
        "detail": "65–75 % FTP",
        "zone": 2,
        "reps": 1,
        "end": "time",
        "duration_minutes": 29.5,
        "target_low_watts": 112,
        "target_high_watts": 129
      }
    ],
    "chips": [
      "Potencia",
      "LAP en descansos",
      "≈ 75 min"
    ],
    "warnings": [],
    "note": {
      "head": "Tú marcas el ritmo.",
      "body": "Al acabar cada descanso pulsa LAP en el Edge para empezar la serie."
    }
  }
};

export function ModalitySheetDemo({ initial, ramp }: { initial: string | null; ramp: boolean }) {
  const [selected, setSelected] = useState<GarminModality | null>(isGarminModality(initial) ? initial : null);
  const session = { session_type: "z2" as const, notes: ramp ? { kind: "ramp_test" as const } : null };
  return (
    <div className="mx-auto max-w-md">
      <GarminModalitySheet
        inline
        subtitle={ramp ? "Hoy · Test de rampa" : "Hoy · Z2 · 75 min"}
        options={modalityOptions(ramp ? { ...session, session_type: "quality" } : session, 60)}
        selected={selected}
        preview={selected ? PREVIEWS[selected] : null}
        basis={{ ftp_watts: 172, ftp_source: "measured", hr_discount_pct: 20 }}
        loading={false}
        sending={false}
        error={null}
        onSelect={setSelected}
        onSend={() => {}}
        onCancel={() => setSelected(null)}
      />
    </div>
  );
}
