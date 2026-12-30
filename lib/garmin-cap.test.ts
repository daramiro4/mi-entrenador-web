import { describe, expect, it, vi } from "vitest";
import { previewPlannedSessionForGarmin } from "./garmin";
import type { PlannedSession } from "./types";
import type { GarminModality } from "./garmin-modality";

function session(overrides: Partial<PlannedSession>): PlannedSession {
  return {
    id: "s1",
    user_id: "u",
    season_id: 1,
    date: "2026-12-02",
    workout_template_id: null,
    session_type: "z2",
    planned_tss: 60,
    status: "planned",
    actual_activity_id: null,
    notes: null,
    created_at: "",
    updated_at: "",
    ...overrides,
  } as PlannedSession;
}

const ftp = { measured: null, provisional: 208, garmin: null, hrDiscountPct: 0 };

async function sentBody(s: PlannedSession, modality: GarminModality = "rodillo", maxRideMinutes?: number) {
  process.env.GARMIN_SEND_SERVICE_URL = "http://garmin.test";
  process.env.GARMIN_SEND_SECRET = "x";
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true, preview: { workout_name: "Z2", estimated_duration_minutes: 60, steps: [], chips: [], warnings: [] } }),
  });
  vi.stubGlobal("fetch", fetchMock);
  const result = await previewPlannedSessionForGarmin(s, { ...ftp, maxRideMinutes }, modality);
  vi.unstubAllGlobals();
  return { body: fetchMock.mock.calls[0]?.[1] ? JSON.parse(fetchMock.mock.calls[0][1].body) : null, result };
}

describe("cuerpo del envío por modalidad", () => {
  it("una Z2 va entera con su TSS: el tope del rodillo lo aplica el servicio (max_minutes)", async () => {
    const { body, result } = await sentBody(session({ planned_tss: 60 }));
    expect(body).toMatchObject({ modality: "rodillo", planned_tss: 60, max_minutes: 60, ftp_watts: 208, preview: true });
    expect(body.duration_minutes).toBeUndefined();
    expect(result.basis).toEqual({ ftp_watts: 208, ftp_source: "provisional", hr_discount_pct: 0 });
  });

  it("la duración fija de la reaclimatación va sin recortar, con el tope propio de Ajustes", async () => {
    const { body } = await sentBody(session({ planned_tss: null, notes: { duration_minutes: 75 } }), "rodillo", 45);
    expect(body.duration_minutes).toBe(75);
    expect(body.max_minutes).toBe(45);
  });

  it("el descuento por pulso baja el FTP de la Z2", async () => {
    process.env.GARMIN_SEND_SERVICE_URL = "http://garmin.test";
    process.env.GARMIN_SEND_SECRET = "x";
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, preview: { steps: [] } }) });
    vi.stubGlobal("fetch", fetchMock);
    const result = await previewPlannedSessionForGarmin(session({}), { ...ftp, hrDiscountPct: 20 }, "calle");
    vi.unstubAllGlobals();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).ftp_watts).toBeLessThan(208);
    expect(result.basis?.hr_discount_pct).toBe(20);
  });

  it("el gimnasio no necesita FTP ni lo envía", async () => {
    const noFtp = { measured: null, provisional: null, garmin: null, hrDiscountPct: 0 };
    process.env.GARMIN_SEND_SERVICE_URL = "http://garmin.test";
    process.env.GARMIN_SEND_SECRET = "x";
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, preview: { steps: [] } }) });
    vi.stubGlobal("fetch", fetchMock);
    const result = await previewPlannedSessionForGarmin(session({}), noFtp, "gimnasio");
    vi.unstubAllGlobals();
    expect(result.ok).toBe(true);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.modality).toBe("gimnasio");
    expect(body.ftp_watts).toBeUndefined();
  });

  it("sin FTP, rodillo y calle fallan con un mensaje claro", async () => {
    const noFtp = { measured: null, provisional: null, garmin: null, hrDiscountPct: 0 };
    const result = await previewPlannedSessionForGarmin(session({}), noFtp, "calle");
    expect(result.ok).toBe(false);
    expect(result.error).toContain("FTP");
  });

  it("una modalidad inválida no llega al servicio", async () => {
    const { body, result } = await sentBody(session({}), "cinta" as GarminModality);
    expect(result.ok).toBe(false);
    expect(body).toBeNull();
  });
});

describe("test de rampa", () => {
  it("en rodillo se envía con ramp_test y sin planned_tss", async () => {
    const { body, result } = await sentBody(session({ session_type: "quality", planned_tss: null, notes: { kind: "ramp_test" } }));
    expect(result.ok).toBe(true);
    expect(body.ramp_test).toBe(true);
    expect(body.planned_tss).toBeUndefined();
    expect(body.duration_minutes).toBeUndefined();
  });

  it("en gimnasio o calle se rechaza sin llamar al servicio", async () => {
    for (const modality of ["gimnasio", "calle"] as const) {
      const { body, result } = await sentBody(session({ session_type: "quality", planned_tss: null, notes: { kind: "ramp_test" } }), modality);
      expect(result.ok).toBe(false);
      expect(result.error).toContain("rodillo");
      expect(body).toBeNull();
    }
  });

  it("una calidad normal sin TSS sigue fallando", async () => {
    const result = await previewPlannedSessionForGarmin(session({ session_type: "quality", planned_tss: null }), ftp, "rodillo");
    expect(result.ok).toBe(false);
  });
});
