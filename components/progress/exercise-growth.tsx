"use client";

import Link from "next/link";
import { useState } from "react";
import { BloodDrop } from "@/components/cycle/marks";
import { MetricSwitcher, type MetricPanel } from "./metric-switcher";
import { buildExerciseGrowth, growthDate, growthText, performanceBasis, performanceText, sessionMeasures, sessionsInRange, setChartPoint, type ExerciseGrowth, type HistoryRange } from "@/lib/domain/exercise-growth";
import { formatPeriodDates } from "@/lib/domain/progress-periods";
import type { ExerciseHistory } from "@/lib/domain/progress";
import { formatSetTime, fromKg, type WeightUnit } from "@/lib/domain/units";

export function GrowthComparison({ growth, unit }: { growth: ExerciseGrowth; unit: WeightUnit }) {
  return (
    <div data-testid="growth-comparison">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-3">
        <div>
          <p className="text-[10px] font-extrabold tracking-wider text-muted">STARTED</p>
          <p className="mt-1 text-sm font-extrabold" data-testid="starting-performance">{performanceText(growth.start, unit)}</p>
          <p className="mt-1 text-[10px] text-muted">{growth.first ? growthDate(growth.first.date) : "—"}</p>
        </div>
        <span aria-hidden="true" className="text-xl text-muted">→</span>
        <div className="text-right">
          <p className="text-[10px] font-extrabold tracking-wider text-muted">LATEST</p>
          <p className="mt-1 text-sm font-extrabold" data-testid="latest-performance">{performanceText(growth.current, unit)}</p>
          <p className="mt-1 text-[10px] text-muted">{growth.latest ? growthDate(growth.latest.date) : "—"}</p>
        </div>
      </div>
      <div className="border-t border-dashed border-rule pt-2.5">
        <p className="text-[9px] font-extrabold tracking-wider text-muted">SINCE YOUR FIRST WORKOUT</p>
        <p className="mt-1 text-xs font-extrabold" data-testid="exercise-growth">{growthText(growth, unit)}</p>
      </div>
    </div>
  );
}

