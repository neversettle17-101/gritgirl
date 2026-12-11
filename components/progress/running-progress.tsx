import Link from "next/link";
import { BloodDrop } from "@/components/cycle/marks";
import { ProgressChart } from "@/components/progress/progress-chart";
import { Dashed } from "@/components/ui";
import { startOfWeek, type WeekStart } from "@/lib/domain/board";
import { weekLabel, weekTick } from "@/lib/domain/progress";
import { periodCaption, type PeriodWeeks } from "@/lib/domain/progress-periods";
import { formatRunKindMix, formatRunningChange, formatRunningDistance, type RunningWeek } from "@/lib/domain/running-progress";
import { formatDistance, formatMinutes, formatPace, type DistanceUnit } from "@/lib/domain/units";

export function RunningOverview({ weeks, unit }: { weeks: RunningWeek[]; unit: DistanceUnit }) {
  const last = weeks.at(-1);
  return (
    <section aria-label="Running progress" className="mt-4 bg-paper px-3.5 py-3 text-ink shadow-[0_12px_30px_rgba(0,0,0,0.25)]">
      <h2 className="text-[13px] font-extrabold">RUNNING</h2>
      {last ? (
        <Link href="/progress/running" aria-label="Progress for running" className="mt-2 flex items-center justify-between gap-3 hover:text-blue">
          <span>
            <strong className="block text-sm">{formatRunningDistance(last.distanceM, unit)}</strong>
            <span className="block text-[10px] text-muted">LATEST LOGGED WEEK · {last.runs} {last.runs === 1 ? "RUN" : "RUNS"}</span>
          </span>
          <span className="text-right text-[11px] font-extrabold">
            {last.distanceChangeM !== null ? formatRunningChange(last.distanceChangeM, unit) : "VIEW PROGRESS →"}
          </span>
        </Link>
      ) : (
        <>
          <p className="mt-1 text-xs leading-relaxed">No runs logged yet. Your weekly distance, time and pace will show up here.</p>
          <Link href="/log/run" className="mt-2 inline-block text-xs font-extrabold underline underline-offset-2">LOG A RUN</Link>
        </>
      )}
    </section>
  );
}

