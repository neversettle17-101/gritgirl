/**
 * The run / walk order slip as plain data: typed strings in display units,
 * converted to the SI API document on save.
 *
 * Supports three run templates:
 *   • regular ("just a run"): distance + duration
 *   • long ("long run"): distance + duration
 *   • tempo ("tempo run"): structured warm-up, repeats, and cool-down with
 *     pace/distance/duration derivation and automatic total roll-up.
 */
import type { ActivityDetail, RunKind } from "@/lib/domain/activity-types";
import {
  formatClock,
  formatDistance,
  formatPaceValue,
  fromMetres,
  fromPaceSecPerKm,
  paceSecondsPer,
  parseDecimal,
  parseDuration,
  parsePaceSeconds,
  toMetres,
  toPaceSecPerKm,
  type DistanceUnit,
} from "@/lib/domain/units";
import {
  LIMITS,
  type CardioActivityInput,
  type Feel,
  type RunSegmentInput,
} from "@/lib/validation/activities";

export interface RunSegmentDraft {
  key: string;
  /** in distanceUnit, e.g. "2.0" */
  distance: string;
  /** "10:00", "10", etc.; bare numbers = minutes */
  duration: string;
  /** "5:00" (per km or mi depending on user's unit) */
  pace: string;
}

export interface CardioForm {
  id: string;
  type: "running" | "walking";
  /** Running template: regular | long | tempo (ignored for walking). */
  runKind: RunKind;
  date: string;
  startTime: string;
  /** "31:04", "45", "1:02:03"; bare numbers = minutes (optional override on tempo) */
  duration: string;
  /** in distanceUnit, e.g. "5.2" (optional override on tempo) */
  distance: string;
  avgHeartRate: string;
  feel: Feel | null;
  notes: string;
  templateId: string | null;
  /** Tempo run structured segments. */
  warmup: RunSegmentDraft;
  repeats: RunSegmentDraft[];
  cooldown: RunSegmentDraft;
}

export function newSegmentDraft(key: string): RunSegmentDraft {
  return { key, distance: "", duration: "", pace: "" };
}

export function newCardioForm(o: {
  id: string;
  type: "running" | "walking";
  runKind?: RunKind;
  date: string;
  startTime?: string;
}): CardioForm {
  return {
    id: o.id,
    type: o.type,
    runKind: o.type === "running" ? (o.runKind ?? "regular") : "regular",
    date: o.date,
    startTime: o.startTime ?? "",
    duration: "",
    distance: "",
    avgHeartRate: "",
    feel: null,
    notes: "",
    templateId: null,
    warmup: newSegmentDraft("warmup"),
    repeats: [newSegmentDraft("repeat-1")],
    cooldown: newSegmentDraft("cooldown"),
  };
}

/** Appends a new tempo repeat, copying the previous repeat's values for fast logging. */
export function addTempoRepeat(repeats: readonly RunSegmentDraft[], key: string): RunSegmentDraft[] {
  const prev = repeats.at(-1);
  return [
    ...repeats,
    prev
      ? { key, distance: prev.distance, duration: prev.duration, pace: prev.pace }
      : newSegmentDraft(key),
  ];
}

function segmentToDraft(
  seg: { distanceM: number | null; durationSec: number | null; paceSecPerKm: number | null },
  key: string,
  unit: DistanceUnit,
): RunSegmentDraft {
  const distance = seg.distanceM ? String(Math.round(fromMetres(seg.distanceM, unit) * 100) / 100) : "";
  const duration = seg.durationSec ? formatClock(seg.durationSec) : "";
  const pace =
    !seg.distanceM || !seg.durationSec
      ? seg.paceSecPerKm
        ? formatPaceValue(fromPaceSecPerKm(seg.paceSecPerKm, unit))
        : ""
      : "";
  return { key, distance, duration, pace };
}

