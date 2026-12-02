import { describe, expect, it, vi } from "vitest";
import {
  allowedNumbers,
  buildFallbackNarrative,
  buildWeekFacts,
  buildWeeklyNarrativePrompt,
  generateGroundedWeeklyNarrative,
  ungroundedNumbers,
} from "./narrative";
import type { ActivityRow, PlannedSession } from "./types";

function mk(id: string, date: string, session_type: PlannedSession["session_type"], status: PlannedSession["status"], planned_tss: number | null, extra: Partial<PlannedSession> = {}): PlannedSession {
  return {
    id, user_id: "u", season_id: 1, date, workout_template_id: null, session_type, planned_tss, status,
    actual_activity_id: null, notes: null, created_at: "", updated_at: "", ...extra,
  } as PlannedSession;
}

function act(id: number, date: string, type: string, extra: Partial<ActivityRow> = {}): ActivityRow {
  return { id, date, activity_type: type, tss: null, duration_minutes: 60, avg_power: null, avg_hr: null, ...extra } as ActivityRow;
}

// Semana real del 23 nov 2026: el test de rampa se dio por hecho con una salida de 30 min sin potencia, la calidad
// salió a 60 de 80 TSS y dos sesiones (fuerza y Z2) quedaron sin hacer. La narrativa guardada decía "impecable".
const week = [
  mk("mon", "2026-11-23", "z2", "done", 49, { actual_activity_id: 1 }),
  mk("tue", "2026-11-24", "quality", "done", null, { actual_activity_id: 2, notes: { kind: "ramp_test", moved_from: "2026-11-25" } }),
  mk("wed", "2026-11-25", "strength", "done", null, { actual_activity_id: 3 }),
  mk("thu", "2026-11-26", "strength", "planned", null),
  mk("fri", "2026-11-27", "z2", "planned", 60),
  mk("sat", "2026-11-28", "quality", "done", 80, { actual_activity_id: 4 }),
  mk("sun", "2026-11-29", "rest", "planned", null),
];
const activities = [
  act(1, "2026-11-23", "cycling", { tss: 49, duration_minutes: 73.6, avg_power: 129, avg_hr: 153 }),
  act(2, "2026-11-25", "cycling", { duration_minutes: 30.1 }),
  act(3, "2026-11-25", "strength", {}),
  act(4, "2026-11-28", "cycling", { tss: 60.3, duration_minutes: 48.6, avg_power: 149, avg_hr: 160 }),
];
const fatigue = [
  { date: "2026-11-26", recommendation: "normal" },
  { date: "2026-11-27", recommendation: "normal" },
  { date: "2026-11-28", recommendation: "normal" },
  { date: "2026-12-01", recommendation: "precaucion" }, // fuera de la semana
];

describe("buildWeekFacts", () => {
  const facts = buildWeekFacts(week, "2026-11-23", activities, fatigue);

  it("cuenta lo hecho de verdad y no cuenta las sesiones sin hacer", () => {
    expect(facts.sessionsDone).toBe(4);
    expect(facts.sessionsTotal).toBe(6);
    expect(facts.sessionLines.join("\n")).toContain("jueves: Fuerza · sin hacer");
    expect(facts.sessionLines.join("\n")).toContain("viernes: Z2 · sin hacer · plan 60 TSS");
  });
  it("compara el TSS real con el planificado, no el planificado de lo 'hecho'", () => {
    expect(facts.cyclingPlannedTss).toBe(189); // 49 + 60 + 80
    expect(facts.cyclingRealTss).toBe(109); // 49 + 60,3
    expect(facts.cyclingPct).toBe(58);
  });
  it("marca el test de rampa sin potencia y la salida sin potencia", () => {
    const text = facts.sessionLines.join("\n");
    expect(text).toContain("Test de rampa · hecha");
    expect(text).toContain("sin potencia (sin TSS)");
    expect(text).toContain("movida desde el miércoles");
    expect(facts.ridesWithoutPower).toBe(1);
  });
  it("solo cuenta la fatiga de esa semana", () => {
    expect(facts.fatigueDays).toEqual({ normal: 3, precaucion: 0, descanso: 0 });
  });
  it("detecta salidas fuera del plan", () => {
    const withExtra = buildWeekFacts(week, "2026-11-23", [...activities, act(9, "2026-11-30", "cycling"), act(10, "2026-11-24", "cycling", { avg_power: 100, tss: 20 })], []);
    expect(withExtra.extraRides).toBe(1); // la del 30 está fuera de la semana
  });
});

describe("buildWeeklyNarrativePrompt", () => {
  const prompt = buildWeeklyNarrativePrompt(week, "2026-11-23", activities, fatigue);
  it("incluye los datos reales y las reglas de honestidad", () => {
    expect(prompt).toContain("TSS de ciclismo real: 109 (58 % de lo planificado)");
    expect(prompt).toContain("Sesiones del plan hechas: 4 de 6");
    expect(prompt).toContain("sin hacer");
    expect(prompt).toContain("No inventes");
    expect(prompt).toContain("NO cuenta como cumplida");
    expect(prompt).toContain("al menos el 90 %");
  });
  it("no pide un tono motivador", () => {
    expect(prompt.toLowerCase()).not.toContain("motivador");
  });
});

describe("comprobación de cifras", () => {
  const facts = buildWeekFacts(week, "2026-11-23", activities, fatigue);
  const allowed = allowedNumbers(facts);
  it("acepta cifras de los datos y números pequeños", () => {
    expect(ungroundedNumbers("Hiciste 4 de 6 sesiones y 109 de 189 TSS (58 %).", allowed)).toEqual([]);
  });
  it("detecta una cifra inventada", () => {
    expect(ungroundedNumbers("Rodaste 120 km y 350 W.", allowed)).toEqual([120, 350]);
  });
});

describe("generateGroundedWeeklyNarrative", () => {
  it("devuelve el texto si las cifras cuadran", async () => {
    const generate = vi.fn().mockResolvedValue("Hiciste 4 de 6 sesiones y 109 de 189 TSS. Termina las dos sin hacer.");
    const text = await generateGroundedWeeklyNarrative(week, "2026-11-23", activities, fatigue, generate);
    expect(text).toContain("4 de 6");
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0][1]).toMatchObject({ temperature: 0.3 });
  });
  it("reintenta una vez si inventa una cifra y acepta el segundo intento", async () => {
    const generate = vi.fn().mockResolvedValueOnce("Rodaste 120 km.").mockResolvedValueOnce("Hiciste 4 de 6 sesiones.");
    const text = await generateGroundedWeeklyNarrative(week, "2026-11-23", activities, fatigue, generate);
    expect(text).toBe("Hiciste 4 de 6 sesiones.");
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1][0]).toContain("120");
  });
  it("si sigue inventando cifras usa el resumen sin IA", async () => {
    const generate = vi.fn().mockResolvedValue("Rodaste 120 km.");
    const text = await generateGroundedWeeklyNarrative(week, "2026-11-23", activities, fatigue, generate);
    expect(text).toBe(buildFallbackNarrative(buildWeekFacts(week, "2026-11-23", activities, fatigue)));
  });
  it("si Gemini falla usa el resumen sin IA", async () => {
    const generate = vi.fn().mockRejectedValue(new Error("503"));
    const text = await generateGroundedWeeklyNarrative(week, "2026-11-23", activities, fatigue, generate);
    expect(text).toContain("4 de 6 sesiones");
    expect(text).toContain("109 de 189 TSS");
  });
});
