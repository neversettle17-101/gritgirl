/**
 * Pure formatting and labelling helpers for structured run segments
 * (tempo warm-up / repeats / cool-down, extensible to future intervals).
 */
import type { RunKind, RunSegmentDetail } from "@/lib/domain/activity-types";
import {
  formatClock,
  formatDistance,
  formatPace,
  formatPaceFromSecPerKm,
  type DistanceUnit,
} from "@/lib/domain/units";

export interface LabelledRunSegment {
  segment: RunSegmentDetail;
  label: string;
}

/**
 * Turns ordered run segments into human-readable labels for receipts and ledgers.
 * Warm-up / cool-down omit numbers when there is only one; work / recovery
 * segments are numbered in order ("REPEAT 1", "REPEAT 2", …).
 */
export function labelRunSegments(
  segments: readonly RunSegmentDetail[],
  runKind: RunKind | null = "tempo",
): LabelledRunSegment[] {
  const counts = { warmup: 0, work: 0, recovery: 0, cooldown: 0 };
  for (const s of segments) counts[s.phase]++;

  const seen = { warmup: 0, work: 0, recovery: 0, cooldown: 0 };
  const workWord = runKind === "tempo" ? "REPEAT" : "WORK";

  return segments.map((segment) => {
    seen[segment.phase]++;
    const n = seen[segment.phase];
    let label: string;
    switch (segment.phase) {
      case "warmup":
        label = counts.warmup > 1 ? `WARM-UP ${n}` : "WARM-UP";
        break;
      case "work":
        label = `${workWord} ${n}`;
        break;
      case "recovery":
        label = counts.recovery > 1 ? `RECOVERY ${n}` : "RECOVERY";
        break;
      case "cooldown":
        label = counts.cooldown > 1 ? `COOL-DOWN ${n}` : "COOL-DOWN";
        break;
    }
    return { segment, label };
  });
}

/** Formats one segment's metrics for receipts: "2.00 KM · 10:00 · 5:00 /KM". */
export function formatSegmentMetrics(
  seg: Pick<RunSegmentDetail, "distanceM" | "durationSec" | "paceSecPerKm">,
  unit: DistanceUnit,
): string {
  const parts: string[] = [];
  if (seg.distanceM) {
    parts.push(`${formatDistance(seg.distanceM, unit)} ${unit.toUpperCase()}`);
  }
  if (seg.durationSec) {
    parts.push(formatClock(seg.durationSec));
  }
  if (seg.distanceM && seg.durationSec) {
    parts.push(formatPace(seg.durationSec, seg.distanceM, unit).toUpperCase());
  } else if (seg.paceSecPerKm) {
    parts.push(formatPaceFromSecPerKm(seg.paceSecPerKm, unit).toUpperCase());
  }
  return parts.join(" · ") || "—";
}
