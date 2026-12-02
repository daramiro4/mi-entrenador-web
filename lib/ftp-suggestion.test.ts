import { describe, expect, it } from "vitest";
import { bestTwentyMinute, proposeFtpUpdate, type FtpSuggestionInput } from "./ftp-suggestion";

const today = "2026-02-01";
const measured = { ftp_watts: 200, date: "2025-12-04" }; // 59 días
const ride = (date: string, best20: number | null, extra: object = {}) =>
  ({ date, activity_type: "cycling", avg_power: 150, raw_data: best20 == null ? {} : { maxAvgPower_1200: best20 }, ...extra }) as FtpSuggestionInput["activities"][number];

function input(overrides: Partial<FtpSuggestionInput> = {}): FtpSuggestionInput {
  return { today, measured, garminFtp: null, activities: [], dismissed: null, ...overrides };
}

describe("bestTwentyMinute", () => {
  it("el mayor de las últimas 6 semanas, solo ciclismo con potencia", () => {
    const best = bestTwentyMinute(
      [ride("2026-01-20", 190), ride("2026-01-25", 230), ride("2025-11-01", 400), ride("2026-01-26", 500, { activity_type: "running" }), ride("2026-01-27", 500, { avg_power: null })],
      today
    );
    expect(best).toEqual({ watts: 230, date: "2026-01-25" });
  });
  it("sin dato devuelve null", () => {
    expect(bestTwentyMinute([ride("2026-01-20", null)], today)).toBeNull();
  });
});

describe("proposeFtpUpdate", () => {
  it("sin FTP medido no propone nada", () => {
    expect(proposeFtpUpdate(input({ measured: null, activities: [ride("2026-01-25", 300)] }))).toBeNull();
  });
  it("propone el 95 % del mejor 20 min si supera el FTP en ≥3 %", () => {
    const p = proposeFtpUpdate(input({ activities: [ride("2026-01-25", 230)] }));
    expect(p).toMatchObject({ kind: "suggest", ftp: 219, source: "best_effort" });
  });
  it("no propone si no llega al 3 %", () => {
    expect(proposeFtpUpdate(input({ activities: [ride("2026-01-25", 210)] }))).toBeNull();
  });
  it("propone el FTP de Garmin si supera al medido", () => {
    expect(proposeFtpUpdate(input({ garminFtp: 215 }))).toMatchObject({ kind: "suggest", ftp: 215, source: "garmin" });
  });
  it("con dos candidatos elige el más alto", () => {
    const p = proposeFtpUpdate(input({ garminFtp: 215, activities: [ride("2026-01-25", 240)] }));
    expect(p).toMatchObject({ ftp: 228, source: "best_effort" });
  });
  it("no molesta justo después de medir", () => {
    const fresh = { ftp_watts: 200, date: "2026-01-25" };
    expect(proposeFtpUpdate(input({ measured: fresh, garminFtp: 230 }))).toBeNull();
  });
  it("respeta un descarte reciente, salvo que el candidato suba claramente", () => {
    const dismissed = { ftp_watts: 215, date: "2026-01-25" };
    expect(proposeFtpUpdate(input({ garminFtp: 215, dismissed }))).toBeNull();
    expect(proposeFtpUpdate(input({ garminFtp: 230, dismissed }))).toMatchObject({ ftp: 230 });
    const old = { ftp_watts: 215, date: "2025-12-20" };
    expect(proposeFtpUpdate(input({ garminFtp: 215, dismissed: old }))).toMatchObject({ ftp: 215 });
  });
  it("tras 10 semanas sin medir y sin propuesta recomienda repetir el test", () => {
    const stale = { ftp_watts: 200, date: "2025-11-01" }; // 92 días
    expect(proposeFtpUpdate(input({ measured: stale }))).toEqual({ kind: "retest", daysSinceMeasured: 92 });
  });
  it("entre 3 y 10 semanas sin propuesta no dice nada", () => {
    expect(proposeFtpUpdate(input())).toBeNull();
  });
});
