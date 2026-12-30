import type { FtpSource } from "./ftp-base";
import { isRampTest, RAMP_TEST_LABEL, SESSION_TYPE_LABEL } from "./labels";
import { z2MinutesForTss } from "./ride-limits";
import type { PlannedSession } from "./types";
import { addDays } from "./week";

/**
 * Modalidad del envío a Garmin: dónde se va a hacer la sesión del plan. Se elige en cada envío y no se guarda.
 * El servicio (mi-entrenador-garmin/api/workout_builder.py: build_plan_workout) adapta el entreno:
 * rodillo = potencia, todo por tiempo, con tope de duración; gimnasio = pulso, series de 8′ como máximo;
 * calle = potencia, los descansos terminan al pulsar LAP.
 */
export type GarminModality = "rodillo" | "gimnasio" | "calle";

export const GARMIN_MODALITIES: readonly GarminModality[] = ["rodillo", "gimnasio", "calle"];

export function isGarminModality(value: unknown): value is GarminModality {
  return typeof value === "string" && (GARMIN_MODALITIES as readonly string[]).includes(value);
}

export interface ModalityOption {
  modality: GarminModality;
  name: string;
  rule: string;
  /** Motivo por el que no se puede elegir para esta sesión (null = se puede). */
  unavailableReason: string | null;
}

const OPTION_TEXT: Record<GarminModality, { name: string; rule: (maxRideMinutes: number) => string }> = {
  rodillo: { name: "Rodillo", rule: (max) => `Potencia · sin LAP · máx. ${formatMaxMinutes(max)}` },
  gimnasio: { name: "Gimnasio o spinning", rule: () => "Pulso · series cortas" },
  calle: { name: "Calle", rule: () => "Potencia · LAP tras cada descanso" },
};

function formatMaxMinutes(minutes: number): string {
  return minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`;
}

type SessionLike = Pick<PlannedSession, "session_type" | "notes">;

/** Las tres opciones en orden. El test de rampa (modo ERG) solo se puede hacer en rodillo. */
export function modalityOptions(session: SessionLike, maxRideMinutes: number): ModalityOption[] {
  const ramp = isRampTest(session);
  return GARMIN_MODALITIES.map((modality) => ({
    modality,
    name: OPTION_TEXT[modality].name,
    rule: OPTION_TEXT[modality].rule(maxRideMinutes),
    unavailableReason: ramp && modality !== "rodillo" ? "El test de rampa solo en rodillo (ERG)" : null,
  }));
}

const DAY_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function dayLabel(date: string, today: string): string {
  if (date === today) return "Hoy";
  if (date === addDays(today, 1)) return "Mañana";
  const d = new Date(`${date}T12:00:00`);
  return `${DAY_SHORT[d.getDay()]} ${d.getDate()}`;
}

/** Subtítulo de la hoja: «Hoy · Z2 · 60 min» (los minutos, solo en la Z2: la calidad sale de su TSS). */
export function sheetSubtitle(session: Pick<PlannedSession, "date" | "session_type" | "planned_tss" | "notes">, today: string): string {
  const parts = [dayLabel(session.date, today), isRampTest(session) ? RAMP_TEST_LABEL : SESSION_TYPE_LABEL[session.session_type]];
  if (session.session_type === "z2") {
    const minutes = session.notes?.duration_minutes ?? (session.planned_tss != null ? z2MinutesForTss(session.planned_tss) : null);
    if (minutes != null) parts.push(`${Math.round(minutes)} min`);
  }
  return parts.join(" · ");
}

/** Un paso de la vista previa de una sesión del plan, como lo devuelve el servicio (summarize_plan_workout). */
export interface GarminPlanStep {
  name: string;
  detail: string;
  /** 1-6 (recuperación … anaeróbico): solo para el color de la barra. */
  zone: number;
  reps: number;
  end: "time" | "lap";
  /** Minutos totales de la fila (repeticiones incluidas); null si termina con LAP. */
  duration_minutes: number | null;
  target_low_watts?: number;
  target_high_watts?: number;
  target_hr_zone?: number;
}

export interface GarminPlanPreview {
  modality: GarminModality;
  workout_name: string;
  estimated_duration_minutes: number;
  /** Duración aproximada: hay pasos que terminan al pulsar LAP. */
  approximate: boolean;
  steps: GarminPlanStep[];
  chips: string[];
  warnings: string[];
  note: { head: string; body: string };
}

/** «10′», «30″», «3′30″»: lo que se ve a la derecha de cada paso. */
export function formatStepDuration(minutes: number): string {
  const seconds = Math.round(minutes * 60);
  if (seconds < 60) return `${seconds}″`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s === 0 ? `${m}′` : `${m}′${String(s).padStart(2, "0")}″`;
}

/** Detalle del paso con los vatios cuando hay potencia: «65–75 % FTP · 140–161 W». */
export function stepDetail(step: GarminPlanStep): string {
  if (step.target_low_watts != null && step.target_high_watts != null && !step.detail.includes(" W")) {
    return `${step.detail} · ${step.target_low_watts}–${step.target_high_watts} W`;
  }
  return step.detail;
}

/** La nota bajo los pasos: el aviso del servicio si lo hay (p. ej. el recorte a 60 min); si no, la regla. */
export function sheetNote(preview: GarminPlanPreview): { head: string; body: string } {
  if (preview.warnings.length > 0) {
    const [first, ...rest] = preview.warnings;
    const cut = first.indexOf(":");
    const head = cut > 0 ? `${first.slice(0, cut)}.` : first;
    const tail = cut > 0 ? first.slice(cut + 1).trim() : "";
    const body = [tail && tail.charAt(0).toUpperCase() + tail.slice(1), ...rest].filter(Boolean).join(" ");
    return { head, body };
  }
  return preview.note;
}

export interface FtpBasis {
  ftp_watts: number | null;
  ftp_source: FtpSource | null;
  hr_discount_pct: number;
}

const FTP_SOURCE_TEXT: Record<FtpSource, string> = {
  measured: "FTP medido",
  provisional: "FTP provisional",
  garmin: "FTP de Garmin",
  goal_estimate: "estimado del objetivo",
};

/** Una línea con el FTP de las zonas: «Zonas sobre 172 W (FTP medido, −20 % por pulso).». Nada en gimnasio. */
export function ftpBasisLine(modality: GarminModality, basis: FtpBasis | null): string | null {
  if (modality === "gimnasio" || !basis?.ftp_watts) return null;
  const extras = [basis.ftp_source ? FTP_SOURCE_TEXT[basis.ftp_source] : null];
  if (basis.hr_discount_pct > 0) extras.push(`−${basis.hr_discount_pct} % por pulso`);
  const why = extras.filter(Boolean).join(", ");
  return `Zonas sobre ${Math.round(basis.ftp_watts)} W${why ? ` (${why})` : ""}.`;
}
