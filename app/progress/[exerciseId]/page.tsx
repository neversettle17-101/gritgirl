import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BloodDrop } from "@/components/cycle/marks";
import { MetricSwitcher, type MetricPanel } from "@/components/progress/metric-switcher";
import { TrendMark } from "@/components/progress/trend-mark";
import { BackButton } from "@/components/ui";
import { requirePageSession } from "@/lib/activities/page-data";
import { loadPeriodMarks } from "@/lib/cycle/repo";
import { formatReceiptDate } from "@/lib/domain/dates";
import {
  buildExerciseProgress,
  exerciseMetrics,
  formatMetric,
  formatMetricChange,
  formatMetricChanges,
  METRIC_LABELS,
  metricChartPoint,
  metricChartTitles,
  weekLabel,
  type ExerciseProgress,
} from "@/lib/domain/progress";
import { periodCaption, periodWeeks, sessionRange, type PeriodWeeks } from "@/lib/domain/progress-periods";
import type { WeightUnit } from "@/lib/domain/units";
import { getExerciseHistory, getExerciseName } from "@/lib/progress/repo";
import { uuidParam } from "@/lib/validation/activities";

type Metrics = ReturnType<typeof exerciseMetrics>;

const plural = (n: number, one: string, many = `${one}S`) => `${n} ${n === 1 ? one : many}`;

function Header({ name }: { name?: string }) {
  return (
    <>
      <div className="flex items-center justify-between text-xs font-semibold tracking-[0.06em] text-white">
        <BackButton href="/progress" label="Back to progress" />
        <span>PROGRESS</span>
      </div>
      <h1 className="mt-2.5 font-display text-[36px] leading-[0.95] font-extrabold tracking-tight break-words text-white">
        {name ?? " "}
      </h1>
    </>
  );
}

function Summary({ p, metrics, unit }: { p: ExerciseProgress; metrics: Metrics; unit: WeightUnit }) {
  return (
    <section aria-label="Summary" className="mt-4 bg-paper px-4 py-3.5 text-xs leading-[1.7] text-ink shadow-[0_12px_30px_rgba(0,0,0,0.25)]">
      {metrics.series.map((m) => {
        // The latest week that had this metric (it may not be the latest logged week).
        const i = m.weeks.findLastIndex((w) => w.value !== null);
        const v = i >= 0 ? formatMetric(p.weeks[i]!, m.key, unit) : null;
        const labels = METRIC_LABELS[m.key];
        return (
          <div key={m.key} className="flex justify-between gap-3" data-testid={`latest-${m.key}`}>
            <span>
              {labels.tab === labels.head ? labels.tab : `${labels.tab} · ${labels.head}`}
            </span>
            <strong className="text-right" data-testid={m.key === metrics.headline ? "latest-primary" : undefined}>
              {v ? (v.total ? `${v.head} · ${v.total} ${labels.total}` : v.head) : "—"}
            </strong>
          </div>
        );
      })}
      <div className="flex justify-between gap-3">
        <span>LAST DONE</span>
        <strong>{p.lastDone ? formatReceiptDate(p.lastDone) : "—"}</strong>
      </div>
    </section>
  );
}

function OneWeek() {
  return (
    <p role="status" className="mt-4 border-2 border-dashed border-paper/70 p-3 text-xs leading-relaxed text-white">
      One week on the books. <strong>Log it again next week to see progress</strong>: the change week by week shows up
      here.
    </p>
  );
}

/** Under the chart: the exact period dates that hit sessions, and why those dips are circled (CycProgress). */
function PeriodNotes({ caption }: { caption: string }) {
  return (
    <div className="mt-2 border-t-2 border-dashed border-ink pt-2" data-testid="period-notes">
      <p className="text-[10px] font-extrabold tracking-[0.04em] text-blood">{caption}</p>
      <p className="mt-1.5 flex items-start gap-2 text-[11px] leading-[1.45] text-blood-ink">
        <BloodDrop width={14} className="mt-px" />
        <span>DIPS INSIDE A RED CIRCLE DON&apos;T COUNT AGAINST YOU. BLOOD BANK WAS CLOSED FOR REPAIRS.</span>
      </p>
    </div>
  );
}

