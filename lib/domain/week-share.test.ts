import { describe, expect, it } from "vitest";
import type { ActivityDetail } from "./activity-types";
import { buildBoard, resolveRange } from "./board";
import {
  buildWeekShare,
  cardioHeading,
  cleanCaption,
  sessionMix,
  shareFilename,
  shareSpan,
  topCardio,
  topLifts,
  weekShareText,
} from "./week-share";

let n = 0;
function act(o: Partial<ActivityDetail> & Pick<ActivityDetail, "date">): ActivityDetail {
  n += 1;
  return {
    id: `act-${n}`,
    type: "running",
    startTime: null,
    durationSec: 1800,
    notes: null,
    feel: null,
    distanceM: 5000,
    avgHeartRate: null,
    runKind: (o.type ?? "running") === "running" ? "regular" : null,
    templateId: null,
    createdAt: `2026-11-01T00:00:${String(n).padStart(2, "0")}Z`,
    updatedAt: "2026-11-01T00:00:00Z",
    runSegments: [],
    exercises: [],
    ...o,
  };
}

const lift = (id: string, name: string, sets: { reps?: number; weightKg?: number; durationSec?: number }[]) => ({
  id: `ae-${id}`,
  position: 0,
  notes: "felt crampy, day 2", // must never be shared
  exercise: { id, name, tracking: "reps" as const, custom: false },
  sets: sets.map((s, i) => ({ setNumber: i + 1, reps: s.reps ?? null, weightKg: s.weightKg ?? null, durationSec: s.durationSec ?? null })),
});

const KG = { distance: "km", weight: "kg" } as const;
const LB_MI = { distance: "mi", weight: "lb" } as const;

function weekOf(activities: ActivityDetail[], today = "2026-11-26", weekStartsOn: 0 | 1 = 1) {
  const range = resolveRange("week", "2026-11-25", weekStartsOn);
  return buildBoard({ range, today, activities, streakDates: ["2026-11-21", "2026-11-22"] });
}

const SAMPLE = () => [
  act({ date: "2026-11-23", durationSec: 2460, distanceM: 7310, notes: "private note" }),
  act({
    date: "2026-11-24",
    type: "strength",
    durationSec: 3000,
    distanceM: null,
    exercises: [
      lift("sq", "Back squat", [{ reps: 5, weightKg: 60 }, { reps: 5, weightKg: 60 }, { reps: 8, weightKg: 50 }]),
      lift("dl", "Deadlift", [{ reps: 3, weightKg: 80 }]),
      lift("pu", "Push-up", [{ reps: 12 }, { reps: 15 }]),
      lift("pl", "Plank", [{ durationSec: 60 }, { durationSec: 90 }]),
    ],
  }),
  act({ date: "2026-11-24", type: "walking", durationSec: 1200, distanceM: 1500 }),
  act({ date: "2026-11-30", distanceM: 21000 }), // next week: ignored
];

describe("buildWeekShare", () => {
  it("shapes the week: totals, per-day lines, streak, units", () => {
    const acts = SAMPLE();
    const s = buildWeekShare({ board: weekOf(acts), activities: acts, units: KG });
    expect(s).toMatchObject({
      start: "2026-11-23",
      end: "2026-11-29",
      span: "23 – 29 NOV 2026",
      sessions: 3,
      runs: 1,
      walks: 1,
      strength: 1,
      minutes: 41 + 50 + 20,
      activeDays: 2,
      distance: { running: "7.31", walking: "1.50", total: "8.81" },
      volume: "1,240", // 60×5×2 + 50×8 + 80×3
      streak: { current: 0, longest: 2 },
    });
    expect(s.days.map((d) => [d.label, d.items, d.state, d.minutes])).toEqual([
      ["MON", "RUN", "active", 41],
      ["TUE", "STRENGTH + WALK", "active", 70],
      ["WED", "REST DAY", "rest", 0],
      ["THU", "NOT YET", "upcoming", 0],
      ["FRI", "NOT YET", "upcoming", 0],
      ["SAT", "NOT YET", "upcoming", 0],
      ["SUN", "NOT YET", "upcoming", 0],
    ]);
  });

  it("follows the user's week start", () => {
    const s = buildWeekShare({ board: weekOf([], "2026-12-30", 0), activities: [], units: KG });
    expect(s.days[0]!.label).toBe("SUN");
    expect(s.span).toBe("22 – 28 NOV 2026");
  });

  it("converts to lb and miles", () => {
    const acts = SAMPLE();
    const s = buildWeekShare({ board: weekOf(acts), activities: acts, units: LB_MI });
    expect(s.distance.running).toBe("4.54");
    expect(s.volume).toBe("2,734");
    expect(s.topLifts[0]).toEqual({ name: "DEADLIFT", detail: "176.4 LB × 3" });
    expect(s.topCardio[0]!.detail).toBe("4.54 MI · 41:00 · 9:02 /MI");
  });

  it("is an allowlist: no notes, ids, feel, heart rate or cycle data, even if the board carries them", () => {
    const acts = SAMPLE().map((a) => ({ ...a, feel: "wrecked" as const, avgHeartRate: 171, notes: "period day 2, cramps" }));
    const board = { ...weekOf(acts), periodMarks: [{ date: "2026-11-23", day: 2 }], cycle: { phase: "menstrual" } };
    const s = buildWeekShare({ board, activities: acts, units: KG });
    const json = JSON.stringify(s);
    for (const banned of ["period", "cycle", "menstrual", "cramp", "wrecked", "171", "act-", "ae-", "user"]) {
      expect(json.toLowerCase(), banned).not.toContain(banned);
    }
    const text = weekShareText(s, "Strong week!").toLowerCase();
    for (const banned of ["period", "cycle", "menstrual", "cramp", "171"]) expect(text, banned).not.toContain(banned);
  });

  it("handles an empty week", () => {
    const s = buildWeekShare({ board: weekOf([], "2026-12-01"), activities: [], units: KG });
    expect(s).toMatchObject({ sessions: 0, minutes: 0, volume: "0", topLifts: [], topCardio: [] });
    expect(s.days.every((d) => d.state === "rest")).toBe(true);
  });
});

