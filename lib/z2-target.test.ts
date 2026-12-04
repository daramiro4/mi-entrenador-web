import { describe, expect, it } from "vitest";
import { expectedZ2Tss, z2SentMinutes } from "./z2-target";

const z2 = (planned_tss: number | null, notes: Record<string, unknown> | null = null) =>
  ({ session_type: "z2" as const, planned_tss, notes: notes as never });
const ctx = (hrDiscountPct = 0, maxRideMinutes = 60) => ({ hrDiscountPct, maxRideMinutes });

describe("z2SentMinutes", () => {
  it("la duración que sale del TSS, con el tope del rodillo", () => {
    expect(z2SentMinutes(z2(40), 60)).toBe(49);
    expect(z2SentMinutes(z2(60), 60)).toBe(60); // 73 min → tope 60
    expect(z2SentMinutes(z2(null, { duration_minutes: 45 }), 60)).toBe(45);
    expect(z2SentMinutes(z2(null), 60)).toBeNull();
  });
});

describe("expectedZ2Tss", () => {
  it("sin descuento ni tope, coincide con el TSS planificado", () => {
    expect(expectedZ2Tss(z2(40), ctx())).toBe(40);
  });

  it("el tope del rodillo recorta: 60 TSS planificados son 60 min = 49 TSS", () => {
    expect(expectedZ2Tss(z2(60), ctx())).toBe(49);
  });

  it("con −20 % por pulso, una hora de Z2 da ~31 TSS (lo que el usuario saca de verdad)", () => {
    expect(expectedZ2Tss(z2(60), ctx(20))).toBe(31);
    expect(expectedZ2Tss(z2(45), ctx(20))).toBe(29); // 55 min
  });

  it("una Z2 ya evaluada usa el descuento que llevaba ese día", () => {
    expect(expectedZ2Tss(z2(60, { hr_adjustment: { pct_before: 0 } }), ctx(20))).toBe(49);
  });

  it("la reaclimatación también rebaja los vatios", () => {
    expect(expectedZ2Tss(z2(null, { duration_minutes: 60, reacclimatization_discount_pct: -0.15 }), ctx())).toBe(35);
  });

  it("subir el tope sube el objetivo", () => {
    expect(expectedZ2Tss(z2(60), ctx(20, 75))).toBe(38); // 73 min
  });

  it("no es Z2 o no hay datos: null", () => {
    expect(expectedZ2Tss({ session_type: "quality", planned_tss: 55, notes: null }, ctx())).toBeNull();
    expect(expectedZ2Tss(z2(null), ctx())).toBeNull();
  });
});

describe("contexto y TSS a mostrar", () => {
  it("toma el tope y el descuento de la temporada", async () => {
    const { z2TargetContext, displayPlannedTss } = await import("./z2-target");
    expect(z2TargetContext({ max_ride_minutes: 75, hr_discount_pct: 20 })).toEqual({ maxRideMinutes: 75, hrDiscountPct: 20 });
    expect(z2TargetContext(null)).toEqual({ maxRideMinutes: 60, hrDiscountPct: 0 });
    const c = z2TargetContext({ hr_discount_pct: 20 });
    expect(displayPlannedTss(z2(60), c)).toBe(31);
    expect(displayPlannedTss({ session_type: "quality", planned_tss: 55, notes: null }, c)).toBe(55);
    expect(displayPlannedTss(z2(60), undefined)).toBe(60);
  });
});

describe("withExpectedZ2Tss", () => {
  it("cambia solo las Z2 y no toca el original", async () => {
    const { withExpectedZ2Tss } = await import("./z2-target");
    const original = [z2(60), { session_type: "quality" as const, planned_tss: 55, notes: null }];
    const out = withExpectedZ2Tss(original, ctx(20));
    expect(out.map((s) => s.planned_tss)).toEqual([31, 55]);
    expect(original[0].planned_tss).toBe(60);
  });
});
