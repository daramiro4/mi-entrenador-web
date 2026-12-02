"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { celebrationCopy, shouldCelebrate, type FtpOutcome } from "@/lib/ramp-test";

const CONFETTI_COLORS = ["bg-accent", "bg-volt", "bg-ember", "bg-label"];
const CONFETTI_COUNT = 36;

/** Posición/retardo/giro deterministas por índice (sin Math.random: mismo render en servidor y cliente). */
function confettiPiece(index: number) {
  const left = (index * 37) % 100;
  const delay = ((index * 53) % 70) / 100;
  const duration = 1.6 + ((index * 29) % 14) / 10;
  const drift = ((index * 17) % 41) - 20;
  const rotate = 180 + ((index * 61) % 540);
  return { left, delay, duration, drift, rotate, color: CONFETTI_COLORS[index % CONFETTI_COLORS.length] };
}

function useCountUp(target: number, enabled: boolean): number {
  const [animated, setAnimated] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const start = performance.now();
    const duration = 900;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setAnimated(Math.round(target * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, enabled]);
  return enabled ? animated : target;
}

/**
 * Celebración del FTP medido. Con un primer FTP o un récord: confeti + número que sube. Con uno igual o menor:
 * mensaje sobrio, sin confeti. Con `prefers-reduced-motion` no hay animación (el CSS oculta el confeti).
 */
export function FtpCelebration({ outcome, onClose }: { outcome: FtpOutcome; onClose: () => void }) {
  const copy = celebrationCopy(outcome);
  const celebrate = shouldCelebrate(outcome);
  const reduceMotion =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const shown = useCountUp(outcome.ftp, celebrate && !reduceMotion);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ftp-celebration-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
    >
      {celebrate && (
        <div aria-hidden="true" className="ftp-confetti pointer-events-none absolute inset-0 overflow-hidden">
          {Array.from({ length: CONFETTI_COUNT }, (_, i) => {
            const p = confettiPiece(i);
            return (
              <span
                key={i}
                className={`ftp-confetti-piece ${p.color}`}
                style={{
                  left: `${p.left}%`,
                  animationDelay: `${p.delay}s`,
                  animationDuration: `${p.duration}s`,
                  ["--drift" as string]: `${p.drift}vw`,
                  ["--spin" as string]: `${p.rotate}deg`,
                }}
              />
            );
          })}
        </div>
      )}
      <div className="glass-card relative w-full max-w-md text-center">
        <p className="font-mono text-xs uppercase tracking-wider text-label-2">Test de rampa</p>
        <h2 id="ftp-celebration-title" className="mt-2 text-3xl font-bold">
          {copy.title}
        </h2>
        <p className={`metric ${celebrate ? "ftp-pop" : ""} mt-4 font-mono text-[72px] font-extrabold leading-none text-accent`}>
          {shown}
          <span className="ml-1 text-2xl text-label-2">W</span>
        </p>
        <p className="mt-4 text-sm text-label-2">{copy.body}</p>
        <Button autoFocus onClick={onClose} className="mt-6">
          {celebrate ? "¡A por más!" : "Entendido"}
        </Button>
      </div>
    </div>
  );
}
