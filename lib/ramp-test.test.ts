import { describe, expect, it } from "vitest";
import {
  bestMinuteWatts,
  celebrationCopy,
  classifyFtp,
  findPendingRampResult,
  ftpFromBestMinute,
  shouldCelebrate,
} from "./ramp-test";
import type { ActivityRow, PlannedSession } from "./types";

function activity(id: number, overrides: Partial<ActivityRow> = {}): ActivityRow {
  return { id, avg_power: 180, raw_data: { maxAvgPower_60: 300 }, ...overrides } as ActivityRow;
}

function session(overrides: Partial<PlannedSession> = {}): PlannedSession {
  return {
    id: "s1",
    date: "2026-12-04",
    session_type: "quality",
    planned_tss: null,
    status: "done",
    actual_activity_id: 7,
    notes: { kind: "ramp_test" },
    ...overrides,
  } as PlannedSession;
}

describe("mejor minuto y FTP", () => {
  it("lee maxAvgPower_60 del resumen de Garmin", () => {
    expect(bestMinuteWatts({ raw_data: { maxAvgPower_60: 301.4 } })).toBe(301);
    expect(bestMinuteWatts({ raw_data: {} })).toBeNull();
    expect(bestMinuteWatts({ raw_data: null })).toBeNull();
    expect(bestMinuteWatts({ raw_data: { maxAvgPower_60: 0 } })).toBeNull();
  });
  it("FTP = 75 % del mejor minuto", () => {
    expect(ftpFromBestMinute(300)).toBe(225);
    expect(ftpFromBestMinute(301)).toBe(226);
  });
});

describe("findPendingRampResult", () => {
  it("encuentra el test hecho con potencia y mejor minuto", () => {
    const r = findPendingRampResult([session()], [activity(7)]);
    expect(r?.suggestedFtp).toBe(225);
    expect(r?.bestMinuteWatts).toBe(300);
  });
  it("ignora si ya se resolvió, no está hecho, no es el test o no hay potencia", () => {
    expect(findPendingRampResult([session({ notes: { kind: "ramp_test", ramp_result: { status: "saved", resolved_at: "2026-12-05T10:00:00Z" } } })], [activity(7)])).toBeNull();
    expect(findPendingRampResult([session({ status: "planned" })], [activity(7)])).toBeNull();
    expect(findPendingRampResult([session({ notes: null })], [activity(7)])).toBeNull();
    expect(findPendingRampResult([session()], [activity(7, { avg_power: null })])).toBeNull();
    expect(findPendingRampResult([session()], [activity(7, { raw_data: {} })])).toBeNull();
    expect(findPendingRampResult([session({ actual_activity_id: null })], [activity(7)])).toBeNull();
  });
  it("descarta un resultado implausible", () => {
    expect(findPendingRampResult([session()], [activity(7, { raw_data: { maxAvgPower_60: 40 } })])).toBeNull();
  });
});

describe("classifyFtp y celebración", () => {
  it("primer FTP, récord, igual y menor", () => {
    expect(classifyFtp(null, 225)).toEqual({ kind: "first", ftp: 225 });
    expect(classifyFtp(210, 225)).toEqual({ kind: "record", ftp: 225, previous: 210, delta: 15 });
    expect(classifyFtp(225, 225).kind).toBe("same");
    expect(classifyFtp(230, 225)).toEqual({ kind: "lower", ftp: 225, previous: 230, delta: -5 });
  });
  it("solo celebra primero y récord", () => {
    expect(shouldCelebrate(classifyFtp(null, 225))).toBe(true);
    expect(shouldCelebrate(classifyFtp(210, 225))).toBe(true);
    expect(shouldCelebrate(classifyFtp(225, 225))).toBe(false);
    expect(shouldCelebrate(classifyFtp(230, 225))).toBe(false);
  });
  it("los mensajes mencionan los vatios", () => {
    expect(celebrationCopy(classifyFtp(210, 225)).body).toContain("15 W más");
    expect(celebrationCopy(classifyFtp(230, 225)).body).toContain("5 W menos");
  });
});
