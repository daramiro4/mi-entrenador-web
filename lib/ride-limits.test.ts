import { describe, expect, it } from "vitest";
import {
  capZ2Tss,
  resolveMaxRideMinutes,
  validateMaxRideMinutes,
  z2MinutesForTss,
  z2TssForMinutes,
} from "./ride-limits";

describe("validateMaxRideMinutes", () => {
  it("acepta un valor válido y lo redondea a múltiplos de 5", () => {
    expect(validateMaxRideMinutes("60")).toEqual({ ok: true, value: 60 });
    expect(validateMaxRideMinutes("47")).toEqual({ ok: true, value: 45 });
    expect(validateMaxRideMinutes(75)).toEqual({ ok: true, value: 75 });
  });
  it("rechaza lo que no es número o sale del rango", () => {
    expect(validateMaxRideMinutes("abc").ok).toBe(false);
    expect(validateMaxRideMinutes("10").ok).toBe(false);
    expect(validateMaxRideMinutes("300").ok).toBe(false);
    expect(validateMaxRideMinutes(null).ok).toBe(false);
  });
});

describe("resolveMaxRideMinutes", () => {
  it("60 por defecto", () => {
    expect(resolveMaxRideMinutes(null)).toBe(60);
    expect(resolveMaxRideMinutes({})).toBe(60);
  });
  it("usa el guardado si es válido, ignora uno fuera de rango", () => {
    expect(resolveMaxRideMinutes({ max_ride_minutes: 45 })).toBe(45);
    expect(resolveMaxRideMinutes({ max_ride_minutes: 5 })).toBe(60);
  });
});

describe("TSS ↔ minutos de Z2", () => {
  it("60 min ≈ 49 TSS y la conversión inversa es coherente", () => {
    expect(z2TssForMinutes(60)).toBe(49);
    expect(z2MinutesForTss(60)).toBe(73);
    expect(z2MinutesForTss(49)).toBe(60);
  });
  it("capZ2Tss recorta solo lo que pasa del máximo", () => {
    expect(capZ2Tss(60, 60)).toBe(49);
    expect(capZ2Tss(40, 60)).toBe(40);
  });
});
