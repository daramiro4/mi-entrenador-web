"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { createPortal } from "react-dom";
import { Bike, Check, HeartPulse, Info, Route } from "lucide-react";
import {
  previewPlannedSessionToGarminAction,
  sendPlannedSessionToGarminAction,
} from "@/app/dashboard/garmin-actions";
import { Button } from "@/components/ui/Button";
import {
  ftpBasisLine,
  formatStepDuration,
  modalityOptions,
  sheetNote,
  sheetSubtitle,
  stepDetail,
  type FtpBasis,
  type GarminModality,
  type GarminPlanPreview,
  type ModalityOption,
} from "@/lib/garmin-modality";
import { RIDE_LIMITS } from "@/lib/ride-limits";
import type { PlannedSession } from "@/lib/types";

const subscribeNoop = () => () => {};

/**
 * «Enviar a Garmin» de una sesión del plan: abre una hoja que pregunta cómo se va a entrenar (rodillo,
 * gimnasio o calle), enseña los pasos que se enviarán en esa modalidad (vista previa del servicio) y envía.
 * La modalidad se elige en cada envío, sin selección inicial. `variant="primary"` es el botón principal de la
 * vista (uno solo); `secondary` para el resto.
 */
export function SendToGarminButton({
  session,
  today,
  maxRideMinutes = RIDE_LIMITS.default,
  variant = "secondary",
  disabled = false,
}: {
  session: PlannedSession;
  today: string;
  maxRideMinutes?: number;
  variant?: "primary" | "secondary";
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [selected, setSelected] = useState<GarminModality | null>(null);
  const [preview, setPreview] = useState<GarminPlanPreview | null>(null);
  const [basis, setBasis] = useState<FtpBasis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, startSending] = useTransition();
  // Solo cuenta la última vista previa pedida: si se cambia de modalidad rápido, las anteriores se descartan.
  const requestId = useRef(0);

  // Portal a <body>: la hoja no puede quedar tapada por el contexto de apilamiento de la celda del día.
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);

  const reset = () => {
    requestId.current += 1;
    setSelected(null);
    setPreview(null);
    setBasis(null);
    setError(null);
    setLoading(false);
  };

  const close = () => {
    if (sending) return;
    reset();
    setOpen(false);
  };

  const choose = async (modality: GarminModality) => {
    const id = ++requestId.current;
    setSelected(modality);
    setPreview(null);
    setError(null);
    setLoading(true);
    const outcome = await previewPlannedSessionToGarminAction(session.id, modality);
    if (id !== requestId.current) return;
    setLoading(false);
    if (!outcome.ok || !outcome.preview) {
      setError(outcome.error ?? "No se pudo preparar la vista previa.");
      return;
    }
    setPreview(outcome.preview);
    setBasis(outcome.basis);
  };

  const send = () => {
    if (!selected || !preview) return;
    setError(null);
    startSending(async () => {
      const outcome = await sendPlannedSessionToGarminAction(session.id, selected);
      if (!outcome.ok) {
        setError(outcome.error);
        return;
      }
      setSent(true);
      reset();
      setOpen(false);
    });
  };

  if (sent) {
    return (
      <span className="inline-flex min-h-11 items-center gap-2 px-2 text-sm text-accent" role="status">
        <Check size={16} aria-hidden="true" /> Enviada al reloj
      </span>
    );
  }

  return (
    <>
      <Button
        type="button"
        variant={variant === "primary" ? "primary" : "secondary"}
        onClick={() => setOpen(true)}
        disabled={disabled}
      >
        Enviar a Garmin
      </Button>
      {open &&
        mounted &&
        createPortal(
          <GarminModalitySheet
            subtitle={sheetSubtitle(session, today)}
            options={modalityOptions(session, maxRideMinutes)}
            selected={selected}
            preview={preview}
            basis={basis}
            loading={loading}
            sending={sending}
            error={error}
            onSelect={choose}
            onSend={send}
            onCancel={close}
          />,
          document.body,
        )}
    </>
  );
}