export function activityToCardioForm(a: ActivityDetail, unit: DistanceUnit): CardioForm {
  const type = a.type === "walking" ? "walking" : "running";
  const runKind: RunKind = type === "running" ? (a.runKind ?? "regular") : "regular";
  const segs = a.runSegments ?? [];

  const warmupSeg = segs.find((s) => s.phase === "warmup");
  const repeatSegs = segs.filter((s) => s.phase === "work");
  const cooldownSeg = segs.find((s) => s.phase === "cooldown");

  const warmup = warmupSeg ? segmentToDraft(warmupSeg, warmupSeg.id, unit) : newSegmentDraft("warmup");
  const repeats = repeatSegs.length
    ? repeatSegs.map((s) => segmentToDraft(s, s.id, unit))
    : [newSegmentDraft("repeat-1")];
  const cooldown = cooldownSeg ? segmentToDraft(cooldownSeg, cooldownSeg.id, unit) : newSegmentDraft("cooldown");

  // For tempo runs whose stored total matches the sum of segments, leave the
  // override fields blank so editing a segment automatically updates totals.
  let duration = a.durationSec ? formatClock(a.durationSec) : "";
  let distance = a.distanceM ? String(Math.round(fromMetres(a.distanceM, unit) * 100) / 100) : "";
  if (type === "running" && runKind === "tempo" && segs.length > 0) {
    const segDurSum = segs.reduce((acc, s) => acc + (s.durationSec ?? 0), 0);
    const segDistSum = segs.reduce((acc, s) => acc + (s.distanceM ?? 0), 0);
    if (segDurSum > 0 && a.durationSec === segDurSum) duration = "";
    if ((segDistSum > 0 && a.distanceM === segDistSum) || (segDistSum === 0 && a.distanceM === null)) {
      distance = "";
    }
  }

  return {
    id: a.id,
    type,
    runKind,
    date: a.date,
    startTime: a.startTime ?? "",
    duration,
    distance,
    avgHeartRate: a.avgHeartRate ? String(a.avgHeartRate) : "",
    feel: a.feel,
    notes: a.notes ?? "",
    templateId: a.templateId,
    warmup,
    repeats,
    cooldown,
  };
}

/** The −/+ buttons: 0.1 steps, never below zero, no float noise. */
export function stepDistance(current: string, delta: number): string {
  const n = parseDecimal(current) ?? 0;
  const next = Math.max(0, Math.round((n + delta) * 10) / 10);
  return next === 0 ? "" : next.toFixed(1);
}

export interface ResolvedSegment {
  empty: boolean;
  distanceM: number | null;
  durationSec: number | null;
  /** Stored only when pace was entered without both distance & duration. */
  paceSecPerKm: number | null;
  /** Which 3rd field was derived from the other 2, if any. */
  derived: "distance" | "duration" | "pace" | null;
  /** Display hint for the derived 3rd field (e.g. "10:00", "2.00", "5:00"). */
  derivedDisplay: string | null;
  errors: Record<string, string>;
}

/**
 * Parses a single segment draft (distance, duration, pace in user's display
 * unit) and derives the missing 3rd metric whenever any 2 are supplied.
 */
export function resolveSegmentDraft(seg: RunSegmentDraft, unit: DistanceUnit): ResolvedSegment {
  const distText = seg.distance.trim();
  const durText = seg.duration.trim();
  const paceText = seg.pace.trim();

  if (!distText && !durText && !paceText) {
    return {
      empty: true,
      distanceM: null,
      durationSec: null,
      paceSecPerKm: null,
      derived: null,
      derivedDisplay: null,
      errors: {},
    };
  }

  const errors: Record<string, string> = {};

  let distanceVal: number | null = null;
  let distanceM: number | null = null;
  if (distText) {
    distanceVal = parseDecimal(distText);
    distanceM = distanceVal === null ? null : toMetres(distanceVal, unit);
    if (distanceM === null || distanceM < LIMITS.distanceM.min || distanceM > LIMITS.distanceM.max) {
      errors.distance = `Distance: up to ${unit === "km" ? "200 km" : "124 mi"}`;
      distanceM = null;
      distanceVal = null;
    }
  }

  let durationSec: number | null = null;
  if (durText) {
    durationSec = parseDuration(durText, "minutes");
    if (durationSec === null || durationSec > LIMITS.durationSec.max) {
      errors.duration = "Time: like 10:00 or 10";
      durationSec = null;
    }
  }

  let paceSecPerUnit: number | null = null;
  let paceSecPerKm: number | null = null;
  if (paceText) {
    paceSecPerUnit = parsePaceSeconds(paceText);
    paceSecPerKm = paceSecPerUnit === null ? null : toPaceSecPerKm(paceSecPerUnit, unit);
    if (
      paceSecPerKm === null ||
      paceSecPerKm < LIMITS.paceSecPerKm.min ||
      paceSecPerKm > LIMITS.paceSecPerKm.max
    ) {
      errors.pace = `Pace: like 5:00 /${unit}`;
      paceSecPerUnit = null;
      paceSecPerKm = null;
    }
  }

  let derived: ResolvedSegment["derived"] = null;
  let derivedDisplay: string | null = null;

  if (Object.keys(errors).length === 0) {
    if (distanceVal !== null && distanceM !== null && durationSec === null && paceSecPerUnit !== null) {
      // Distance + Pace → derive Duration
      const computedDur = Math.round(distanceVal * paceSecPerUnit);
      if (computedDur >= LIMITS.durationSec.min && computedDur <= LIMITS.durationSec.max) {
        durationSec = computedDur;
        paceSecPerKm = null;
        derived = "duration";
        derivedDisplay = formatClock(computedDur);
      } else {
        errors.duration = "Derived time is out of range";
      }
    } else if (durationSec !== null && distanceM === null && paceSecPerUnit !== null) {
      // Duration + Pace → derive Distance
      const computedDistUnit = durationSec / paceSecPerUnit;
      const computedDistM = toMetres(computedDistUnit, unit);
      if (computedDistM >= LIMITS.distanceM.min && computedDistM <= LIMITS.distanceM.max) {
        distanceM = computedDistM;
        paceSecPerKm = null;
        derived = "distance";
        derivedDisplay = formatDistance(computedDistM, unit);
      } else {
        errors.distance = "Derived distance is out of range";
      }
    } else if (distanceM !== null && durationSec !== null) {
      // Distance + Duration → derive Pace (and never persist redundant paceSecPerKm)
      const derivedPace = paceSecondsPer(durationSec, distanceM, unit);
      paceSecPerKm = null;
      if (derivedPace !== null && !paceText) {
        derived = "pace";
        derivedDisplay = formatPaceValue(derivedPace);
      }
    }
  }

  return {
    empty: false,
    distanceM,
    durationSec,
    paceSecPerKm,
    derived,
    derivedDisplay,
    errors,
  };
}

