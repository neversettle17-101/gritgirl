import { describe, expect, it } from "vitest";
import {
  activityToCardioForm,
  addTempoRepeat,
  cardioFormToPayload,
  newCardioForm,
  resolveSegmentDraft,
  stepDistance,
  summarizeTempoForm,
} from "./cardio-form";
import { activityInputSchema } from "@/lib/validation/activities";

const ID = "11111111-1111-4111-8111-111111111111";
const form = (o = {}) => ({
  ...newCardioForm({ id: ID, type: "running", date: "2026-11-24", startTime: "07:15" }),
  duration: "31:04",
  distance: "5.2",
  avgHeartRate: "152",
  feel: "spicy" as const,
  ...o,
});

describe("cardio form", () => {
  it("maps to the SI document", () => {
    const r = cardioFormToPayload(form(), "km");
    expect(r).toEqual({
      ok: true,
      payload: {
        id: ID,
        type: "running",
        date: "2026-11-24",
        startTime: "07:15",
        durationSec: 1864,
        distanceM: 5200,
        avgHeartRate: 152,
        feel: "spicy",
        notes: null,
        templateId: null,
        runKind: "regular",
        runSegments: [],
      },
    });
    expect(r.ok && activityInputSchema("2026-11-25").safeParse(r.payload).success).toBe(true);
  });

  it("maps a long run with runKind = long", () => {
    const r = cardioFormToPayload(form({ runKind: "long", distance: "16", duration: "1:36:00" }), "km");
    expect(r.ok && r.payload).toMatchObject({
      type: "running",
      runKind: "long",
      distanceM: 16000,
      durationSec: 5760,
      runSegments: [],
    });
  });

  it("converts miles", () => {
    const r = cardioFormToPayload(form({ distance: "3.1" }), "mi");
    expect(r.ok && r.payload.distanceM).toBe(4989);
  });

  it("allows blank distance and heart rate (a walk without a watch)", () => {
    const r = cardioFormToPayload(form({ type: "walking", distance: "", avgHeartRate: "" }), "km");
    expect(r.ok && r.payload).toMatchObject({
      type: "walking",
      distanceM: null,
      avgHeartRate: null,
      runKind: null,
      runSegments: [],
    });
  });

  it("reports errors", () => {
    const r = cardioFormToPayload(form({ duration: "", distance: "lots", avgHeartRate: "300" }), "km");
    expect(r.ok).toBe(false);
    expect(!r.ok && Object.keys(r.errors).sort()).toEqual(["avgHeartRate", "distanceM", "durationSec"]);
  });

  it("steps distance by 0.1 without float noise", () => {
    expect(stepDistance("5.2", 0.1)).toBe("5.3");
    expect(stepDistance("", 0.1)).toBe("0.1");
    expect(stepDistance("0.1", -0.1)).toBe("");
    expect(stepDistance("0.29", 0.1)).toBe("0.4");
  });

  it("round-trips a saved activity", () => {
    const f = activityToCardioForm(
      {
        id: ID,
        type: "walking",
        date: "2026-11-24",
        startTime: null,
        durationSec: 2100,
        distanceM: 3000,
        avgHeartRate: null,
        feel: null,
        notes: "sunset",
        runKind: null,
        templateId: null,
        createdAt: "",
        updatedAt: "",
        runSegments: [],
        exercises: [],
      },
      "mi",
    );
    expect(f).toMatchObject({ type: "walking", duration: "35:00", distance: "1.86", notes: "sunset" });
  });
});

