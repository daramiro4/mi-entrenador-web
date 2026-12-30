import { describe, expect, it } from "vitest";
import {
  ftpBasisLine,
  formatStepDuration,
  isGarminModality,
  modalityOptions,
  sheetNote,
  sheetSubtitle,
  stepDetail,
  type GarminPlanPreview,
} from "./garmin-modality";

const preview = (over: Partial<GarminPlanPreview>): GarminPlanPreview => ({
  modality: "rodillo",
  workout_name: "Z2",
  estimated_duration_minutes: 60,
  approximate: false,
  steps: [],
  chips: [],
  warnings: [],
  note: { head: "Por potencia.", body: "Todo por tiempo." },
  ...over,
});

describe("modalityOptions", () => {
  it("tres opciones, sin ninguna bloqueada en una sesión normal", () => {
    const options = modalityOptions({ session_type: "z2", notes: null }, 60);
    expect(options.map((o) => o.modality)).toEqual(["rodillo", "gimnasio", "calle"]);
    expect(options.every((o) => o.unavailableReason == null)).toBe(true);
    expect(options[0].rule).toBe("Potencia · sin LAP · máx. 1 h");
  });

  it("el tope del rodillo sale de Ajustes", () => {
    expect(modalityOptions({ session_type: "z2", notes: null }, 90)[0].rule).toContain("máx. 90 min");
  });

  it("el test de rampa solo se puede elegir en rodillo", () => {
    const options = modalityOptions({ session_type: "quality", notes: { kind: "ramp_test" } }, 60);
    expect(options.find((o) => o.modality === "rodillo")?.unavailableReason).toBeNull();
    expect(options.filter((o) => o.unavailableReason != null).map((o) => o.modality)).toEqual(["gimnasio", "calle"]);
  });
});

describe("isGarminModality", () => {
  it("solo acepta las tres", () => {
    expect(isGarminModality("calle")).toBe(true);
    expect(isGarminModality("cinta")).toBe(false);
    expect(isGarminModality(undefined)).toBe(false);
  });
});

describe("sheetSubtitle", () => {
  it("día, tipo y minutos de la Z2", () => {
    expect(sheetSubtitle({ date: "2026-12-30", session_type: "z2", planned_tss: null, notes: { duration_minutes: 75 } }, "2026-12-30")).toBe(
      "Hoy · Z2 · 75 min"
    );
    expect(sheetSubtitle({ date: "2026-12-31", session_type: "quality", planned_tss: 60, notes: null }, "2026-12-30")).toBe("Mañana · Calidad");
    expect(sheetSubtitle({ date: "2027-01-02", session_type: "quality", planned_tss: null, notes: { kind: "ramp_test" } }, "2026-12-30")).toBe(
      "Sáb 2 · Test de rampa"
    );
  });
});

describe("formatStepDuration", () => {
  it("minutos y segundos con primas", () => {
    expect(formatStepDuration(10)).toBe("10′");
    expect(formatStepDuration(0.5)).toBe("30″");
    expect(formatStepDuration(3.5)).toBe("3′30″");
  });
});

describe("stepDetail", () => {
  it("añade los vatios cuando hay potencia", () => {
    const step = { name: "Z2", detail: "65–75 % FTP", zone: 2, reps: 1, end: "time" as const, duration_minutes: 20, target_low_watts: 112, target_high_watts: 129 };
    expect(stepDetail(step)).toBe("65–75 % FTP · 112–129 W");
    expect(stepDetail({ ...step, target_low_watts: undefined, target_high_watts: undefined })).toBe("65–75 % FTP");
  });
});

describe("sheetNote", () => {
  it("sin avisos muestra la regla", () => {
    expect(sheetNote(preview({}))).toEqual({ head: "Por potencia.", body: "Todo por tiempo." });
  });

  it("con aviso de recorte lo pone de titular", () => {
    const note = sheetNote(
      preview({ warnings: ["Se recorta a 60 min: la sesión dura 75 min y el rodillo admite 60 como máximo."] })
    );
    expect(note).toEqual({ head: "Se recorta a 60 min.", body: "La sesión dura 75 min y el rodillo admite 60 como máximo." });
  });
});

describe("ftpBasisLine", () => {
  it("explica el FTP de las zonas y el descuento por pulso", () => {
    expect(ftpBasisLine("rodillo", { ftp_watts: 172, ftp_source: "measured", hr_discount_pct: 20 })).toBe(
      "Zonas sobre 172 W (FTP medido, −20 % por pulso)."
    );
    expect(ftpBasisLine("calle", { ftp_watts: 215, ftp_source: "provisional", hr_discount_pct: 0 })).toBe("Zonas sobre 215 W (FTP provisional).");
  });

  it("nada en el gimnasio (va por pulso)", () => {
    expect(ftpBasisLine("gimnasio", { ftp_watts: 172, ftp_source: "measured", hr_discount_pct: 0 })).toBeNull();
  });
});