const ZONE_BAR: Record<number, string> = {
  1: "bg-label-2",
  2: "bg-accent",
  3: "bg-success-fill",
  4: "bg-warning-fill",
  5: "bg-danger-fill",
  6: "bg-danger",
};

function ModalityIcon({ modality }: { modality: GarminModality }) {
  const props = { size: 22, strokeWidth: 1.75, "aria-hidden": true } as const;
  if (modality === "rodillo") return <Bike {...props} />;
  if (modality === "gimnasio") return <HeartPulse {...props} />;
  return <Route {...props} />;
}

/** La hoja en sí, sin estado propio: la usa el botón y la vista previa de diseño (/ui/preview/envio-garmin). */
export function GarminModalitySheet({
  subtitle,
  options,
  selected,
  preview,
  basis,
  loading,
  sending,
  error,
  onSelect,
  onSend,
  onCancel,
  inline = false,
}: {
  subtitle: string;
  options: ModalityOption[];
  selected: GarminModality | null;
  preview: GarminPlanPreview | null;
  basis: FtpBasis | null;
  loading: boolean;
  sending: boolean;
  error: string | null;
  onSelect: (modality: GarminModality) => void;
  onSend: () => void;
  onCancel: () => void;
  /** Sin capa ni posición fija (para la vista previa de diseño). */
  inline?: boolean;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!inline) cancelRef.current?.focus();
  }, [inline]);

  const note = preview ? sheetNote(preview) : null;
  const basisLine = preview ? ftpBasisLine(preview.modality, basis) : null;
  const canSend = selected != null && preview != null && !loading && !sending;

  const sheet = (
    <div
      role="dialog"
      aria-modal={inline ? undefined : true}
      aria-labelledby="garmin-sheet-title"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
      className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-y-auto rounded-t-[24px] bg-sheet px-4 pt-2 pb-[max(20px,env(safe-area-inset-bottom))] text-left text-label sm:rounded-[24px]"
    >
      <div aria-hidden="true" className="mx-auto mb-1 h-[5px] w-9 shrink-0 rounded-full bg-label-2/50 sm:hidden" />

      <div className="relative flex min-h-[52px] shrink-0 items-center justify-center">
        <button
          ref={cancelRef}
          type="button"
          onClick={onCancel}
          disabled={sending}
          className="absolute left-0 top-1/2 h-11 -translate-y-1/2 px-1 text-[17px] text-accent disabled:opacity-50"
        >
          Cancelar
        </button>
        <div className="px-24 text-center leading-tight">
          <p id="garmin-sheet-title" className="text-[17px] font-semibold">
            Enviar a Garmin
          </p>
          <p className="text-xs text-label-2">{subtitle}</p>
        </div>
      </div>

      <fieldset className="mt-3 shrink-0">
        <legend className="mx-1 mb-3 text-[22px] font-bold leading-tight tracking-[-0.02em]">¿Cómo vas a entrenar?</legend>
        <div className="overflow-hidden rounded-[12px] bg-sheet-row">
          {options.map((option, i) => {
            const isSelected = selected === option.modality;
            const off = option.unavailableReason != null;
            return (
              <label
                key={option.modality}
                className={`relative flex min-h-[68px] items-center gap-3 px-4 ${off ? "opacity-60" : "cursor-pointer active:bg-fill"} ${isSelected ? "bg-tint" : ""} has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-accent`}
              >
                {i > 0 && <span aria-hidden="true" className="absolute top-0 right-0 left-[68px] h-px bg-separator" />}
                <input
                  type="radio"
                  name="garmin-modality"
                  value={option.modality}
                  checked={isSelected}
                  disabled={off || sending}
                  onChange={() => onSelect(option.modality)}
                  className="sr-only"
                />
                <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-fill text-accent">
                  <ModalityIcon modality={option.modality} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-semibold leading-tight">{option.name}</span>
                  <span className="block text-[13px] leading-snug text-label-2">{option.unavailableReason ?? option.rule}</span>
                </span>
                {isSelected ? (
                  <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-fill text-on-accent">
                    <Check size={14} strokeWidth={3} />
                  </span>
                ) : (
                  <span aria-hidden="true" className="size-6 shrink-0 rounded-full border-[1.5px] border-label-2" />
                )}
              </label>
            );
          })}
        </div>
      </fieldset>

      <p className="mx-1 mt-6 mb-2 text-[13px] font-medium text-label-2">Pasos que se enviarán</p>
      <div className="flex min-h-[236px] shrink-0 flex-col overflow-hidden rounded-[12px] bg-sheet-row" aria-live="polite" aria-busy={loading}>
        {!selected ? (
          <p className="m-auto px-10 text-center text-[15px] leading-snug text-label-2">
            Elige una modalidad para ver los pasos que se enviarán al Garmin.
          </p>
        ) : loading ? (
          <p className="m-auto text-[15px] text-label-2">Preparando los pasos…</p>
        ) : preview ? (
          <>
            <ul>
              {preview.steps.map((step, i) => (
                <li key={i} className="relative flex min-h-12 items-center gap-3 px-4 py-1.5">
                  {i > 0 && <span aria-hidden="true" className="absolute top-0 right-0 left-8 h-px bg-separator" />}
                  <span aria-hidden="true" className={`h-7 w-1 shrink-0 rounded-full ${ZONE_BAR[step.zone] ?? "bg-accent"}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium leading-tight">{step.name}</span>
                    <span className="block text-[13px] leading-tight text-label-2">{stepDetail(step)}</span>
                  </span>
                  {step.end === "lap" ? (
                    <span className="shrink-0 rounded-full bg-accent-fill px-2.5 py-0.5 text-xs font-semibold tracking-[0.02em] text-on-accent">
                      LAP
                    </span>
                  ) : (
                    <span className="shrink-0 text-[15px] tabular-nums text-label-2">
                      {step.duration_minutes != null ? formatStepDuration(step.duration_minutes) : ""}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-auto flex min-h-11 flex-wrap items-center gap-1.5 border-t border-separator px-4 py-2">
              {preview.chips.map((chip) => (
                <span key={chip} className="rounded-full bg-fill px-2.5 py-1 text-xs font-medium text-label-2">
                  {chip}
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="m-auto px-10 text-center text-[15px] text-label-2">No se pudo preparar la vista previa.</p>
        )}
      </div>

      <div className="mt-3 min-h-14 shrink-0">
        {error ? (
          <p role="alert" className="rounded-[12px] bg-fill px-3 py-2.5 text-[13px] leading-snug text-danger">
            {error}
          </p>
        ) : note ? (
          <div className="flex items-start gap-2.5 rounded-[12px] bg-fill px-3 py-2.5 text-[13px] leading-snug">
            <Info size={18} strokeWidth={1.75} aria-hidden="true" className="mt-px shrink-0 text-accent" />
            <p>
              <b className="font-semibold">{note.head}</b> {note.body}
              {basisLine && <span className="block text-label-2">{basisLine}</span>}
            </p>
          </div>
        ) : null}
      </div>

      <div className="mt-auto shrink-0 pt-3">
        <button
          type="button"
          onClick={onSend}
          disabled={!canSend}
          className={`h-[50px] w-full rounded-full text-[17px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            canSend || sending ? "bg-accent-fill text-on-accent" : "bg-fill text-label-2"
          }`}
        >
          {sending ? "Enviando…" : selected ? "Enviar a Garmin" : "Elige una modalidad"}
        </button>
      </div>
    </div>
  );

  if (inline) return sheet;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 sm:items-center sm:p-3"
      onClick={onCancel}
      role="presentation"
    >
      {sheet}
    </div>
  );
}
