import type { Tracking } from "./activity-types";
import { addMonths } from "./board";
import { formatReceiptDate } from "./dates";
import { progressKind, type ExerciseHistory, type ProgressKind, type ProgressSession, type ProgressSet } from "./progress";
import { formatSetTime, fromKg, type WeightUnit } from "./units";

export interface Performance {
  kind: ProgressKind;
  set: ProgressSet;
}

export type HistoryRange = "all" | "month" | "quarter";

/** Rolling calendar months, ending on the user's local today. */
export function sessionsInRange(sessions: readonly ProgressSession[], range: HistoryRange, today: string): ProgressSession[] {
  if (range === "all") return [...sessions];
  const from = addMonths(today, range === "month" ? -1 : -3);
  return sessions.filter((s) => s.date >= from && s.date <= today);
}

/** Every recorded dimension is available, even when it was logged on another set. */
export function sessionMeasures(session: ProgressSession) {
  const max = (field: keyof ProgressSet) => {
    const values = session.sets.map((s) => s[field]).filter((n): n is number => recorded(n));
    return values.length ? Math.max(...values) : null;
  };
  const weighted = session.sets.filter((s) => recorded(s.weightKg) && s.weightKg > 0);
  return {
    weight: weighted.length ? Math.max(...weighted.map((s) => s.weightKg!)) : null,
    reps: max("reps"),
    time: max("durationSec"),
  };
}

const recorded = (n: number | null): n is number => n !== null && Number.isFinite(n) && n >= 0;

/** Pick a real set, never combine the weight of one set with the reps of another. */
export function sessionPerformance(session: ProgressSession, tracking: Tracking): Performance | null {
  const kind = tracking === "time" && session.sets.some((s) => recorded(s.durationSec))
    ? "timed" : progressKind(tracking, [session]);
  const value = (s: ProgressSet) => kind === "weighted" ? s.weightKg : kind === "timed" ? s.durationSec : s.reps;
  const sets = session.sets.filter((s) => recorded(value(s)) && (kind !== "weighted" || s.weightKg! > 0));
  const set = sets.reduce<ProgressSet | null>((best, s) => {
    if (!best || value(s)! > value(best)!) return s;
    if (value(s) === value(best) && kind === "weighted" && (s.reps ?? -1) > (best.reps ?? -1)) return s;
    return best;
  }, null);
  return set ? { kind, set } : null;
}

export function buildExerciseGrowth(history: ExerciseHistory) {
  // Stable sort preserves the RPC's start-time / creation-time order on the same day.
  const sessions = [...history.sessions].sort((a, b) => a.date.localeCompare(b.date));
  const first = sessions[0] ?? null;
  const latest = sessions.at(-1) ?? null;
  return {
    ...history,
    sessions,
    first,
    latest,
    start: first ? sessionPerformance(first, history.tracking) : null,
    current: latest ? sessionPerformance(latest, history.tracking) : null,
  };
}

export type ExerciseGrowth = ReturnType<typeof buildExerciseGrowth>;

export function performanceText(p: Performance | null, unit: WeightUnit): string {
  if (!p) return "Not recorded";
  const { kind, set } = p;
  if (kind === "timed") return formatSetTime(set.durationSec!);
  if (kind === "bodyweight") return `${set.reps} reps`;
  return `${fromKg(set.weightKg!, unit)} ${unit.toUpperCase()}${set.reps !== null ? ` × ${set.reps}` : " · reps not recorded"}`;
}

/** The graph's reps and label come from the same real set, including at an unchanged load. */
export function setChartPoint(session: ProgressSession, tracking: Tracking, unit: WeightUnit) {
  const performance = sessionPerformance(session, tracking);
  if (performance?.kind !== "weighted" || performance.set.reps === null) {
    return { primary: null, annotation: undefined };
  }
  return { primary: performance.set.reps, annotation: performanceText(performance, unit) };
}

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n)}`;

/** Independent deltas; a heavier weight with fewer reps gets no automatic up/down verdict. */
export function growthText(g: ExerciseGrowth, unit: WeightUnit): string {
  if (g.sessions.length < 2) return "Your starting point · log it again to see growth";
  if (!g.start || !g.current) return "Add measurements to compare these workouts";
  if (g.start.kind !== g.current.kind) return "Tracking changed · compare the recorded sets";
  const a = g.start.set;
  const b = g.current.set;
  if (g.start.kind === "timed") return `${signed(b.durationSec! - a.durationSec!)} seconds`;
  if (g.start.kind === "bodyweight") return `${signed(b.reps! - a.reps!)} reps`;
  const weightChange = Math.round((fromKg(b.weightKg!, unit) - fromKg(a.weightKg!, unit)) * 100) / 100;
  return `${signed(weightChange)} ${unit.toUpperCase()}${a.reps !== null && b.reps !== null ? ` · ${signed(b.reps - a.reps)} reps` : " · reps not comparable"}`;
}

export function performanceBasis(tracking: Tracking): string {
  return tracking === "time" ? "Longest hold in each workout" : "Heaviest set with its reps, or best reps for bodyweight";
}

export const growthDate = (date: string) => `${formatReceiptDate(date).slice(4)} ${date.slice(0, 4)}`;
