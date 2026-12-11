import { describe, expect, it } from "vitest";
import { buildRunningProgress, formatRunKindMix, formatRunningChange, formatRunningDistance, type ProgressRun } from "./running-progress";
import { formatPace } from "./units";

const run = (date: string, distanceM: number | null = 5000, durationSec = 1800): ProgressRun => ({ id: date, date, distanceM, durationSec });

describe("running progress", () => {
  it("has no invented weeks for empty history", () => {
    expect(buildRunningProgress([], 1)).toEqual([]);
  });
  it("buckets local dates by the preferred week start, sorts, and skips unlogged weeks", () => {
    const runs = [run("2026-11-30", 6000), run("2026-11-09"), run("2026-11-08", 2000)];
    const weeks = buildRunningProgress(runs, 1);
    expect(weeks.map((w) => [w.weekStart, w.weekEnd, w.runs, w.distanceM, w.distanceChangeM])).toEqual([
      ["2026-11-02", "2026-11-08", 1, 2000, null],
      ["2026-11-09", "2026-11-15", 1, 5000, 3000],
      ["2026-11-30", "2026-12-06", 1, 6000, 1000],
    ]);
    expect(buildRunningProgress(runs, 0)[0]).toMatchObject({ weekStart: "2026-11-08", runs: 2, distanceM: 7000 });
  });
  it("weights pace by distance rather than averaging run paces", () => {
    const [week] = buildRunningProgress([run("2026-11-23", 1000, 300), run("2026-11-24", 9000, 5400)], 1);
    expect(week).toMatchObject({ runs: 2, totalSec: 5700, distanceM: 10000 });
    expect(formatPace(week!.paceDurationSec, week!.paceDistanceM, "km")).toBe("9:30 /km");
  });
  it("keeps time-only runs in time and counts, but never in pace or distance changes", () => {
    const weeks = buildRunningProgress([run("2026-11-16"), run("2026-11-23"), run("2026-11-24", null, 900), run("2026-11-30", 6000)], 1);
    expect(weeks[1]).toMatchObject({ runs: 2, totalSec: 2700, distanceM: 5000, missingDistances: 1, paceDurationSec: 1800, paceDistanceM: 5000, distanceChangeM: null });
    expect(weeks[2]!.distanceChangeM).toBeNull();
    expect(buildRunningProgress([run("2026-11-23", null)], 1)[0]).toMatchObject({ distanceM: null, paceDistanceM: 0 });
  });
  it("does not mutate input and handles a single week across a year boundary", () => {
    const runs = [run("2027-01-01"), run("2026-12-31")];
    const snapshot = structuredClone(runs);
    expect(buildRunningProgress(runs, 1)[0]).toMatchObject({ weekStart: "2026-12-28", weekEnd: "2027-01-03", runs: 2, distanceM: 10000, distanceChangeM: null });
    expect(runs).toEqual(snapshot);
  });
  it("displays distance, missing values, and signed changes in km or miles", () => {
    expect(formatRunningDistance(null, "km")).toBe("—");
    expect(formatRunningDistance(1609.344, "mi")).toBe("1.00 MI");
    expect(formatRunningChange(1000, "km")).toBe("+1.00 KM");
    expect(formatRunningChange(-1609.344, "mi")).toBe("−1.00 MI");
    expect(formatRunningChange(0, "km")).toBe("±0.00 KM");
  });
  it("tracks run template counts per week and formats a mix only when non-regular runs exist", () => {
    const [regularOnly] = buildRunningProgress([run("2026-11-23")], 1);
    expect(regularOnly!.byKind).toEqual({ regular: 1, long: 0, tempo: 0 });
    expect(formatRunKindMix(regularOnly!.byKind)).toBeNull();

    const [mixed] = buildRunningProgress([
      { ...run("2026-11-23"), runKind: "tempo" },
      { ...run("2026-11-24"), runKind: "long" },
    ], 1);
    expect(mixed!.byKind).toEqual({ regular: 0, long: 1, tempo: 1 });
    expect(formatRunKindMix(mixed!.byKind)).toBe("1 LONG · 1 TEMPO");
  });
});
