import { describe, expect, it } from "vitest";
import { formatHours, validateHoursPerWeek, weeklyBikeTssForHours } from "./weekly-hours";

describe("validateHoursPerWeek", () => {
  it("acepta coma y punto, y redondea a la media hora", () => {
    expect(validateHoursPerWeek("3,5")).toEqual({ ok: true, value: 3.5 });
    expect(validateHoursPerWeek("4.2")).toEqual({ ok: true, value: 4 });
    expect(validateHoursPerWeek(" 6 ")).toEqual({ ok: true, value: 6 });
  });
  it("rechaza vacío, texto y fuera de rango", () => {
    expect(validateHoursPerWeek("")).toMatchObject({ ok: false });
    expect(validateHoursPerWeek("mucho")).toMatchObject({ ok: false });
    expect(validateHoursPerWeek("0.5")).toMatchObject({ ok: false });
    expect(validateHoursPerWeek("21")).toMatchObject({ ok: false });
  });
});

describe("weeklyBikeTssForHours / formatHours", () => {
  it("usa la misma fórmula que el generador", () => {
    expect(weeklyBikeTssForHours(4)).toBe(220);
  });
  it("formatea con coma", () => {
    expect(formatHours(3.5)).toBe("3,5 h");
    expect(formatHours(4)).toBe("4 h");
  });
});
