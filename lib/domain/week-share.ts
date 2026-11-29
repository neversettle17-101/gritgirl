/**
 * The shareable weekly statement: what the share image and the "Copy summary"
 * text show for one week.
 *
 * Pure functions. The shape is an explicit allowlist built field by field from
 * the week's board and activities, so nothing else the board may carry ever
 * reaches a shared image or text: no notes, no feel, no heart rate, no ids,
 * and never cycle or period data (§11), even if a future board payload adds it.
 */
import { TYPE_LABEL, type ActivityDetail, type ActivityType } from "./activity-types";
import type { Board, ByType } from "./board";
import { formatSpan, weekdayShort } from "./dates";
import { formatClock, formatDistance, formatPace, formatSetTime, fromKg, type Units } from "./units";

export const SHARE_TOP_LIMIT = 3;
export const SHARE_CAPTION_MAX = 200;

export type ShareDayState = "active" | "rest" | "upcoming";

export interface ShareDay {
  date: string;
  /** "MON" */
  label: string;
  minutes: number;
  minutesByType: ByType;
  /** "RUN + STRENGTH", "REST DAY" or "NOT YET" */
  items: string;
  state: ShareDayState;
}

export interface ShareLine {
  name: string;
  detail: string;
}

export interface WeekShare {
  start: string;
  end: string;
  /** "23 – 29 NOV 2026" */
  span: string;
  sessions: number;
  runs: number;
  walks: number;
  strength: number;
  minutes: number;
  activeDays: number;
  units: Units;
  /** distances in the user's unit, 2 decimals */
  distance: { running: string; walking: string; total: string };
  /** strength volume in the user's weight unit, whole numbers with separators: "4,250" */
  volume: string;
  days: ShareDay[];
  streak: { current: number; longest: number };
  /** heaviest set per exercise, best first */
  topLifts: ShareLine[];
  /** longest runs (then walks), best first */
  topCardio: ShareLine[];
}

export interface WeekShareInput {
  board: Pick<Board, "range" | "today" | "days" | "totals" | "streaks">;
  /** the week's activities in full (strength exercises → sets) */
  activities: ActivityDetail[];
  units: Units;
}

const groupNumber = (n: number) => Math.round(n).toLocaleString("en-US");

/** "23 – 29 NOV 2026" (the year of the week's last day). */
export function shareSpan(start: string, end: string): string {
  return `${formatSpan(start, end)} ${end.slice(0, 4)}`;
}

export function shareDays(board: WeekShareInput["board"]): ShareDay[] {
  return board.days
    .filter((d) => d.inPeriod)
    .map((d) => {
      const state: ShareDayState = d.activities.length ? "active" : d.date >= board.today ? "upcoming" : "rest";
      const items =
        state === "active"
          ? [...new Set(d.activities.map((a) => TYPE_LABEL[a.type]))].join(" + ")
          : state === "rest"
            ? "REST DAY"
            : "NOT YET";
      return {
        date: d.date,
        label: weekdayShort(d.date),
        minutes: d.minutes,
        minutesByType: { running: d.minutesByType.running, walking: d.minutesByType.walking, strength: d.minutesByType.strength },
        items,
        state,
      };
    });
}

interface LiftBest {
  name: string;
  weightKg: number | null;
  reps: number | null;
  timeSec: number | null;
  sets: number;
}

/**
 * Per exercise across the week: the heaviest weighted set (ties → more reps).
 * Bodyweight exercises show their best reps, timed ones their longest hold.
 * Weighted lifts rank first by weight; the rest by how many sets were done.
 */
export function topLifts(activities: ActivityDetail[], units: Units, limit = SHARE_TOP_LIMIT): ShareLine[] {
  const best = new Map<string, LiftBest>();
  for (const a of activities) {
    if (a.type !== "strength") continue;
    for (const ex of a.exercises) {
      const b = best.get(ex.exercise.id) ?? { name: ex.exercise.name, weightKg: null, reps: null, timeSec: null, sets: 0 };
      for (const s of ex.sets) {
        b.sets += 1;
        if (s.weightKg && s.reps) {
          if (b.weightKg === null || s.weightKg > b.weightKg || (s.weightKg === b.weightKg && s.reps > (b.reps ?? 0))) {
            b.weightKg = s.weightKg;
            b.reps = s.reps;
          }
        } else if (b.weightKg === null && s.reps && s.reps > (b.reps ?? 0)) {
          b.reps = s.reps;
        }
        if (s.durationSec && s.durationSec > (b.timeSec ?? 0)) b.timeSec = s.durationSec;
      }
      best.set(ex.exercise.id, b);
    }
  }
  return [...best.values()]
    .filter((b) => b.sets > 0)
    .sort((x, y) => {
      if (x.weightKg !== null || y.weightKg !== null) {
        if (x.weightKg === null) return 1;
        if (y.weightKg === null) return -1;
        if (x.weightKg !== y.weightKg) return y.weightKg - x.weightKg;
        return (y.reps ?? 0) - (x.reps ?? 0);
      }
      return y.sets - x.sets || x.name.localeCompare(y.name);
    })
    .slice(0, limit)
    .map((b) => {
      const unit = units.weight.toUpperCase();
      let detail: string;
      if (b.weightKg !== null) detail = `${fromKg(b.weightKg, units.weight)} ${unit} × ${b.reps}`;
      else if (b.reps) detail = `BW × ${b.reps}`;
      else if (b.timeSec) detail = `${formatSetTime(b.timeSec)} HOLD`;
      else detail = `${b.sets} ${b.sets === 1 ? "SET" : "SETS"}`;
      return { name: b.name.toUpperCase(), detail };
    });
}