export interface TempoSummary {
  warmup: ResolvedSegment;
  repeats: ResolvedSegment[];
  cooldown: ResolvedSegment;
  segmentDistanceM: number | null;
  segmentDurationSec: number | null;
  /** Effective totals (manual override if typed, else segment sum). */
  totalDistanceM: number | null;
  totalDurationSec: number | null;
  filledRepeats: number;
}

export function summarizeTempoForm(f: CardioForm, unit: DistanceUnit): TempoSummary {
  const warmup = resolveSegmentDraft(f.warmup, unit);
  const repeats = f.repeats.map((r) => resolveSegmentDraft(r, unit));
  const cooldown = resolveSegmentDraft(f.cooldown, unit);

  const all = [warmup, ...repeats, cooldown].filter((s) => !s.empty);
  let distSum = 0;
  let hasDist = false;
  let durSum = 0;
  let hasDur = false;

  for (const s of all) {
    if (s.distanceM !== null) {
      distSum += s.distanceM;
      hasDist = true;
    }
    if (s.durationSec !== null) {
      durSum += s.durationSec;
      hasDur = true;
    }
  }

  const segmentDistanceM = hasDist ? distSum : null;
  const segmentDurationSec = hasDur ? durSum : null;

  const manualDistNum = f.distance.trim() ? parseDecimal(f.distance) : null;
  const manualDistM = manualDistNum === null ? null : toMetres(manualDistNum, unit);
  const manualDurSec = f.duration.trim() ? parseDuration(f.duration, "minutes") : null;

  return {
    warmup,
    repeats,
    cooldown,
    segmentDistanceM,
    segmentDurationSec,
    totalDistanceM: f.distance.trim() ? manualDistM : segmentDistanceM,
    totalDurationSec: f.duration.trim() ? manualDurSec : segmentDurationSec,
    filledRepeats: repeats.filter((r) => !r.empty).length,
  };
}

export type CardioResult =
  | { ok: true; payload: CardioActivityInput }
  | { ok: false; errors: Record<string, string> };

