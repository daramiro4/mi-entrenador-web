import { describe, expect, it } from "vitest";
import { formatStepMinutes } from "./garmin-preview-detail";

describe("formatStepMinutes", () => {
  it("segundos para pasos de menos de un minuto, minutos con coma decimal para el resto", () => {
    expect(formatStepMinutes(0.5)).toBe("30 s");
    expect(formatStepMinutes(2)).toBe("2 min");
    expect(formatStepMinutes(3.5)).toBe("3,5 min");
    expect(formatStepMinutes(22)).toBe("22 min");
  });
});