export function ExerciseGrowthList({ histories, unit, periodDates = [] }: { histories: ExerciseHistory[]; unit: WeightUnit; periodDates?: string[] }) {
  return (
    <ul aria-label="Exercises" className="mt-3 flex flex-col gap-4">
      {histories.map((history) => {
        const growth = buildExerciseGrowth(history);
        const period = growth.latest && periodDates.includes(growth.latest.date);
        return (
          <li key={history.exerciseId} className="bg-paper text-ink shadow-[0_12px_30px_rgba(0,0,0,0.18)]">
            <Link href={`/progress/${history.exerciseId}`} aria-label={`Progress for ${history.name}`} className="block p-4 hover:bg-yellow/20 focus-visible:outline-4 focus-visible:outline-yellow">
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 text-base font-extrabold break-words uppercase">{history.name}</h3>
                {period ? <span data-testid="period-session"><BloodDrop width={12} /><span className="sr-only">Period day in latest workout</span></span> : null}
              </div>
              <GrowthComparison growth={growth} unit={unit} />
              <p className="mt-3 text-[10px] font-extrabold tracking-wider text-blue">VIEW HISTORY <span aria-hidden="true">↗</span></p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function ExerciseGrowthDetail({ history, unit, today, periodDates = [] }: { history: ExerciseHistory; unit: WeightUnit; today: string; periodDates?: string[] }) {
  const [range, setRange] = useState<HistoryRange>("all");
  const growth = buildExerciseGrowth(history);
  const sessions = sessionsInRange(growth.sessions, range, today);
  const measures = sessions.map(sessionMeasures);
  const sets = sessions.map((s) => setChartPoint(s, history.tracking, unit));
  const ranges = [{ key: "all", label: "Since started" }, { key: "month", label: "1 month" }, { key: "quarter", label: "3 months" }] as const;
  const definitions = [
    { key: "sets", tab: "PERFORMANCE", title: "REPS IN HEAVIEST SET · WEIGHT AT EACH POINT", value: (i: number) => sets[i]!.primary },
    { key: "weight", tab: "WEIGHT", title: `HEAVIEST SET (${unit.toUpperCase()})`, value: (i: number) => measures[i]!.weight === null ? null : fromKg(measures[i]!.weight!, unit) },
    { key: "reps", tab: "REPS", title: "BEST SET (REPS)", value: (i: number) => measures[i]!.reps },
    { key: "time", tab: "TIME", title: "LONGEST SET (SECONDS)", value: (i: number) => measures[i]!.time },
  ];
  const hits = [...new Set(sessions.filter((s) => periodDates.includes(s.date)).map((s) => s.date))];
  const panels: MetricPanel[] = definitions.filter((d) => sessions.some((_, i) => d.value(i) !== null)).map((d) => ({
    key: d.key, tab: d.tab, primaryTitle: d.title, secondaryTitle: null,
    points: sessions.map((s, i) => ({ label: growthDate(s.date), primary: d.value(i), annotation: d.key === "sets" ? sets[i]!.annotation : undefined, period: periodDates.includes(s.date) && d.value(i) !== null })),
    summary: `${history.name}: ${d.tab.toLowerCase()} across ${sessions.length} workouts. Exact sets are in workout history below.${hits.length ? " Period-day workouts are circled." : ""}`,
    change: null, sinceLabel: null, overall: null,
  }));
  const initial = growth.current?.kind === "timed" ? "time" : panels.some((p) => p.key === "sets") ? "sets" : growth.current?.kind === "weighted" ? "weight" : "reps";
  return (
    <>
      <section aria-label="Growth since your first workout" className="mt-5 bg-paper p-4 text-ink shadow-[0_12px_30px_rgba(0,0,0,0.18)]">
        <GrowthComparison growth={growth} unit={unit} />
        <p className="mt-3 text-[10px] leading-relaxed text-muted">{performanceBasis(history.tracking)}. Changes in weight and reps are shown separately.</p>
      </section>
      <h2 className="mt-6 text-xs font-extrabold tracking-wider text-white">PERFORMANCE HISTORY</h2>
      <div role="group" aria-label="History range" className="mt-3 flex gap-1">
        {ranges.map((r) => <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => setRange(r.key)} className={`min-h-10 flex-1 px-2 text-[11px] font-extrabold ${range === r.key ? "bg-paper text-ink" : "bg-ink/30 text-white hover:bg-ink"}`}>{r.label}</button>)}
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-white/85">One point per workout. Growth above always compares your first and latest workout.</p>
      {panels.some((p) => p.key === "sets") ? <p className="mt-1 text-[10px] leading-relaxed text-white/85">Performance pairs weight and reps from the same set. More reps at the same weight move the line up.</p> : null}
      {panels.length ? <MetricSwitcher panels={panels} initial={initial} showChanges={false} footer={hits.length ? (
        <div data-testid="period-notes" className="mt-2 border-t border-dashed border-rule pt-2 text-[10px] leading-relaxed text-blood-ink">
          <p className="font-extrabold text-blood">BLOOD BANK DOWN · {formatPeriodDates(hits)}</p>
          <p className="mt-1">Circled workouts fell on a logged period day. Your recorded performance stays visible for context.</p>
        </div>
      ) : undefined} /> : <p role="status" className="mt-3 bg-paper p-4 text-xs">{sessions.length ? "Add reps, weight, or hold time to see your chart." : "No workouts in this range. Choose Since started to see your full history."}</p>}
      <section aria-label="Workout history" className="mt-5 bg-paper p-4 text-ink">
        <h2 className="border-b-2 border-dashed border-ink pb-2 text-xs font-extrabold tracking-wider">WORKOUT HISTORY</h2>
        <p className="mt-2 text-[10px] text-muted">Latest first · every recorded set</p>
        <ol className="mt-2">
          {[...sessions].reverse().map((s) => (
            <li key={s.activityId} data-testid="session-row" className="border-b border-dotted border-rule py-3 last:border-0">
              <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold">
                <span className="flex items-center gap-2">{growthDate(s.date)}{periodDates.includes(s.date) ? <><BloodDrop width={10} /><span className="sr-only">(period day)</span></> : null}</span>
                <span className="text-[9px] text-muted">{s === growth.first ? "STARTING WORKOUT" : s === growth.latest ? "LATEST" : ""}</span>
              </div>
              <ul className="mt-2 space-y-1 text-[11px]">
                {s.sets.map((set, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span className="text-muted">SET {i + 1}</span>
                    <span className="text-right">{[
                      set.weightKg !== null ? `${fromKg(set.weightKg, unit)} ${unit.toUpperCase()}` : set.reps !== null ? "BW" : null,
                      set.reps !== null ? `${set.reps} reps` : null,
                      set.durationSec !== null ? formatSetTime(set.durationSec) : null,
                    ].filter(Boolean).join(" · ") || "No measurements recorded"}</span>
                  </li>
                ))}
                {!s.sets.length ? <li>No sets recorded</li> : null}
              </ul>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
