import { describe, expect, it, vi } from "vitest";
import { previewPlannedSessionForGarmin } from "./garmin";
import type { PlannedSession } from "./types";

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

async function sentBody(s: PlannedSession, maxRideMinutes?: number) {
  process.env.GARMIN_SEND_SERVICE_URL = "http://garmin.test";
  process.env.GARMIN_SEND_SECRET = "x";
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true, preview: { workout_name: "Z2", estimated_duration_minutes: 60, steps: [] } }),
  });
  vi.stubGlobal("fetch", fetchMock);
  const result = await previewPlannedSessionForGarmin(s, { ...ftp, maxRideMinutes });
  vi.unstubAllGlobals();
  return { body: JSON.parse(fetchMock.mock.calls[0][1].body), result };
}

describe("tope de duración al enviar una Z2 a Garmin", () => {
  it("una Z2 de 60 TSS (~73 min) se envía como 60 min fijos, sin TSS", async () => {
    const { body, result } = await sentBody(session({ planned_tss: 60 }));
    expect(body.duration_minutes).toBe(60);
    expect(body.planned_tss).toBeUndefined();
    expect(result.context?.duration_minutes).toBe(60);
  });

  it("una Z2 que ya cabe se envía tal cual por TSS", async () => {
    const { body } = await sentBody(session({ planned_tss: 40 }));
    expect(body.planned_tss).toBe(40);
    expect(body.duration_minutes).toBeUndefined();
  });

  it("recorta también la duración fija de la reaclimatación, y respeta un tope propio", async () => {
    const { body } = await sentBody(session({ planned_tss: null, notes: { duration_minutes: 60 } }), 45);
    expect(body.duration_minutes).toBe(45);
  });

  it("la calidad no se toca", async () => {
    const { body } = await sentBody(session({ session_type: "quality", planned_tss: 80 }));
    expect(body.planned_tss).toBe(80);
  });
});

describe("test de rampa", () => {
  it("una calidad sin TSS marcada como ramp_test se envía con ramp_test y sin planned_tss", async () => {
    const { body, result } = await sentBody(
      session({ session_type: "quality", planned_tss: null, notes: { kind: "ramp_test" } })
    );
    expect(result.ok).toBe(true);
    expect(body.ramp_test).toBe(true);
    expect(body.planned_tss).toBeUndefined();
    expect(body.duration_minutes).toBeUndefined();
  });

  it("una calidad normal sin TSS sigue fallando", async () => {
    const result = await previewPlannedSessionForGarmin(session({ session_type: "quality", planned_tss: null }), ftp);
    expect(result.ok).toBe(false);
  });
});
