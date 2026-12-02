import { describe, expect, it } from "vitest";
import { findEarlierUnresolvedSession, findMatchingActivity } from "./activity-matching";
import type { ActivityRow, PlannedSession, PlannedSessionStatus } from "./types";

function mkSession(
  session_type: PlannedSession["session_type"],
  status: PlannedSessionStatus,
  id: string
): PlannedSession {
  return {
    id,
    user_id: "u",
    season_id: 1,
    date: "2026-08-31",
    workout_template_id: null,
    session_type,
    planned_tss: 95,
    status,
    actual_activity_id: null,
    notes: null,
    created_at: "",
    updated_at: "",
  };
}

function mkActivity(activity_type: string, id: number): ActivityRow {
  return {
    id,
    user_id: "u",
    date: "2026-08-31",
    activity_type,
    duration_minutes: 60,
    avg_power: null,
    normalized_power: null,
    tss: 90,
    training_load: null,
    raw_data: null,
    source: "garmin",
    created_at: "",
    external_id: null,
    avg_hr: null,
    max_hr: null,
    hr_zone_seconds: null,
  };
}

describe("findMatchingActivity", () => {
  const cycling = mkActivity("cycling", 1);
  const strength = mkActivity("strength", 2);

  it("quality/z2 planned se empareja con una actividad cycling", () => {
    expect(findMatchingActivity(mkSession("z2", "planned", "a"), [cycling])).toBe(cycling);
    expect(findMatchingActivity(mkSession("quality", "degraded", "b"), [cycling])).toBe(cycling);
  });

  it("strength solo se empareja con actividad strength, nunca con cycling", () => {
    expect(findMatchingActivity(mkSession("strength", "planned", "c"), [cycling])).toBeNull();
    expect(findMatchingActivity(mkSession("strength", "planned", "d"), [strength])).toBe(strength);
  });

  it("rest nunca empareja", () => {
    expect(findMatchingActivity(mkSession("rest", "planned", "e"), [cycling])).toBeNull();
  });

  it("nunca toca sesiones skipped ni done ya enlazadas a una actividad", () => {
    expect(findMatchingActivity(mkSession("z2", "skipped", "f"), [cycling])).toBeNull();
    expect(findMatchingActivity({ ...mkSession("z2", "done", "g"), actual_activity_id: 99 }, [cycling])).toBeNull();
  });

  it("una sesión done marcada a mano (sin actividad enlazada) sí se enlaza con la del día", () => {
    expect(findMatchingActivity(mkSession("z2", "done", "g2"), [cycling])).toBe(cycling);
    expect(findMatchingActivity(mkSession("strength", "done", "g3"), [cycling])).toBeNull();
  });

  it("sin actividades ese día, no hay coincidencia", () => {
    expect(findMatchingActivity(mkSession("z2", "planned", "h"), [])).toBeNull();
  });
});

describe("findEarlierUnresolvedSession", () => {
  const onDate = (date: string, type: PlannedSession["session_type"], status: PlannedSessionStatus, id: string): PlannedSession => ({
    ...mkSession(type, status, id),
    date,
  });
  const thursdayRide: ActivityRow = { ...mkActivity("cycling", 36), date: "2026-11-19" };

  it("el jueves en bici completa la calidad sin hacer del miércoles", () => {
    const week = [
      onDate("2026-11-18", "quality", "planned", "wed"),
      onDate("2026-11-19", "strength", "skipped", "thu"),
    ];
    expect(findEarlierUnresolvedSession(thursdayRide, week)?.id).toBe("wed");
  });

  it("elige la más cercana a la actividad si hay varias", () => {
    const week = [
      onDate("2026-11-16", "z2", "planned", "mon"),
      onDate("2026-11-18", "quality", "planned", "wed"),
    ];
    expect(findEarlierUnresolvedSession(thursdayRide, week)?.id).toBe("wed");
  });

  it("ignora otro tipo, sesiones resueltas, ya enlazadas y fechas posteriores", () => {
    const linked = { ...onDate("2026-11-17", "z2", "planned", "linked"), actual_activity_id: 5 };
    const week = [
      onDate("2026-11-18", "strength", "planned", "otro-tipo"),
      onDate("2026-11-17", "quality", "skipped", "saltada"),
      onDate("2026-11-16", "z2", "done", "hecha"),
      linked,
      onDate("2026-11-20", "z2", "planned", "futura"),
      onDate("2026-11-19", "z2", "planned", "mismo-dia"),
    ];
    expect(findEarlierUnresolvedSession(thursdayRide, week)).toBeNull();
  });

  it("una actividad corta no completa una sesión de otro día", () => {
    const short = { ...thursdayRide, duration_minutes: 20 };
    expect(findEarlierUnresolvedSession(short, [onDate("2026-11-18", "quality", "planned", "wed")])).toBeNull();
  });

  it("degraded también cuenta", () => {
    expect(findEarlierUnresolvedSession(thursdayRide, [onDate("2026-11-18", "z2", "degraded", "d")])?.id).toBe("d");
  });
});

describe("test de rampa: solo lo completa una salida con potencia", () => {
  const ramp = { ...mkSession("quality", "planned", "r"), planned_tss: null, notes: { kind: "ramp_test" as const } };

  it("una salida sin potencia no lo completa", () => {
    expect(findMatchingActivity(ramp, [mkActivity("cycling", 1)])).toBeNull();
  });

  it("una salida con potencia sí", () => {
    const withPower = { ...mkActivity("cycling", 2), avg_power: 150 };
    expect(findMatchingActivity(ramp, [withPower])?.id).toBe(2);
  });

  it("una salida con potencia pero muy corta tampoco", () => {
    const short = { ...mkActivity("cycling", 3), avg_power: 150, duration_minutes: 12 };
    expect(findMatchingActivity(ramp, [short])).toBeNull();
  });

  it("una calidad normal sigue emparejándose sin potencia", () => {
    const normal = mkSession("quality", "planned", "q");
    expect(findMatchingActivity(normal, [mkActivity("cycling", 4)])?.id).toBe(4);
  });

  it("la salida tardía sin potencia no cierra un test de rampa de un día anterior", () => {
    const late = { ...mkActivity("cycling", 5), date: "2026-09-02" };
    expect(findEarlierUnresolvedSession(late, [ramp])).toBeNull();
  });
});