export function RunningProgress({ weeks, unit, today, weekStartsOn, periods }: {
  weeks: RunningWeek[];
  unit: DistanceUnit;
  today: string;
  weekStartsOn: WeekStart;
  periods: PeriodWeeks;
}) {
  const last = weeks.at(-1);
  if (!last) return <RunningOverview weeks={weeks} unit={unit} />;
  const thisWeekStart = startOfWeek(today, weekStartsOn);
  const caption = periodCaption(periods);
  const hasDistance = weeks.some((w) => w.distanceM !== null);
  const latestMix = formatRunKindMix(last.byKind);
  return (
    <>
      <section aria-label="Running summary" className="mt-4 bg-paper px-4 py-3.5 text-xs leading-[1.8] text-ink shadow-[0_12px_30px_rgba(0,0,0,0.25)]">
        <p className="mb-1 text-[10px] font-extrabold text-muted">LATEST LOGGED WEEK · {weekLabel(last.weekStart, last.weekEnd, thisWeekStart)}</p>
        <div className="flex justify-between gap-3"><span>RECORDED DISTANCE</span><strong>{formatRunningDistance(last.distanceM, unit)}</strong></div>
        <div className="flex justify-between gap-3"><span>RUNNING TIME</span><strong>{formatMinutes(last.totalSec)}</strong></div>
        <div className="flex justify-between gap-3"><span>AVERAGE PACE</span><strong>{formatPace(last.paceDurationSec, last.paceDistanceM, unit)}</strong></div>
        <div className="flex justify-between gap-3"><span>RUNS</span><strong>{last.runs}</strong></div>
        {latestMix ? <div className="flex justify-between gap-3"><span>RUN TYPES</span><strong>{latestMix}</strong></div> : null}
        {last.distanceChangeM !== null ? <>
          <Dashed className="my-2" />
          <div className="flex justify-between gap-3 font-extrabold"><span>VS PREVIOUS LOGGED WEEK</span><span>{formatRunningChange(last.distanceChangeM, unit)}</span></div>
        </> : null}
      </section>
      {weeks.length < 2 ? (
        <p role="status" className="mt-4 border-2 border-dashed border-paper/70 p-3 text-xs leading-relaxed text-white">
          One week on the books. <strong>Log a run next week to see progress.</strong>
        </p>
      ) : (
        <div className="mt-4 bg-paper px-3 pt-3 pb-2 text-ink shadow-[0_12px_30px_rgba(0,0,0,0.25)]">
          <ProgressChart
            points={weeks.map((w) => ({ label: weekTick(w.weekStart),
              primary: hasDistance ? (w.distanceM === null ? null : Number(formatDistance(w.distanceM, unit))) : Number((w.totalSec / 60).toFixed(1)),
              secondary: hasDistance ? Number((w.totalSec / 60).toFixed(1)) : w.runs,
              period: periods.has(w.weekStart) }))}
            primaryTitle={hasDistance ? `RECORDED DISTANCE (${unit.toUpperCase()})` : "RUNNING TIME (MIN)"}
            secondaryTitle={hasDistance ? "RUNNING TIME (MIN)" : "RUNS"}
            summary={`Running over ${weeks.length} logged weeks. Latest: ${formatRunningDistance(last.distanceM, unit)}, ${formatMinutes(last.totalSec)}, ${last.runs} runs.${caption ? " Weeks with a run on a period day are circled." : ""}`}
          />
          {caption ? <p className="mt-2 border-t-2 border-dashed border-ink pt-2 text-[10px] font-extrabold text-blood">{caption} · CIRCLED ABOVE</p> : null}
        </div>
      )}
      <div className="mt-4 bg-paper px-3 py-3 text-ink shadow-[0_12px_30px_rgba(0,0,0,0.25)]">
        <table aria-label="Running week by week" className="w-full table-fixed border-collapse text-[11px]">
          <thead><tr className="border-b-2 border-dashed border-ink text-left text-[10px] text-muted">
            <th scope="col" className="w-[36%] pb-1">WEEK</th><th scope="col" className="pb-1">DISTANCE</th><th scope="col" className="pb-1 text-right">PACE</th>
          </tr></thead>
          <tbody>{[...weeks].reverse().map((w) => {
            const mix = formatRunKindMix(w.byKind);
            return <tr key={w.weekStart} className="border-b border-dotted border-rule align-top">
            <th scope="row" className="py-2 pr-1 text-left font-normal">
              <span className="flex items-center gap-1 font-extrabold">{weekLabel(w.weekStart, w.weekEnd, thisWeekStart)}{periods.has(w.weekStart) ? <><BloodDrop width={8} /><span className="sr-only">(period day)</span></> : null}</span>
              <span className="block text-[10px] text-muted">{w.runs} {w.runs === 1 ? "RUN" : "RUNS"} · {formatMinutes(w.totalSec)}</span>
              {mix ? <span className="block text-[10px] font-extrabold text-ink">{mix}</span> : null}
            </th>
            <td className="py-2 pr-1"><strong className="block">{formatRunningDistance(w.distanceM, unit)}</strong>
              {w.distanceChangeM !== null ? <span className="block text-[10px]">{formatRunningChange(w.distanceChangeM, unit)}</span> : null}
              {w.missingDistances ? <span className="block text-[10px] text-muted">{w.missingDistances} WITHOUT DISTANCE</span> : null}
            </td>
            <td className="py-2 text-right font-extrabold">{formatPace(w.paceDurationSec, w.paceDistanceM, unit)}</td>
          </tr>; })}</tbody>
        </table>
        <p className="mt-2 text-[10px] leading-relaxed text-muted">Only logged weeks are shown. Distance change compares fully measured weeks with the previous logged week. Pace = total time ÷ total distance for runs with both recorded; runs without distance still count toward running time.</p>
      </div>
      <Link href="/log/run" className="mt-4 flex h-[54px] items-center justify-center bg-ink text-sm font-extrabold tracking-[0.04em] text-white">LOG A RUN</Link>
    </>
  );
}
