import { describe, expect, it } from "vitest";
import { meterPosition, meterSegmentIndex, meterSegmentRanges } from "./fatigue-meter";

describe("fatigue meter", () => {
  it("reparte los tramos 5:3:2", () => {
    const r = meterSegmentRanges();
    expect(r.map((s) => [s.start, s.end])).toEqual([
      [0, 0.5],
      [0.5, 0.8],
      [0.8, 1],
    ]);
  });

  it("el tramo sale de la recomendación", () => {
    expect(meterSegmentIndex("normal")).toBe(0);
    expect(meterSegmentIndex("precaucion")).toBe(1);
    expect(meterSegmentIndex("descanso")).toBe(2);
  });

  it("sin recomendación no hay marcador", () => {
    expect(meterPosition(null, 1.1)).toBeNull();
  });

  it("sin ACWR, centro del tramo", () => {
    expect(meterPosition("normal", null)).toBeCloseTo(0.25);
    expect(meterPosition("precaucion", null)).toBeCloseTo(0.65);
    expect(meterPosition("descanso", null)).toBeCloseTo(0.9);
  });

  it("el ACWR mueve el marcador dentro del tramo, nunca fuera", () => {
    const low = meterPosition("normal", 0.6)!;
    const high = meterPosition("normal", 1.25)!;
    expect(low).toBeLessThan(high);
    expect(high).toBeLessThan(0.5);
    expect(meterPosition("normal", 3)!).toBeLessThan(0.5);
    expect(meterPosition("normal", 0)!).toBeGreaterThan(0);
  });

  it("precaución por HRV con ACWR normal se queda en el tramo ámbar", () => {
    const p = meterPosition("precaucion", 1.0)!;
    expect(p).toBeGreaterThan(0.5);
    expect(p).toBeLessThan(0.8);
  });

  it("descanso nunca baja del tramo rosa", () => {
    expect(meterPosition("descanso", 0.9)!).toBeGreaterThan(0.8);
    expect(meterPosition("descanso", 5)!).toBeLessThan(1);
  });
});