function WeekTable({ p, metrics, unit, periods }: { p: ExerciseProgress; metrics: Metrics; unit: WeightUnit; periods: PeriodWeeks }) {
  const n = metrics.series.length;
  const order = p.weeks.map((_, i) => i).reverse();
  return (
    <div className="mt-4 bg-paper px-3 py-3 text-ink shadow-[0_12px_30px_rgba(0,0,0,0.25)]">
      <table className="w-full table-fixed border-collapse text-[11px]" aria-label="Week by week">
        <thead>
          <tr className="border-b-2 border-dashed border-ink text-left text-[10px] text-muted">
            <th scope="col" className="w-[30%] pb-1 font-extrabold">
              WEEK
            </th>
            <th scope="col" className="w-[17%] pb-1 font-extrabold">
              <span className="sr-only">METRIC</span>
            </th>
            <th scope="col" className="pb-1 font-extrabold">
              LOGGED
            </th>
            <th scope="col" className="w-[24%] pb-1 text-right font-extrabold">
              VS PREV
            </th>
          </tr>
        </thead>
        {order.map((wi) => {
          const w = p.weeks[wi]!;
          return (
            <tbody key={w.weekStart} className="border-b border-dotted border-rule" data-testid="week-row">
              {metrics.series.map((m, mi) => {
                const v = formatMetric(w, m.key, unit);
                const mw = m.weeks[wi]!;
                const firstRow = mi === 0;
                return (
                  <tr key={m.key} className="align-top" data-metric={m.key}>
                    {firstRow ? (
                      <th scope="rowgroup" rowSpan={n} className="py-1.5 pr-1 text-left font-normal">
                        <span className="flex items-center gap-1 font-extrabold">
                          {weekLabel(w.weekStart, w.weekEnd, p.thisWeekStart)}
                          {periods.has(w.weekStart) ? (
                            <>
                              <BloodDrop width={8} />
                              <span className="sr-only">(period day)</span>
                            </>
                          ) : null}
                        </span>
                        <span className="block text-[10px] text-muted">
                          {plural(w.sessions, "SESSION")} · {plural(w.sets, "SET")}
                        </span>
                      </th>
                    ) : null}
                    <th scope="row" className={`pr-1 text-left text-[10px] font-extrabold text-muted ${firstRow ? "pt-1.5" : "pt-0.5"}`}>
                      {METRIC_LABELS[m.key].tab}
                    </th>
                    <td className={`pr-1 ${firstRow ? "pt-1.5" : "pt-0.5"} ${mi === n - 1 ? "pb-1.5" : ""}`}>
                      {v ? (
                        <>
                          <span className="block font-extrabold">{v.head}</span>
                          {v.total ? <span className="block text-[10px] text-muted">{v.total} TOTAL</span> : null}
                        </>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className={`text-right ${firstRow ? "pt-1.5" : "pt-0.5"}`}>
                      {mw.change ? (
                        <>
                          <span className="block text-[10px]">
                            <TrendMark trend={mw.trend!} /> {formatMetricChange(mw.change.head, m.key, unit)}
                          </span>
                          {mw.change.total !== null ? (
                            <span className="block text-[10px] text-muted">
                              {formatMetricChange(mw.change.total, m.key, unit)} TOTAL
                            </span>
                          ) : null}
                        </>
                      ) : wi === 0 && firstRow ? (
                        <span className="block text-[10px] text-muted">FIRST WEEK</span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}
      </table>
      <p className="mt-2 text-[10px] leading-snug text-muted">
        Change is against the previous week you logged that metric.{" "}
        {metrics.series.some((m) => m.key === "volume") ? "Volume = reps × weight, summed over the week." : null}
      </p>
    </div>
  );
}

async function ProgressBody({ params }: { params: PageProps<"/progress/[exerciseId]">["params"] }) {
  const { exerciseId } = await params;
  if (!uuidParam.safeParse(exerciseId).success) notFound();
  const { supabase, prefs } = await requirePageSession();
  const { data: history, error } = await getExerciseHistory(supabase, exerciseId);
  if (error) throw new Error("Could not load your progress");
  const unit = prefs.units.weight;

  if (!history) {
    const name = await getExerciseName(supabase, exerciseId);
    if (!name) notFound();
    return (
      <>
        <Header name={name} />
        <p role="status" className="mt-4 bg-paper p-3 text-xs leading-relaxed text-ink">
          Nothing logged for this one yet. Log it in a strength workout, then again next week, and the week-by-week
          change shows up here.
        </p>
        <Link
          href="/log/strength"
          className="mt-4 flex h-[54px] items-center justify-center bg-ink text-sm font-extrabold tracking-[0.04em] text-white"
        >
          LOG A STRENGTH WORKOUT
        </Link>
      </>
    );
  }

  const p = buildExerciseProgress(history, { weekStartsOn: prefs.weekStartsOn, timezone: prefs.timezone });
  // Period days are decoration here: if they don't load, the chart still does, just uncircled.
  const range = sessionRange(history.sessions);
  const marks = range ? await loadPeriodMarks(supabase, range, "progress") : null;
  const periods = periodWeeks(history.sessions, marks?.data ?? [], prefs.weekStartsOn);
  const caption = periodCaption(periods);
  const metrics = exerciseMetrics(p);
  const panels: MetricPanel[] = metrics.series.map((m) => {
    const titles = metricChartTitles(m.key, unit);
    const latest = m.weeks.at(-1)!;
    const lastIdx = m.weeks.findLastIndex((w) => w.value !== null);
    const lastValue = lastIdx >= 0 ? formatMetric(p.weeks[lastIdx]!, m.key, unit) : null;
    const labels = METRIC_LABELS[m.key];
    return {
      key: m.key,
      tab: labels.tab,
      points: p.weeks.map((w, i) => {
        const point = metricChartPoint(w, m.key, unit);
        return { ...point, period: periods.has(w.weekStart) && m.weeks[i]!.value !== null };
      }),
      primaryTitle: titles.primary,
      secondaryTitle: titles.secondary,
      summary: `${history.name}: ${labels.tab.toLowerCase()}, ${labels.head.toLowerCase()} ${lastValue?.head ?? "none"} in the latest week with it, over ${p.weeks.length} logged weeks${caption ? `. Weeks with a session on a period day are circled.` : ""}`,
      change: latest.change ? formatMetricChanges(latest.change, m.key, unit) : null,
      sinceLabel: m.firstWeekStart ? `SINCE ${formatReceiptDate(m.firstWeekStart).slice(4)}` : null,
      overall: m.overall ? formatMetricChanges(m.overall, m.key, unit) : null,
    };
  });

  return (
    <>
      <Header name={history.name} />
      <p className="mt-1.5 text-xs text-[#E3E9FA]">
        Week by week, weeks starting{" "}
        {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][prefs.weekStartsOn]}.
      </p>
      <Summary p={p} metrics={metrics} unit={unit} />
      {p.weeks.length < 2 ? (
        <OneWeek />
      ) : (
        <MetricSwitcher
          panels={panels}
          initial={metrics.headline}
          footer={caption ? <PeriodNotes caption={caption} /> : null}
        />
      )}
      <WeekTable p={p} metrics={metrics} unit={unit} periods={periods} />
    </>
  );
}

/** One exercise's progress, week by week: weight, reps, time and volume, each where it was logged. */
export default function ExerciseProgressPage({ params }: PageProps<"/progress/[exerciseId]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col px-5 pt-14 pb-12">
      <Suspense
        fallback={
          <>
            <Header />
            <div aria-busy="true" className="mt-4 h-80 animate-pulse bg-paper/40" />
          </>
        }
      >
        <ProgressBody params={params} />
      </Suspense>
    </main>
  );
}
