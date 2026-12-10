import { describe, expect, it } from "vitest";
import { buildExerciseGrowth, growthText, performanceText, sessionPerformance, sessionMeasures, sessionsInRange, setChartPoint } from "./exercise-growth";
import type { ExerciseHistory, ProgressSession, ProgressSet } from "./progress";

const set = (reps: number | null, weightKg: number | null = null, durationSec: number | null = null): ProgressSet => ({ reps, weightKg, durationSec });
const session = (date: string, sets: ProgressSet[], activityId = date): ProgressSession => ({ date, sets, activityId });
const history = (sessions: ProgressSession[], tracking: ExerciseHistory["tracking"] = "reps"): ExerciseHistory => ({ exerciseId: "squat", name: "Squat", tracking, sessions });

describe("exercise growth", () => {
  it("retains weight, reps and time from different sets", () => {
    expect(sessionMeasures(session("2026-12-10", [set(5, 40), set(12, 20, 45), set(null, null, 60)]))).toEqual({ weight: 40, reps: 12, time: 60 });
    expect(sessionMeasures(session("2026-12-10", [set(8)]))).toEqual({ weight: null, reps: 8, time: null });
  });

  it("plots more reps at the same weight as rising points with paired labels", () => {
    const points = [session("2026-12-03", [set(3, 40), set(12, 20)]), session("2026-12-10", [set(6, 40), set(12, 20)])].map((s) => setChartPoint(s, "reps", "kg"));
    expect(points).toEqual([{ primary: 3, annotation: "40 KG × 3" }, { primary: 6, annotation: "40 KG × 6" }]);
  });

  it("keeps paired graph gaps for missing reps, and converts labels to the selected unit", () => {
    expect(setChartPoint(session("2026-12-10", [set(null, 50), set(8, 40)]), "reps", "kg")).toEqual({ primary: null, annotation: undefined });
    expect(setChartPoint(session("2026-12-10", [set(6, 40)]), "reps", "lb")).toEqual({ primary: 6, annotation: "88.2 LB × 6" });
  });

  it("filters rolling month and three-month history without changing the lifetime baseline", () => {
    const sessions = [session("2026-01-01", [set(4)]), session("2026-09-10", [set(6)]), session("2026-11-10", [set(8)]), session("2026-12-10", [set(10)]), session("2026-12-11", [set(12)])];
    expect(sessionsInRange(sessions, "month", "2026-12-10").map((s) => s.date)).toEqual(["2026-11-10", "2026-12-10"]);
    expect(sessionsInRange(sessions, "quarter", "2026-12-10").map((s) => s.date)).toEqual(["2026-09-10", "2026-11-10", "2026-12-10"]);
    expect(sessionsInRange(sessions, "all", "2026-12-10")).toEqual(sessions);
  });

  it("clamps month boundaries and returns an empty recent history honestly", () => {
    const sessions = [session("2026-02-27", [set(4)]), session("2026-02-28", [set(6)])];
    expect(sessionsInRange(sessions, "month", "2026-03-31").map((s) => s.date)).toEqual(["2026-02-28"]);
    expect(sessionsInRange(sessions, "month", "2026-06-01")).toEqual([]);
  });

  it("compares first and latest sessions even inside the same week, ignoring an intermediate personal best", () => {
    const growth = buildExerciseGrowth(history([
      session("2026-12-07", [set(8, 30)]),
      session("2026-12-08", [set(12, 50)]),
      session("2026-12-10", [set(10, 40)]),
    ]));
    expect(performanceText(growth.start, "kg")).toBe("30 KG × 8");
    expect(performanceText(growth.current, "kg")).toBe("40 KG × 10");
    expect(growthText(growth, "kg")).toBe("+10 KG · +2 reps");
  });

  it("uses the actual heaviest set's reps, with reps breaking tied weights", () => {
    const p = sessionPerformance(session("2026-12-10", [set(15, 20), set(4, 40), set(6, 40)]), "reps");
    expect(performanceText(p, "kg")).toBe("40 KG × 6");
  });

  it("shows both directions when weight increases but reps decrease", () => {
    const g = buildExerciseGrowth(history([session("2026-12-01", [set(10, 30)]), session("2026-12-10", [set(6, 40)])]));
    expect(growthText(g, "kg")).toBe("+10 KG · −4 reps");
  });

  it("tracks bodyweight growth by best single set rather than total reps or set count", () => {
    const g = buildExerciseGrowth(history([session("2026-12-01", [set(6), set(5), set(5)]), session("2026-12-10", [set(12)])]));
    expect(growthText(g, "kg")).toBe("+6 reps");
    expect(performanceText(g.current, "kg")).toBe("12 reps");
  });

  it("uses the longest hold for timed exercises, including weighted holds", () => {
    const g = buildExerciseGrowth(history([session("2026-12-01", [set(null, null, 20)]), session("2026-12-10", [set(null, 5, 30), set(null, 5, 45)])], "time"));
    expect(growthText(g, "kg")).toBe("+25 seconds");
    expect(performanceText(g.current, "kg")).toBe("45s");
  });

  it("does not compare a new tracking kind to the old one", () => {
    const g = buildExerciseGrowth(history([session("2026-12-01", [set(10)]), session("2026-12-10", [set(8, 10)])]));
    expect(growthText(g, "kg")).toMatch(/Tracking changed/);
  });

  it("keeps missing latest data missing instead of showing an older measurement", () => {
    const g = buildExerciseGrowth(history([session("2026-12-01", [set(10, 30)]), session("2026-12-10", [set(null)])]));
    expect(g.current).toBeNull();
    expect(performanceText(g.current, "kg")).toBe("Not recorded");
    expect(growthText(g, "kg")).toMatch(/Add measurements/);
  });

  it("does not invent reps for a weight-only set", () => {
    const g = buildExerciseGrowth(history([session("2026-12-01", [set(null, 30)]), session("2026-12-10", [set(8, 40)])]));
    expect(performanceText(g.start, "kg")).toBe("30 KG · reps not recorded");
    expect(growthText(g, "kg")).toBe("+10 KG · reps not comparable");
  });

  it("converts both endpoints and growth to pounds", () => {
    const g = buildExerciseGrowth(history([session("2026-12-01", [set(8, 30)]), session("2026-12-10", [set(8, 40)])]));
    expect(performanceText(g.start, "lb")).toBe("66.1 LB × 8");
    expect(growthText(g, "lb")).toBe("+22.1 LB · ±0 reps");
  });

  it("preserves same-day ordering supplied by the history RPC and does not mutate input", () => {
    const h = history([session("2026-12-10", [set(10)], "morning"), session("2026-12-10", [set(12)], "evening")]);
    const g = buildExerciseGrowth(h);
    expect(g.first?.activityId).toBe("morning");
    expect(g.latest?.activityId).toBe("evening");
    expect(g.sessions).not.toBe(h.sessions);
  });

  it("handles empty and first-workout histories without claiming growth", () => {
    expect(buildExerciseGrowth(history([])).first).toBeNull();
    expect(growthText(buildExerciseGrowth(history([session("2026-12-10", [set(8, 30)])])), "kg")).toMatch(/Your starting point/);
  });
});
