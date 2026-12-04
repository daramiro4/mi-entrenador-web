import { describe, expect, it } from "vitest";
import { canRevertRampTest, canScheduleRampTest, pickRampTestDay, rampTestConversionPatch, rampTestRevertPatch } from "./ramp-schedule";
import type { PlannedSession } from "./types";

function s(id: string, date: string, overrides: Partial<PlannedSession> = {}): PlannedSession {
  return { id, date, session_type: "z2", planned_tss: 45, status: "planned", actual_activity_id: null, notes: null, ...overrides } as PlannedSession;
}

const today = "2026-12-03"; // jueves
const week = [
  s("mon", "2026-11-30", { session_type: "strength", planned_tss: null, status: "done" }),
  s("fri", "2026-12-04", { session_type: "z2", planned_tss: 60 }),
  s("sat", "2026-12-05", { session_type: "quality", planned_tss: 80 }),
  s("sun", "2026-12-06", { session_type: "rest", planned_tss: null }),
];

describe("canScheduleRampTest", () => {
  it("permite Z2, calidad y descanso futuros o de hoy", () => {
    for (const id of ["fri", "sat", "sun"]) {
      expect(canScheduleRampTest(week.find((x) => x.id === id)!, week, today)).toBe(true);
    }
  });
  it("no permite fuerza, hechas, pasadas ni el propio test", () => {
    expect(canScheduleRampTest(s("x", "2026-12-04", { session_type: "strength" }), week, today)).toBe(false);
    expect(canScheduleRampTest(s("x", "2026-12-04", { status: "done" }), week, today)).toBe(false);
    expect(canScheduleRampTest(s("x", "2026-12-02"), week, today)).toBe(false);
    expect(canScheduleRampTest(s("x", "2026-12-04", { session_type: "quality", planned_tss: null, notes: { kind: "ramp_test" } }), week, today)).toBe(false);
  });
  it("no permite un segundo test pendiente la misma semana", () => {
    const withRamp = [...week, s("ramp", "2026-12-05", { session_type: "quality", planned_tss: null, notes: { kind: "ramp_test" } })];
    expect(canScheduleRampTest(week[1], withRamp, today)).toBe(false);
  });
});

describe("conversión y deshacer", () => {
  it("convierte una Z2 con duración fija en calidad sin TSS y recuerda el original", () => {
    const z2 = s("fri", "2026-12-04", { notes: { duration_minutes: 60, moved_from: "2026-12-03" } });
    const patch = rampTestConversionPatch(z2);
    expect(patch).toMatchObject({ session_type: "quality", planned_tss: null, status: "planned" });
    expect(patch.notes?.kind).toBe("ramp_test");
    expect(patch.notes?.duration_minutes).toBeUndefined();
    expect(patch.notes?.moved_from).toBe("2026-12-03");
    expect(patch.notes?.ramp_converted_from).toMatchObject({ session_type: "z2", planned_tss: 45 });
  });
  it("deshacer devuelve exactamente la sesión original", () => {
    const original = s("fri", "2026-12-04", { planned_tss: 60, status: "degraded", notes: { duration_minutes: 60 } });
    const converted = { ...original, ...rampTestConversionPatch(original) } as PlannedSession;
    expect(canRevertRampTest(converted)).toBe(true);
    expect(rampTestRevertPatch(converted)).toEqual({
      session_type: "z2",
      planned_tss: 60,
      status: "degraded",
      notes: { duration_minutes: 60 },
    });
  });
  it("un test generado por el plan (sin original) no se puede quitar", () => {
    const planTest = s("x", "2026-12-04", { session_type: "quality", planned_tss: null, notes: { kind: "ramp_test" } });
    expect(canRevertRampTest(planTest)).toBe(false);
  });
  it("un descanso convertido vuelve a descanso", () => {
    const rest = s("sun", "2026-12-06", { session_type: "rest", planned_tss: null });
    const converted = { ...rest, ...rampTestConversionPatch(rest) } as PlannedSession;
    expect(rampTestRevertPatch(converted)).toMatchObject({ session_type: "rest", planned_tss: null, notes: null });
  });
});

describe("pickRampTestDay", () => {
  const mon = "2027-01-11";
  const plan = [
    s("l", "2027-01-11", { session_type: "z2" }),
    s("m", "2027-01-12", { session_type: "strength", planned_tss: null }),
    s("x", "2027-01-13", { session_type: "quality", planned_tss: 60 }),
    s("j", "2027-01-14", { session_type: "z2" }),
    s("v", "2027-01-15", { session_type: "quality", planned_tss: 60 }),
    s("d", "2027-01-17", { session_type: "rest", planned_tss: null }),
  ];
  it("prefiere una calidad que no vaya tras la fuerza", () => {
    expect(pickRampTestDay(plan, mon)).toMatchObject({ kind: "suggest", session: { id: "v" } });
  });
  it("si la fuerza se saltó, la calidad del día siguiente vale", () => {
    const skipped = plan.map((x) => (x.id === "m" ? { ...x, status: "skipped" as const } : x));
    expect(pickRampTestDay(skipped, mon)).toMatchObject({ session: { id: "x" } });
  });
  it("sin calidad libre, la Z2 más próxima; sin nada, un descanso", () => {
    const after = "2027-01-16";
    expect(pickRampTestDay(plan, "2027-01-14")).toMatchObject({ session: { id: "v" } });
    expect(pickRampTestDay(plan.filter((x) => x.session_type !== "quality"), mon)).toMatchObject({ session: { id: "l" } });
    expect(pickRampTestDay(plan, after)).toMatchObject({ session: { id: "d" } });
  });
  it("si ya hay un test pendiente, lo devuelve", () => {
    const withRamp = plan.map((x) => (x.id === "j" ? { ...x, session_type: "quality" as const, notes: { kind: "ramp_test" as const } } : x));
    expect(pickRampTestDay(withRamp, mon)).toMatchObject({ kind: "scheduled", session: { id: "j" } });
  });
  it("sin huecos, nada", () => {
    expect(pickRampTestDay(plan.map((x) => ({ ...x, status: "done" as const })), mon)).toEqual({ kind: "none" });
  });
});
