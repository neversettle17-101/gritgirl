"use client";

import {
  Bar,
  BarChart,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  useChartHeight,
  useChartWidth,
  XAxis,
  YAxis,
  type DotItemDotProps,
} from "recharts";
import { BLOOD, PEN_CIRCLE_PATH } from "@/components/cycle/marks";
import { placeTags, TAG_H, TAG_W } from "@/lib/domain/progress-periods";

/**
 * Week-by-week progress of one exercise metric: the best number (top-set
 * weight, best reps, best time or volume) as a line, and the week's total
 * (reps, time) as bars underneath when the metric has one. A week without
 * data for the metric is a gap the line steps over. Two small charts instead of one with two axes, so each is
 * read on its own scale. Every number is also in the table below, so the
 * charts are decorative for screen readers apart from their summary label.
 *
 * A week with a session on a logged period day is a "period point"
 * (CycProgress): a red dot inside the red pen circle, with the tilted
 * "BLOOD BANK DOWN" tag above it (below, if it would clip the top or
 * cover a neighbouring tag).
 */
export interface ProgressPoint {
  label: string;
  primary: number | null;
  /** A paired performance label, e.g. "40 KG × 6", shown directly on its point. */
  annotation?: string;
  /** the bars; null for a week without data */
  secondary?: number | null;
  /** a session this week fell on a period day */
  period?: boolean;
}

const INK = "#1B1B1B";
const RED = "#E0412B";
const PAPER = "#FFFDF8";
const tick = { fill: INK, fontSize: 10, fontWeight: 800, fontFamily: "var(--font-mono)" };

/** The pen circle around a period point, px (CycProgress: 40). */
const CIRCLE = 40;
/** Room the x-axis takes under the plot, px (Recharts' default axis height). */
const AXIS_H = 30;

const isPeriod = (payload: unknown) => Boolean((payload as ProgressPoint | undefined)?.period);

/** Every week's dot: plain ink, or red inside the red pen circle on a period week. */
function WeekDot({ cx, cy, payload }: DotItemDotProps) {
  if (typeof cx !== "number" || typeof cy !== "number") return null;
  const period = isPeriod(payload);
  const annotation = (payload as ProgressPoint | undefined)?.annotation;
  return (
    <g data-testid={period ? "period-point" : undefined}>
      {period ? <>
      <path
        d={PEN_CIRCLE_PATH}
        transform={`translate(${cx - CIRCLE / 2} ${cy - CIRCLE / 2}) scale(${CIRCLE / 100})`}
        fill="none"
        stroke={BLOOD}
        strokeWidth={2.6}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={cx} cy={cy} r={4} fill={BLOOD} stroke={INK} strokeWidth={1.5} />
      </> : <circle cx={cx} cy={cy} r={3.5} fill={INK} stroke={INK} />}
      {annotation ? <text data-testid="set-point-label" x={cx} y={cy - (period ? 28 : 14)} textAnchor="middle" style={{ ...tick, fontSize: 10 }}>{annotation}</text> : null}
    </g>
  );
}

/**
 * The tilted "BLOOD BANK DOWN" tag of a period week. Drawn by a second,
 * invisible line so every tag sits above all dots and value labels; placed
 * with every point in view (see placeTags), one tag per run of period weeks.
 */
function PeriodTag({ index, points, payload }: DotItemDotProps) {
  const width = useChartWidth() ?? 0;
  const height = useChartHeight() ?? 0;
  const tag = placeTags(
    points.map((p) => ({ x: p.x ?? 0, y: p.y ?? 0, period: isPeriod(p.payload) })),
    { width, height: height - AXIS_H },
  )[index];
  if (!tag) return null;
  const y = (payload as ProgressPoint | undefined)?.annotation ? Math.max(0, tag.y - 24) : tag.y;
  return (
    <g aria-hidden="true" transform={`rotate(-6 ${tag.x + TAG_W / 2} ${y + TAG_H / 2})`}>
      <rect x={tag.x} y={y} width={TAG_W} height={TAG_H} fill={BLOOD} />
      <text
        x={tag.x + TAG_W / 2}
        y={y + TAG_H / 2}
        textAnchor="middle"
        dominantBaseline="central"
        fill={PAPER}
        fontSize={9}
        fontWeight={800}
        letterSpacing="0.04em"
        fontFamily="var(--font-mono)"
      >
        BLOOD BANK DOWN
      </text>
    </g>
  );
}

export function ProgressChart({
  points,
  primaryTitle,
  secondaryTitle,
  summary,
  connectNulls = true,
  valueLabels = true,
}: {
  points: ProgressPoint[];
  primaryTitle: string;
  /** omit for no bars */
  secondaryTitle?: string | null;
  summary: string;
  connectNulls?: boolean;
  valueLabels?: boolean;
}) {
  // Room above the line for the tag when any week is circled.
  const circled = points.some((p) => p.period);
  const paired = points.some((p) => p.annotation);
  return (
    <figure aria-label={summary} className="m-0" data-testid="progress-chart">
      <div aria-hidden="true">
        <p className="text-[10px] font-extrabold tracking-[0.04em] text-muted">{primaryTitle}</p>
        <div className={`${paired ? (circled ? "h-[220px]" : "h-[180px]") : circled ? "h-[160px]" : "h-[120px]"} w-full`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={points}
              margin={paired ? { top: circled ? 72 : 32, right: 64, bottom: 0, left: 64 } : circled ? { top: 46, right: 22, bottom: 0, left: 22 } : { top: 18, right: 16, bottom: 0, left: 16 }}
              accessibilityLayer={false}
            >
              <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: INK, strokeWidth: 2 }} tick={tick} interval="preserveStartEnd" />
              <YAxis hide={valueLabels || paired} width={32} tick={tick} tickLine={false} axisLine={false} domain={["dataMin - 1", "dataMax + 1"]} />
              {!valueLabels ? <Tooltip formatter={(value, _name, item) => [paired ? (item.payload as ProgressPoint).annotation ?? value : value, paired ? "SET" : primaryTitle]} contentStyle={{ background: PAPER, border: `1px solid ${INK}`, fontSize: 10 }} /> : null}
              <Line
                type="linear"
                dataKey="primary"
                stroke={INK}
                strokeWidth={2.5}
                connectNulls={connectNulls}
                dot={(props: DotItemDotProps) => <WeekDot {...props} />}
                isAnimationActive={false}
              >
                {valueLabels ? <LabelList dataKey="primary" position="top" style={{ ...tick, fontSize: 10 }} /> : null}
              </Line>
              {circled ? (
                <Line
                  type="linear"
                  dataKey="primary"
                  stroke="none"
                  dot={(props: DotItemDotProps) => <PeriodTag {...props} />}
                  activeDot={false}
                  legendType="none"
                  tooltipType="none"
                  isAnimationActive={false}
                />
              ) : null}
            </LineChart>
          </ResponsiveContainer>
        </div>
        {secondaryTitle ? (
          <>
        <p className="mt-2 text-[10px] font-extrabold tracking-[0.04em] text-muted">{secondaryTitle}</p>
        <div className="h-[90px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={points} margin={{ top: 14, right: 0, bottom: 0, left: 0 }} barCategoryGap="28%" accessibilityLayer={false}>
              <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: INK, strokeWidth: 2 }} tick={tick} interval="preserveStartEnd" />
              <YAxis hide />
              <Bar dataKey="secondary" fill={RED} isAnimationActive={false}>
                <LabelList dataKey="secondary" position="top" style={{ ...tick, fontSize: 9 }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
          </>
        ) : null}
      </div>
    </figure>
  );
}
