import { describe, expect, it } from "vitest";
import { buildSpinningPayload, canDoOnSpinning, spinningZ2Minutes } from "./spinning";
import type { PlannedSession } from "./types";

const s = (over: Partial<PlannedSession>): PlannedSession =>
  ({ id: "x", user_id: "u", season_id: 1, date: "2026-12-05", workout_template_id: null, session_type: "z2", planned_tss: 45,
     status: "planned", actual_activity_id: null, notes: null, ...over }) as PlannedSession;

describe("canDoOnSpinning", () => {
  it("Z2 y calidad pendientes o degradadas", () => {
    expect(canDoOnSpinning(s({}))).toBe(true);
    expect(canDoOnSpinning(s({ session_type: "quality", planned_tss: 55 }))).toBe(true);
    expect(canDoOnSpinning(s({ status: "degraded" }))).toBe(true);
  });
  it("nunca fuerza, descanso, el test de rampa ni sesiones resueltas", () => {
    expect(canDoOnSpinning(s({ session_type: "strength" }))).toBe(false);
    expect(canDoOnSpinning(s({ session_type: "rest" }))).toBe(false);
    expect(canDoOnSpinning(s({ session_type: "quality", planned_tss: null, notes: { kind: "ramp_test" } }))).toBe(false);
    for (const status of ["done", "skipped", "postponed"] as const) expect(canDoOnSpinning(s({ status }))).toBe(false);
    expect(canDoOnSpinning(null)).toBe(false);
  });
});

describe("spinningZ2Minutes", () => {
  it("la misma duración que en el rodillo, con el tope", () => {
    expect(spinningZ2Minutes(s({ planned_tss: 49 }), 60)).toBe(60); // 49 TSS a IF 0,7 = 60'
    expect(spinningZ2Minutes(s({ planned_tss: 40 }), 60)).toBe(49);
    expect(spinningZ2Minutes(s({ planned_tss: 80 }), 60)).toBe(60);
    expect(spinningZ2Minutes(s({ planned_tss: null, notes: { duration_minutes: 45 } }), 60)).toBe(45);
    expect(spinningZ2Minutes(s({ planned_tss: null }), 60)).toBeNull();
  });
});

describe("buildSpinningPayload", () => {
  it("Z2 con duración", () => {
    expect(buildSpinningPayload(s({ planned_tss: 40 }), 60)).toEqual({
      ok: true, payload: { date: "2026-12-05", session_type: "spinning_hr", kind: "z2", duration_minutes: 49 },
    });
  });
  it("calidad sin duración (el servicio la fija en 4×4')", () => {
    expect(buildSpinningPayload(s({ session_type: "quality", planned_tss: 55 }), 60)).toEqual({
      ok: true, payload: { date: "2026-12-05", session_type: "spinning_hr", kind: "quality" },
    });
  });
  it("rechaza el test de rampa con un motivo claro", () => {
    const r = buildSpinningPayload(s({ session_type: "quality", planned_tss: null, notes: { kind: "ramp_test" } }), 60);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("potencia");
  });
});