export function cardioFormToPayload(f: CardioForm, unit: DistanceUnit): CardioResult {
  const errors: Record<string, string> = {};
  const isTempo = f.type === "running" && f.runKind === "tempo";

  let durationSec: number | null = null;
  let distanceM: number | null = null;
  const runSegments: RunSegmentInput[] = [];

  if (isTempo) {
    const summary = summarizeTempoForm(f, unit);

    for (const [k, msg] of Object.entries(summary.warmup.errors)) {
      errors[`warmup.${k}`] = msg;
    }
    summary.repeats.forEach((r, i) => {
      for (const [k, msg] of Object.entries(r.errors)) {
        errors[`repeats.${i}.${k}`] = msg;
      }
    });
    for (const [k, msg] of Object.entries(summary.cooldown.errors)) {
      errors[`cooldown.${k}`] = msg;
    }

    if (summary.filledRepeats === 0) {
      errors.repeats = "Add at least one tempo repeat";
    }

    if (!summary.warmup.empty && Object.keys(summary.warmup.errors).length === 0) {
      runSegments.push({
        phase: "warmup",
        distanceM: summary.warmup.distanceM,
        durationSec: summary.warmup.durationSec,
        paceSecPerKm: summary.warmup.paceSecPerKm,
        notes: null,
      });
    }
    for (const r of summary.repeats) {
      if (!r.empty && Object.keys(r.errors).length === 0) {
        runSegments.push({
          phase: "work",
          distanceM: r.distanceM,
          durationSec: r.durationSec,
          paceSecPerKm: r.paceSecPerKm,
          notes: null,
        });
      }
    }
    if (!summary.cooldown.empty && Object.keys(summary.cooldown.errors).length === 0) {
      runSegments.push({
        phase: "cooldown",
        distanceM: summary.cooldown.distanceM,
        durationSec: summary.cooldown.durationSec,
        paceSecPerKm: summary.cooldown.paceSecPerKm,
        notes: null,
      });
    }

    // Total duration: manual override if typed, else sum of segment durations.
    if (f.duration.trim()) {
      durationSec = parseDuration(f.duration, "minutes");
      if (durationSec === null || durationSec > LIMITS.durationSec.max) {
        errors.durationSec = "Duration: like 31:04 or 1:02:03";
      }
    } else if (summary.segmentDurationSec !== null) {
      if (summary.segmentDurationSec > LIMITS.durationSec.max) {
        errors.durationSec = "Total duration is too long";
      } else {
        durationSec = summary.segmentDurationSec;
      }
    } else {
      errors.durationSec = "How long was it? Enter a total time or segment times.";
    }

    // Total distance: manual override if typed, else sum of segment distances.
    if (f.distance.trim()) {
      const d = parseDecimal(f.distance);
      distanceM = d === null ? null : toMetres(d, unit);
      if (distanceM === null || distanceM < LIMITS.distanceM.min || distanceM > LIMITS.distanceM.max) {
        errors.distanceM = `Distance: up to ${unit === "km" ? "200 km" : "124 mi"}`;
      }
    } else if (summary.segmentDistanceM !== null) {
      if (summary.segmentDistanceM > LIMITS.distanceM.max) {
        errors.distanceM = `Distance: up to ${unit === "km" ? "200 km" : "124 mi"}`;
      } else {
        distanceM = summary.segmentDistanceM;
      }
    }
  } else {
    durationSec = parseDuration(f.duration, "minutes");
    if (!f.duration.trim()) errors.durationSec = "How long was it?";
    else if (durationSec === null || durationSec > LIMITS.durationSec.max)
      errors.durationSec = "Duration: like 31:04 or 1:02:03";

    if (f.distance.trim()) {
      const d = parseDecimal(f.distance);
      distanceM = d === null ? null : toMetres(d, unit);
      if (distanceM === null || distanceM < LIMITS.distanceM.min || distanceM > LIMITS.distanceM.max)
        errors.distanceM = `Distance: up to ${unit === "km" ? "200 km" : "124 mi"}`;
    }
  }

  let avgHeartRate: number | null = null;
  if (f.avgHeartRate.trim()) {
    avgHeartRate = /^\d+$/.test(f.avgHeartRate.trim()) ? Number(f.avgHeartRate.trim()) : null;
    if (
      avgHeartRate === null ||
      avgHeartRate < LIMITS.avgHeartRate.min ||
      avgHeartRate > LIMITS.avgHeartRate.max
    )
      errors.avgHeartRate = `Heart rate: ${LIMITS.avgHeartRate.min}–${LIMITS.avgHeartRate.max} bpm`;
  }

  if (f.notes.length > LIMITS.notes) errors.notes = `Keep it under ${LIMITS.notes} characters`;

  if (Object.keys(errors).length) return { ok: false, errors };

  return {
    ok: true,
    payload: {
      id: f.id,
      type: f.type,
      date: f.date,
      startTime: f.startTime || null,
      durationSec: durationSec!,
      distanceM,
      avgHeartRate,
      feel: f.feel,
      notes: f.notes.trim() || null,
      templateId: f.templateId,
      runKind: f.type === "running" ? f.runKind : null,
      runSegments,
    },
  };
}
