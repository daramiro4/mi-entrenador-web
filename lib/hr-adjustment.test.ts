import { describe, expect, it } from "vitest";
import { assessZ2, describeHrAdjustment, hrAdjustedFtp, isPoorRecovery, z2PowerRange, z3PlusShare } from "./hr-adjustment";

const base = { pctBefore: 0, avgPower: 140, ftpUsed: 212, zones: { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 }, sleepMinutes: 450, restingHr: 47, restingHrBaseline: 47 };
const zones = (high: number) => ({ z1: 0, z2: 100 - high, z3: high, z4: 0, z5: 0 });

describe("Z2 sin potencia (spinning por pulso)", () => {
  it("no cambia el descuento: sin vatios no hay nada que comparar", () => {
    expect(assessZ2({ ...base, pctBefore: 20, avgPower: null, zones: zones(80) })).toMatchObject({ pct_after: 20, outcome: "skipped" });
    expect(assessZ2({ ...base, pctBefore: 20, avgPower: null, zones: zones(5) })).toMatchObject({ pct_after: 20, outcome: "skipped" });
  });
});

describe("z3PlusShare / z2PowerRange", () => {
  it("fracción de tiempo en Z3+", () => {
    expect(z3PlusShare({ z1: 100, z2: 100, z3: 100, z4: 100, z5: 0 })).toBe(0.5);
    expect(z3PlusShare(null)).toBeNull();
  });
  it("rango de Z2 con FTP 208 = 135-156 W", () => expect(z2PowerRange(208)).toEqual({ low: 135, high: 156 }));
});

describe("assessZ2", () => {
  it("más del 60 % en Z3+ → -15 %", () => {
    expect(assessZ2({ ...base, zones: zones(88) })).toMatchObject({ pct_after: 15, outcome: "increase" });
  });
  it("40-60 % → -8 %", () => {
    expect(assessZ2({ ...base, zones: zones(50) })).toMatchObject({ pct_after: 8, outcome: "increase" });
  });
  it("se acumula con tope de -20 %", () => {
    expect(assessZ2({ ...base, pctBefore: 15, ftpUsed: 180, avgPower: 125, zones: zones(80) }).pct_after).toBe(20);
  });
  it("con mal sueño no pasa de -8 % y sugiere descanso", () => {
    const r = assessZ2({ ...base, zones: zones(90), sleepMinutes: 300 });
    expect(r).toMatchObject({ pct_after: 8, suggest_rest: true, poor_recovery: true });
  });
  it("potencia por encima del rango: el pulso alto es esperable, no cambia", () => {
    expect(assessZ2({ ...base, avgPower: 190, zones: zones(90) })).toMatchObject({ pct_after: 0, outcome: "hold" });
  });
  it("potencia muy por debajo del rango: no se evalúa", () => {
    expect(assessZ2({ ...base, avgPower: 90, zones: zones(90) }).outcome).toBe("hold");
  });
  it("sesión buena (<25 % en Z3+) retira 5 puntos hasta 0 (con una Z2 buena previa)", () => {
    expect(assessZ2({ ...base, pctBefore: 15, goodStreak: 1, zones: zones(10) })).toMatchObject({ pct_after: 10, outcome: "decrease" });
    expect(assessZ2({ ...base, pctBefore: 3, goodStreak: 1, zones: zones(10) }).pct_after).toBe(0);
  });
  it("una sola Z2 buena no baja el descuento: suma a la racha", () => {
    expect(assessZ2({ ...base, pctBefore: 15, zones: zones(10) })).toMatchObject({ pct_after: 15, outcome: "hold", good_streak_after: 1 });
  });
  it("ir por debajo de los vatios prescritos no cuenta como sesión buena", () => {
    // Rango con FTP 212: 138-159 W (tolerancia 124). 130 W está en la banda de evaluación pero por debajo del rango.
    const r = assessZ2({ ...base, pctBefore: 15, goodStreak: 1, avgPower: 130, zones: zones(5) });
    expect(r).toMatchObject({ pct_after: 15, outcome: "hold", good_streak_after: 1 });
  });
  it("no baja durante el bloqueo posterior a una subida, aunque haya racha", () => {
    const r = assessZ2({ ...base, pctBefore: 15, goodStreak: 3, date: "2026-12-05", noDecreaseUntil: "2026-12-10", zones: zones(5) });
    expect(r).toMatchObject({ pct_after: 15, outcome: "hold" });
    const later = assessZ2({ ...base, pctBefore: 15, goodStreak: 1, date: "2026-12-11", noDecreaseUntil: "2026-12-10", zones: zones(5) });
    expect(later).toMatchObject({ pct_after: 10, outcome: "decrease" });
  });
  it("una subida corta la racha y bloquea las bajadas 14 días", () => {
    const r = assessZ2({ ...base, goodStreak: 1, date: "2026-12-01", zones: zones(88) });
    expect(r).toMatchObject({ outcome: "increase", good_streak_after: 0, no_decrease_until_after: "2026-12-15" });
  });
  it("una sesión neutra (25-40 %) no corta ni suma la racha", () => {
    expect(assessZ2({ ...base, pctBefore: 8, goodStreak: 1, zones: zones(30) })).toMatchObject({ outcome: "hold", good_streak_after: 1 });
  });
  it("entre 25 y 40 % mantiene", () => {
    expect(assessZ2({ ...base, pctBefore: 8, zones: zones(30) })).toMatchObject({ pct_after: 8, outcome: "hold" });
  });
  it("sin zonas, potencia o FTP: skipped", () => {
    expect(assessZ2({ ...base, zones: null }).outcome).toBe("skipped");
    expect(assessZ2({ ...base, ftpUsed: null }).outcome).toBe("skipped");
  });
});