describe("tempo run template", () => {
  it("derives the 3rd metric whenever any 2 of distance, duration, pace are entered", () => {
    // distance + pace → duration
    expect(resolveSegmentDraft({ key: "1", distance: "2", duration: "", pace: "5:00" }, "km")).toMatchObject({
      distanceM: 2000,
      durationSec: 600,
      paceSecPerKm: null,
      derived: "duration",
      derivedDisplay: "10:00",
    });

    // duration + pace → distance
    expect(resolveSegmentDraft({ key: "2", distance: "", duration: "10:00", pace: "5:00" }, "km")).toMatchObject({
      distanceM: 2000,
      durationSec: 600,
      paceSecPerKm: null,
      derived: "distance",
      derivedDisplay: "2.00",
    });

    // distance + duration → pace
    expect(resolveSegmentDraft({ key: "3", distance: "2", duration: "10:00", pace: "" }, "km")).toMatchObject({
      distanceM: 2000,
      durationSec: 600,
      paceSecPerKm: null,
      derived: "pace",
      derivedDisplay: "5:00",
    });

    // pace only → stored as SI paceSecPerKm
    expect(resolveSegmentDraft({ key: "4", distance: "", duration: "", pace: "4:50" }, "km")).toMatchObject({
      distanceM: null,
      durationSec: null,
      paceSecPerKm: 290,
      derived: null,
    });
  });

  it("rolls up warm-up, run+recover repeats, and cool-down into total distance and duration", () => {
    const f = {
      ...newCardioForm({ id: ID, type: "running", runKind: "tempo", date: "2026-11-24", startTime: "07:00" }),
      warmup: { key: "w", distance: "1.5", duration: "10:00", pace: "" },
      repeats: [
        {
          key: "r1",
          run: { key: "r1-run", distance: "2", duration: "", pace: "5:00" },
          recover: { key: "r1-recover", distance: "0.4", duration: "2:30", pace: "" },
        },
        {
          key: "r2",
          run: { key: "r2-run", distance: "2", duration: "", pace: "5:00" },
          recover: { key: "r2-recover", distance: "", duration: "2:00", pace: "" },
        },
      ],
      cooldown: { key: "c", distance: "1.5", duration: "10:00", pace: "" },
    };

    const summary = summarizeTempoForm(f, "km");
    expect(summary.totalDistanceM).toBe(7400);
    expect(summary.totalDurationSec).toBe(2670);

    const r = cardioFormToPayload(f, "km");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload).toMatchObject({
      type: "running",
      runKind: "tempo",
      distanceM: 7400,
      durationSec: 2670,
      runSegments: [
        { phase: "warmup", distanceM: 1500, durationSec: 600, paceSecPerKm: null, notes: null },
        { phase: "work", distanceM: 2000, durationSec: 600, paceSecPerKm: null, notes: null },
        { phase: "recovery", distanceM: 400, durationSec: 150, paceSecPerKm: null, notes: null },
        { phase: "work", distanceM: 2000, durationSec: 600, paceSecPerKm: null, notes: null },
        { phase: "recovery", distanceM: null, durationSec: 120, paceSecPerKm: null, notes: null },
        { phase: "cooldown", distanceM: 1500, durationSec: 600, paceSecPerKm: null, notes: null },
      ],
    });
    expect(activityInputSchema("2026-11-25").safeParse(r.payload).success).toBe(true);
  });

  it("respects manual total overrides on tempo runs and requires at least one repeat run", () => {
    const emptyTempo = newCardioForm({ id: ID, type: "running", runKind: "tempo", date: "2026-11-24" });
    const bad = cardioFormToPayload(emptyTempo, "km");
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.errors.repeats).toBeTruthy();
    expect(!bad.ok && bad.errors.durationSec).toBeTruthy();

    const badRecover = cardioFormToPayload(
      {
        ...emptyTempo,
        repeats: [
          {
            key: "r1",
            run: { key: "r1-run", distance: "2", duration: "10:00", pace: "" },
            recover: { key: "r1-recover", distance: "", duration: "nope", pace: "" },
          },
        ],
      },
      "km",
    );
    expect(badRecover.ok).toBe(false);
    expect(!badRecover.ok && badRecover.errors["repeats.0.recover.duration"]).toBeTruthy();

    const paceOnlyWithManualTotals = {
      ...emptyTempo,
      distance: "8.5",
      duration: "42:00",
      repeats: [
        {
          key: "r1",
          run: { key: "r1-run", distance: "", duration: "", pace: "4:50" },
          recover: { key: "r1-recover", distance: "", duration: "", pace: "" },
        },
      ],
    };
    const ok = cardioFormToPayload(paceOnlyWithManualTotals, "km");
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.payload).toMatchObject({
      distanceM: 8500,
      durationSec: 2520,
      runSegments: [{ phase: "work", distanceM: null, durationSec: null, paceSecPerKm: 290, notes: null }],
    });
  });

  it("copies previous repeat run and recover values when adding a repeat", () => {
    const next = addTempoRepeat(
      [
        {
          key: "r1",
          run: { key: "r1-run", distance: "2", duration: "", pace: "4:55" },
          recover: { key: "r1-recover", distance: "0.4", duration: "2:00", pace: "" },
        },
      ],
      "r2",
    );
    expect(next).toEqual([
      {
        key: "r1",
        run: { key: "r1-run", distance: "2", duration: "", pace: "4:55" },
        recover: { key: "r1-recover", distance: "0.4", duration: "2:00", pace: "" },
      },
      {
        key: "r2",
        run: { key: "r2-run", distance: "2", duration: "", pace: "4:55" },
        recover: { key: "r2-recover", distance: "0.4", duration: "2:00", pace: "" },
      },
    ]);
  });

  it("round-trips a saved tempo run with run+recover repeats without losing segments or auto-sum behavior", () => {
    const f = activityToCardioForm(
      {
        id: ID,
        type: "running",
        date: "2026-11-24",
        startTime: "07:00",
        durationSec: 2670,
        distanceM: 7400,
        avgHeartRate: 162,
        feel: "spicy",
        notes: "strong finish",
        runKind: "tempo",
        templateId: null,
        createdAt: "",
        updatedAt: "",
        runSegments: [
          { id: "w", position: 1, phase: "warmup", distanceM: 1500, durationSec: 600, paceSecPerKm: null, notes: null },
          { id: "r1", position: 2, phase: "work", distanceM: 2000, durationSec: 600, paceSecPerKm: null, notes: null },
          { id: "rec1", position: 3, phase: "recovery", distanceM: 400, durationSec: 150, paceSecPerKm: null, notes: null },
          { id: "r2", position: 4, phase: "work", distanceM: 2000, durationSec: 600, paceSecPerKm: null, notes: null },
          { id: "rec2", position: 5, phase: "recovery", distanceM: null, durationSec: 120, paceSecPerKm: null, notes: null },
          { id: "c", position: 6, phase: "cooldown", distanceM: 1500, durationSec: 600, paceSecPerKm: null, notes: null },
        ],
        exercises: [],
      },
      "km",
    );
    expect(f.runKind).toBe("tempo");
    // Totals matched segment sum, so manual overrides stay blank (auto-sum active).
    expect(f.distance).toBe("");
    expect(f.duration).toBe("");
    expect(f.warmup).toMatchObject({ distance: "1.5", duration: "10:00" });
    expect(f.repeats).toHaveLength(2);
    expect(f.repeats[0]!.run).toMatchObject({ distance: "2", duration: "10:00" });
    expect(f.repeats[0]!.recover).toMatchObject({ distance: "0.4", duration: "2:30" });
    expect(f.repeats[1]!.run).toMatchObject({ distance: "2", duration: "10:00" });
    expect(f.repeats[1]!.recover).toMatchObject({ distance: "", duration: "2:00" });
    expect(f.cooldown).toMatchObject({ distance: "1.5", duration: "10:00" });

    const repacked = cardioFormToPayload(f, "km");
    expect(repacked.ok && repacked.payload).toMatchObject({
      distanceM: 7400,
      durationSec: 2670,
      runKind: "tempo",
    });
    expect(repacked.ok && repacked.payload.runSegments.map((s) => s.phase)).toEqual([
      "warmup",
      "work",
      "recovery",
      "work",
      "recovery",
      "cooldown",
    ]);
  });

  it("remains backwards-compatible with saved tempo runs that have work-only repeats", () => {
    const f = activityToCardioForm(
      {
        id: ID,
        type: "running",
        date: "2026-11-24",
        startTime: "07:00",
        durationSec: 1200,
        distanceM: 4000,
        avgHeartRate: null,
        feel: null,
        notes: null,
        runKind: "tempo",
        templateId: null,
        createdAt: "",
        updatedAt: "",
        runSegments: [
          { id: "r1", position: 1, phase: "work", distanceM: 2000, durationSec: 600, paceSecPerKm: null, notes: null },
          { id: "r2", position: 2, phase: "work", distanceM: 2000, durationSec: 600, paceSecPerKm: null, notes: null },
        ],
        exercises: [],
      },
      "km",
    );
    expect(f.repeats).toHaveLength(2);
    expect(f.repeats[0]!.run).toMatchObject({ distance: "2", duration: "10:00" });
    expect(f.repeats[0]!.recover).toMatchObject({ distance: "", duration: "", pace: "" });
    expect(f.repeats[1]!.run).toMatchObject({ distance: "2", duration: "10:00" });
    expect(f.repeats[1]!.recover).toMatchObject({ distance: "", duration: "", pace: "" });
  });
});