const CARDIO_RANK: Record<ActivityType, number> = { running: 0, walking: 1, strength: 2 };

/** Runs first (then walks), longest distance first, each "7.31 KM · 41:00 · 5:37 /KM". */
export function topCardio(activities: ActivityDetail[], units: Units, limit = SHARE_TOP_LIMIT): ShareLine[] {
  const unit = units.distance;
  return activities
    .filter((a) => a.type !== "strength" && (a.distanceM || a.durationSec))
    .sort(
      (x, y) =>
        CARDIO_RANK[x.type] - CARDIO_RANK[y.type] ||
        (y.distanceM ?? 0) - (x.distanceM ?? 0) ||
        (y.durationSec ?? 0) - (x.durationSec ?? 0) ||
        (x.date < y.date ? -1 : x.date > y.date ? 1 : 0),
    )
    .slice(0, limit)
    .map((a) => {
      const parts: string[] = [];
      if (a.distanceM) parts.push(`${formatDistance(a.distanceM, unit)} ${unit.toUpperCase()}`);
      if (a.durationSec) parts.push(formatClock(a.durationSec));
      const pace = formatPace(a.durationSec, a.distanceM, unit);
      if (pace !== "—") parts.push(pace.toUpperCase());
      return { name: `${weekdayShort(a.date)} ${TYPE_LABEL[a.type]}`, detail: parts.join(" · ") };
    });
}

export function buildWeekShare({ board, activities, units }: WeekShareInput): WeekShare {
  const { range, totals, streaks } = board;
  const inWeek = activities.filter((a) => a.date >= range.start && a.date <= range.end);
  const unit = units.distance;
  return {
    start: range.start,
    end: range.end,
    span: shareSpan(range.start, range.end),
    sessions: totals.workouts,
    runs: totals.runs,
    walks: totals.walks,
    strength: totals.strength,
    minutes: totals.minutes,
    activeDays: totals.activeDays,
    units: { distance: units.distance, weight: units.weight },
    distance: {
      running: formatDistance(totals.distanceM.running, unit),
      walking: formatDistance(totals.distanceM.walking, unit),
      total: formatDistance(totals.distanceM.running + totals.distanceM.walking, unit),
    },
    volume: groupNumber(fromKg(totals.volumeKg, units.weight)),
    days: shareDays(board),
    streak: { current: streaks.current, longest: streaks.longest },
    topLifts: topLifts(inWeek, units),
    topCardio: topCardio(inWeek, units),
  };
}

/** Trims and caps the optional caption a person adds before sharing. */
export function cleanCaption(caption: string | null | undefined): string {
  return (caption ?? "").replace(/\s+/g, " ").trim().slice(0, SHARE_CAPTION_MAX);
}

const plural = (n: number, one: string, many = `${one}S`) => `${n} ${n === 1 ? one : many}`;

/** The session mix: "3 RUNS · 1 WALK · 2 STRENGTH". */
export function sessionMix(s: Pick<WeekShare, "runs" | "walks" | "strength">): string {
  const parts: string[] = [];
  if (s.runs) parts.push(plural(s.runs, "RUN"));
  if (s.walks) parts.push(plural(s.walks, "WALK"));
  if (s.strength) parts.push(`${s.strength} STRENGTH`);
  return parts.join(" · ");
}

/** The plain-text weekly statement for "Copy summary" and the share sheet. */
export function weekShareText(s: WeekShare, caption?: string): string {
  const d = s.units.distance.toUpperCase();
  const w = s.units.weight.toUpperCase();
  const lines: string[] = ["GRIT GIRL · WEEKLY STATEMENT", s.span, ""];
  const mix = sessionMix(s);
  lines.push(`SESSIONS ${s.sessions}${mix ? ` (${mix})` : ""}`);
  lines.push(`TOTAL ${s.minutes} MIN · ACTIVE DAYS ${s.activeDays}/7`);
  lines.push(`DISTANCE ${s.distance.total} ${d} (RUN ${s.distance.running} · WALK ${s.distance.walking})`);
  lines.push(`STRENGTH VOLUME ${s.volume} ${w}`);
  lines.push(`STREAK ${plural(s.streak.current, "DAY")}`);
  lines.push("");
  for (const day of s.days) {
    lines.push(`${day.label}  ${day.items}${day.state === "active" ? ` · ${day.minutes} MIN` : ""}`);
  }
  if (s.topLifts.length) {
    lines.push("", "TOP LIFTS");
    for (const l of s.topLifts) lines.push(`${l.name} · ${l.detail}`);
  }
  if (s.topCardio.length) {
    lines.push("", cardioHeading(s.topCardio));
    for (const l of s.topCardio) lines.push(`${l.name} · ${l.detail}`);
  }
  return withCaption(lines.join("\n"), caption);
}

/** The summary with the person's caption (if any) on top. */
export function withCaption(summary: string, caption?: string | null): string {
  const cap = cleanCaption(caption);
  return cap ? `${cap}\n\n${summary}` : summary;
}

/** "TOP RUNS", "TOP WALKS" or "TOP RUNS & WALKS", from what the list holds. */
export function cardioHeading(lines: ShareLine[]): string {
  const runs = lines.some((l) => l.name.endsWith(TYPE_LABEL.running));
  const walks = lines.some((l) => l.name.endsWith(TYPE_LABEL.walking));
  return runs && walks ? "TOP RUNS & WALKS" : walks ? "TOP WALKS" : "TOP RUNS";
}

/** "grit-girl-week-2026-11-23.png" */
export function shareFilename(start: string): string {
  return `grit-girl-week-${start}.png`;
}
