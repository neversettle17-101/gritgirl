import { RUN_KIND_SHORT, type ActivityDetail, type RunKind } from "@/lib/domain/activity-types";
import { startOfWeek, type WeekStart } from "@/lib/domain/board";
import { addDays } from "@/lib/domain/dates";
import { formatDistance, type DistanceUnit } from "@/lib/domain/units";

export type ProgressRun = Pick<ActivityDetail, "id" | "date" | "durationSec" | "distanceM"> & {
  runKind?: RunKind | null;
};

export interface RunningWeek {
  weekStart: string;
  weekEnd: string;
  runs: number;
  /** Count of runs by template kind for this week. */
  byKind: Record<RunKind, number>;
  totalSec: number;
  /** Sum of recorded distances; null if none were recorded (not zero). */
  distanceM: number | null;
  missingDistances: number;
  /** Pace uses only runs with both a positive duration and distance. */
  paceDurationSec: number;
  paceDistanceM: number;
  distanceChangeM: number | null;
}

/** Logged weeks only, oldest first. Dates are already local calendar dates. */
export function buildRunningProgress(runs: readonly ProgressRun[], weekStartsOn: WeekStart): RunningWeek[] {
  const buckets = new Map<string, RunningWeek>();
  for (const run of runs) {
    const weekStart = startOfWeek(run.date, weekStartsOn);
    let week = buckets.get(weekStart);
    if (!week) {
      week = { weekStart, weekEnd: addDays(weekStart, 6), runs: 0,
        byKind: { regular: 0, long: 0, tempo: 0 },
        totalSec: 0, distanceM: null,
        missingDistances: 0, paceDurationSec: 0, paceDistanceM: 0, distanceChangeM: null };
      buckets.set(weekStart, week);
    }
    week.runs++;
    week.byKind[run.runKind ?? "regular"]++;
    week.totalSec += run.durationSec ?? 0;
    if (run.distanceM !== null && run.distanceM > 0) {
      week.distanceM = (week.distanceM ?? 0) + run.distanceM;
      if (run.durationSec !== null && run.durationSec > 0) {
        week.paceDistanceM += run.distanceM;
        week.paceDurationSec += run.durationSec;
      }
    } else {
      week.missingDistances++;
    }
  }
  const weeks = [...buckets.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  weeks.forEach((week, i) => {
    const prev = weeks[i - 1];
    // Partial weeks cannot fairly be compared with fully measured weeks.
    if (prev && !week.missingDistances && !prev.missingDistances && week.distanceM !== null && prev.distanceM !== null) {
      week.distanceChangeM = week.distanceM - prev.distanceM;
    }
  });
  return weeks;
}

export function formatRunningDistance(distanceM: number | null, unit: DistanceUnit): string {
  return distanceM === null ? "—" : `${formatDistance(distanceM, unit)} ${unit.toUpperCase()}`;
}

export function formatRunningChange(delta: number, unit: DistanceUnit): string {
  return `${delta > 0 ? "+" : delta < 0 ? "−" : "±"}${formatDistance(Math.abs(delta), unit)} ${unit.toUpperCase()}`;
}

/**
 * Compact run-template mix for a week, e.g. "1 RUN · 1 LONG · 1 TEMPO".
 * Returns null when every run is a regular run so simple weeks stay uncluttered.
 */
export function formatRunKindMix(byKind: Record<RunKind, number>): string | null {
  if (byKind.long === 0 && byKind.tempo === 0) return null;
  const parts: string[] = [];
  for (const kind of ["regular", "long", "tempo"] as const) {
    if (byKind[kind] > 0) parts.push(`${byKind[kind]} ${RUN_KIND_SHORT[kind]}`);
  }
  return parts.length ? parts.join(" · ") : null;
}