describe("hrAdjustedFtp", () => {
  it("aplica el descuento sobre el FTP efectivo", () => {
    expect(hrAdjustedFtp(208, 15)).toBe(177);
    expect(hrAdjustedFtp(213, 15)).toBe(181);
    expect(hrAdjustedFtp(213, 0)).toBe(213);
  });
  it("con el FTP efectivo 213 y -15 %, la Z2 queda en 118-136 W", () => {
    expect(z2PowerRange(hrAdjustedFtp(213, 15))).toEqual({ low: 118, high: 136 });
  });
});

describe("isPoorRecovery", () => {
  it("poco sueño o FC reposo +5", () => {
    expect(isPoorRecovery({ sleepMinutes: 300, restingHr: null, restingHrBaseline: null })).toBe(true);
    expect(isPoorRecovery({ sleepMinutes: 450, restingHr: 52, restingHrBaseline: 47 })).toBe(true);
    expect(isPoorRecovery({ sleepMinutes: 450, restingHr: 48, restingHrBaseline: 47 })).toBe(false);
  });
});

describe("describeHrAdjustment", () => {
  it("explica la subida, la bajada y calla si no hay cambio", () => {
    expect(describeHrAdjustment(assessZ2({ ...base, zones: zones(88) }))).toMatch(/-15 % de vatios/);
    expect(describeHrAdjustment(assessZ2({ ...base, pctBefore: 15, goodStreak: 1, zones: zones(10) }))).toMatch(/baja a -10 %/);
    expect(describeHrAdjustment(assessZ2({ ...base, zones: zones(30) }))).toBeNull();
    expect(describeHrAdjustment(null)).toBeNull();
  });
});

describe("histéresis: el historial real del usuario ya no rebota", () => {
  // Z2 hechas entre el 9 nov y el 1 dic 2026 con FTP provisional 208 W (potencia media, tiempo en Z3+, mal descanso).
  const history = [
    { date: "2026-11-09", power: 145, share: 0.89, poor: true },
    { date: "2026-11-11", power: 129, share: 0.97, poor: false },
    { date: "2026-11-20", power: 114, share: 0.17, poor: true },
    { date: "2026-11-21", power: 112, share: 0.04, poor: false },
    { date: "2026-11-23", power: 129, share: 0.94, poor: false },
    { date: "2026-12-01", power: 119, share: 0.36, poor: true },
  ];

  function run() {
    let pct = 0;
    let goodStreak = 0;
    let noDecreaseUntil: string | null = null;
    const trajectory: number[] = [];
    for (const h of history) {
      const r = assessZ2({
        pctBefore: pct,
        avgPower: h.power,
        ftpUsed: hrAdjustedFtp(208, pct),
        zones: { z1: 0, z2: 100 - h.share * 100, z3: h.share * 100, z4: 0, z5: 0 },
        sleepMinutes: h.poor ? 300 : 450,
        restingHr: 47,
        restingHrBaseline: 47,
        date: h.date,
        goodStreak,
        noDecreaseUntil,
      });
      pct = r.pct_after;
      goodStreak = r.good_streak_after ?? 0;
      noDecreaseUntil = r.no_decrease_until_after ?? null;
      trajectory.push(pct);
    }
    return trajectory;
  }

  it("no baja y vuelve a subir: a lo sumo un cambio de dirección y acaba cerca de lo que le funciona (~15-20 %)", () => {
    const t = run();
    const directions = t.slice(1).map((v, i) => Math.sign(v - t[i])).filter((d) => d !== 0);
    const changes = directions.filter((d, i) => i > 0 && d !== directions[i - 1]).length;
    expect(changes).toBeLessThanOrEqual(1);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(15);
    expect(t[t.length - 1]).toBeLessThanOrEqual(20);
  });
});
