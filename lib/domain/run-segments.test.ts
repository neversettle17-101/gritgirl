import { describe, expect, it } from "vitest";
import { formatSegmentMetrics, labelRunSegments } from "./run-segments";
import type { RunSegmentDetail } from "./activity-types";

const seg = (o: Partial<RunSegmentDetail> & Pick<RunSegmentDetail, "phase">): RunSegmentDetail => ({
  id: "s1",
  position: 1,
  distanceM: null,
  durationSec: null,
  paceSecPerKm: null,
  notes: null,
  ...o,
});

describe("labelRunSegments", () => {
  it("labels warm-up, numbered tempo repeats, and cool-down", () => {
    const labelled = labelRunSegments(
      [
        seg({ id: "1", position: 1, phase: "warmup", durationSec: 600 }),
        seg({ id: "2", position: 2, phase: "work", distanceM: 2000, durationSec: 600 }),
        seg({ id: "3", position: 3, phase: "work", distanceM: 2000, durationSec: 600 }),
        seg({ id: "4", position: 4, phase: "cooldown", durationSec: 600 }),
      ],
      "tempo",
    );
    expect(labelled.map((x) => x.label)).toEqual(["WARM-UP", "REPEAT 1", "REPEAT 2", "COOL-DOWN"]);
  });

  it("numbers recovery segments when multiple exist", () => {
    const labelled = labelRunSegments(
      [
        seg({ id: "1", position: 1, phase: "work", durationSec: 300 }),
        seg({ id: "2", position: 2, phase: "recovery", durationSec: 90 }),
        seg({ id: "3", position: 3, phase: "work", durationSec: 300 }),
        seg({ id: "4", position: 4, phase: "recovery", durationSec: 90 }),
      ],
      "tempo",
    );
    expect(labelled.map((x) => x.label)).toEqual(["REPEAT 1", "RECOVERY 1", "REPEAT 2", "RECOVERY 2"]);
  });
});

describe("formatSegmentMetrics", () => {
  it("formats distance, duration and derived pace in km and mi", () => {
    expect(formatSegmentMetrics({ distanceM: 2000, durationSec: 600, paceSecPerKm: null }, "km")).toBe(
      "2.00 KM · 10:00 · 5:00 /KM",
    );
    expect(formatSegmentMetrics({ distanceM: 1609, durationSec: 480, paceSecPerKm: null }, "mi")).toBe(
      "1.00 MI · 8:00 · 8:00 /MI",
    );
  });

  it("formats pace-only and duration-only segments cleanly", () => {
    expect(formatSegmentMetrics({ distanceM: null, durationSec: 600, paceSecPerKm: null }, "km")).toBe("10:00");
    expect(formatSegmentMetrics({ distanceM: null, durationSec: null, paceSecPerKm: 290 }, "km")).toBe("4:50 /KM");
    expect(formatSegmentMetrics({ distanceM: null, durationSec: null, paceSecPerKm: 300 }, "mi")).toBe("8:03 /MI");
  });
});
