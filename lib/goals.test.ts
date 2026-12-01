import { describe, expect, it } from "vitest";
import { buildGoalsUpdate, describeSeasonGoal, type GoalsInput } from "./goals";

const base: GoalsInput = { wantsFtp: false, targetFtp: "", wantsVo2max: false, targetVo2max: "", eventDate: "", eventName: "" };
const current = { focus_areas: ["general_health" as const], notes: { provisional_ftp_watts: 208, target_vo2max: 50 } };
const TODAY = "2026-12-01";

describe("buildGoalsUpdate", () => {
  it("FTP + VO2max: goal_type ftp_improvement, foco vo2max y objetivos guardados, conserva el resto de notas", () => {
    const r = buildGoalsUpdate({ ...base, wantsFtp: true, targetFtp: "250", wantsVo2max: true, targetVo2max: "55" }, current, TODAY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.update.goal_type).toBe("ftp_improvement");
    expect(r.update.target_ftp).toBe(250);
    expect(r.update.focus_areas).toEqual(["general_health", "vo2max"]);
    expect(r.update.notes).toEqual({ provisional_ftp_watts: 208, target_vo2max: 55 });
  });

  it("desactivar VO2max quita el foco y su objetivo", () => {
    const r = buildGoalsUpdate({ ...base, wantsFtp: true }, { focus_areas: ["vo2max"], notes: { target_vo2max: 50 } }, TODAY);
    expect(r.ok && r.update.focus_areas).toEqual([]);
    expect(r.ok && "target_vo2max" in r.update.notes).toBe(false);
    expect(r.ok && r.update.target_ftp).toBeNull();
  });

  it("solo fecha → event_prep con nombre; sin metas ni fecha → maintenance", () => {
    const withDate = buildGoalsUpdate({ ...base, eventDate: "2027-05-10", eventName: " Gran Fondo " }, current, TODAY);
    expect(withDate.ok && withDate.update.goal_type).toBe("event_prep");
    expect(withDate.ok && withDate.update.target_date).toBe("2027-05-10");
    expect(withDate.ok && withDate.update.notes.event_type).toBe("Gran Fondo");
    const none = buildGoalsUpdate(base, current, TODAY);
    expect(none.ok && none.update.goal_type).toBe("maintenance");
    expect(none.ok && none.update.target_date).toBeNull();
  });

  it("la fecha puede acompañar a FTP/VO2max sin cambiar el tipo", () => {
    const r = buildGoalsUpdate({ ...base, wantsVo2max: true, eventDate: "2027-05-10" }, current, TODAY);
    expect(r.ok && r.update.goal_type).toBe("ftp_improvement");
    expect(r.ok && r.update.target_date).toBe("2027-05-10");
  });

  it("rechaza valores fuera de rango, fechas pasadas o mal formadas", () => {
    expect(buildGoalsUpdate({ ...base, wantsFtp: true, targetFtp: "900" }, current, TODAY).ok).toBe(false);
    expect(buildGoalsUpdate({ ...base, wantsVo2max: true, targetVo2max: "5" }, current, TODAY).ok).toBe(false);
    expect(buildGoalsUpdate({ ...base, eventDate: "2026-01-01" }, current, TODAY).ok).toBe(false);
    expect(buildGoalsUpdate({ ...base, eventDate: "mañana" }, current, TODAY).ok).toBe(false);
  });
});

describe("describeSeasonGoal", () => {
  const labels = { ftp_improvement: "Mejora de FTP", event_prep: "Evento", maintenance: "Mantener" };
  it("combina FTP y VO2max", () => {
    expect(describeSeasonGoal({ goal_type: "ftp_improvement", target_ftp: 250, focus_areas: ["vo2max"] }, labels)).toBe("Mejora de FTP y VO2max");
    expect(describeSeasonGoal({ goal_type: "ftp_improvement", target_ftp: null, focus_areas: ["vo2max"] }, labels)).toBe("Mejora de VO2max");
    expect(describeSeasonGoal({ goal_type: "ftp_improvement", target_ftp: 250, focus_areas: null }, labels)).toBe("Mejora de FTP");
    expect(describeSeasonGoal({ goal_type: "event_prep", target_ftp: null, focus_areas: [] }, labels)).toBe("Evento");
  });
});