describe("topLifts", () => {
  it("heaviest set per exercise, weighted first, then bodyweight reps and holds", () => {
    expect(topLifts(SAMPLE(), KG, 5)).toEqual([
      { name: "DEADLIFT", detail: "80 KG × 3" },
      { name: "BACK SQUAT", detail: "60 KG × 5" },
      { name: "PLANK", detail: "1:30 HOLD" },
      { name: "PUSH-UP", detail: "BW × 15" },
    ]);
  });

  it("merges the same exercise across sessions and caps at three", () => {
    const acts = [
      act({ date: "2026-11-23", type: "strength", exercises: [lift("sq", "Back squat", [{ reps: 5, weightKg: 60 }])] }),
      act({ date: "2026-11-25", type: "strength", exercises: [lift("sq", "Back squat", [{ reps: 6, weightKg: 60 }])] }),
      ...SAMPLE(),
    ];
    const lifts = topLifts(acts, KG);
    expect(lifts).toHaveLength(3);
    expect(lifts[1]).toEqual({ name: "BACK SQUAT", detail: "60 KG × 6" });
  });
});

describe("topCardio", () => {
  it("runs before walks, longest first; heading follows the mix", () => {
    const acts = [
      act({ date: "2026-11-23", distanceM: 3000, durationSec: 1200 }),
      act({ date: "2026-11-24", type: "walking", distanceM: 9000, durationSec: 6000 }),
      act({ date: "2026-11-25", distanceM: 10000, durationSec: 3000 }),
    ];
    const lines = topCardio(acts, KG);
    expect(lines.map((l) => l.name)).toEqual(["WED RUN", "MON RUN", "TUE WALK"]);
    expect(lines[0]!.detail).toBe("10.00 KM · 50:00 · 5:00 /KM");
    expect(cardioHeading(lines)).toBe("TOP RUNS & WALKS");
    expect(cardioHeading(lines.slice(0, 2))).toBe("TOP RUNS");
    expect(cardioHeading(lines.slice(2))).toBe("TOP WALKS");
  });

  it("omits pace when distance is unknown", () => {
    expect(topCardio([act({ date: "2026-11-23", distanceM: null, durationSec: 600 })], KG)[0]!.detail).toBe("10:00");
  });
});

describe("text", () => {
  it("weekShareText: caption first, then the statement", () => {
    const acts = SAMPLE();
    const s = buildWeekShare({ board: weekOf(acts), activities: acts, units: KG });
    expect(weekShareText(s, "  Big   week  ")).toBe(
      [
        "Big week",
        "",
        "GRIT GIRL · WEEKLY STATEMENT",
        "23 – 29 NOV 2026",
        "",
        "SESSIONS 3 (1 RUN · 1 WALK · 1 STRENGTH)",
        "TOTAL 111 MIN · ACTIVE DAYS 2/7",
        "DISTANCE 8.81 KM (RUN 7.31 · WALK 1.50)",
        "STRENGTH VOLUME 1,240 KG",
        "STREAK 0 DAYS",
        "",
        "MON  RUN · 41 MIN",
        "TUE  STRENGTH + WALK · 70 MIN",
        "WED  REST DAY",
        "THU  NOT YET",
        "FRI  NOT YET",
        "SAT  NOT YET",
        "SUN  NOT YET",
        "",
        "TOP LIFTS",
        "DEADLIFT · 80 KG × 3",
        "BACK SQUAT · 60 KG × 5",
        "PLANK · 1:30 HOLD",
        "",
        "TOP RUNS & WALKS",
        "MON RUN · 7.31 KM · 41:00 · 5:37 /KM",
        "TUE WALK · 1.50 KM · 20:00 · 13:20 /KM",
      ].join("\n"),
    );
    expect(weekShareText(s).startsWith("GRIT GIRL")).toBe(true);
  });

  it("helpers", () => {
    expect(cleanCaption("x".repeat(300))).toHaveLength(200);
    expect(cleanCaption(undefined)).toBe("");
    expect(sessionMix({ runs: 2, walks: 0, strength: 1 })).toBe("2 RUNS · 1 STRENGTH");
    expect(shareSpan("2026-11-30", "2026-12-06")).toBe("30 NOV – 6 DEC 2026");
    expect(shareSpan("2026-12-28", "2027-01-03")).toBe("28 DEC – 3 JAN 2027");
    expect(shareFilename("2026-11-23")).toBe("grit-girl-week-2026-11-23.png");
  });
});
