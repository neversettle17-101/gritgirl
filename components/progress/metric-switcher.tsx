"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ProgressChart, type ProgressPoint } from "@/components/progress/progress-chart";

/**
 * WEIGHT · REPS · TIME · VOLUME tabs over one exercise's progress chart.
 * Everything is worked out on the server (lib/domain/progress.ts); this only
 * swaps which metric is shown. Follows the WAI-ARIA tabs pattern: arrow keys
 * (and Home / End) move between tabs, only the selected tab is in the tab order.
 */
export interface MetricPanel {
  key: string;
  /** "WEIGHT", "REPS", … */
  tab: string;
  points: ProgressPoint[];
  primaryTitle: string;
  secondaryTitle: string | null;
  summary: string;
  /** latest logged week vs the previous week with data: "+2.5 KG"; null when there is nothing to compare */
  change: string | null;
  /** "SINCE 16 NOV" */
  sinceLabel: string | null;
  /** latest vs first week with data: "+5 KG" */
  overall: string | null;
}

export function MetricSwitcher({
  panels,
  initial,
  footer,
  showChanges = true,
}: {
  panels: MetricPanel[];
  initial: string;
  /** under the chart in every panel (the period notes) */
  footer?: ReactNode;
  showChanges?: boolean;
}) {
  const [selected, setSelected] = useState(panels.some((p) => p.key === initial) ? initial : panels[0]?.key);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const current = panels.find((p) => p.key === selected) ?? panels[0];
  if (!current) return null;

  function onKeyDown(e: KeyboardEvent, index: number) {
    const last = panels.length - 1;
    const next =
      e.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : e.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : null;
    if (next === null) return;
    e.preventDefault();
    setSelected(panels[next]!.key);
    tabs.current[next]?.focus();
  }

  const tabId = (key: string) => `${id}-tab-${key}`;
  const panelId = `${id}-panel`;

  return (
    <div className="mt-4 bg-paper px-3 pt-3 pb-2 text-ink shadow-[0_12px_30px_rgba(0,0,0,0.25)]">
      {panels.length > 1 ? (
        <div role="tablist" aria-label="Progress metric" className="flex border-b-2 border-dashed border-ink" data-testid="metric-tabs">
          {panels.map((p, i) => {
            const on = p.key === current.key;
            return (
              <button
                key={p.key}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                id={tabId(p.key)}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls={panelId}
                tabIndex={on ? 0 : -1}
                onClick={() => setSelected(p.key)}
                onKeyDown={(e) => onKeyDown(e, i)}
                className={`-mb-[2px] flex-1 px-1 pt-1 pb-1.5 text-[10px] font-extrabold tracking-[0.06em] ${
                  on ? "bg-ink text-white" : "text-muted hover:text-ink"
                }`}
              >
                {p.tab}
              </button>
            );
          })}
        </div>
      ) : null}
      <div
        id={panelId}
        role={panels.length > 1 ? "tabpanel" : undefined}
        aria-labelledby={panels.length > 1 ? tabId(current.key) : undefined}
        data-testid="metric-panel"
        data-metric={current.key}
      >
        {showChanges ? <dl className="mt-2 mb-2 text-[11px] leading-[1.6]">
          <div className="flex justify-between gap-3">
            <dt>VS PREV WEEK</dt>
            <dd className="text-right font-extrabold" data-testid="metric-change">
              {current.change ?? "—"}
            </dd>
          </div>
          {current.overall && current.sinceLabel ? (
            <div className="flex justify-between gap-3">
              <dt>{current.sinceLabel}</dt>
              <dd className="text-right font-extrabold" data-testid="overall-change">
                {current.overall}
              </dd>
            </div>
          ) : null}
        </dl> : null}
        <div className="mt-3 overflow-x-auto">
          <div style={{ minWidth: showChanges ? undefined : current.key === "sets" ? (current.points.length > 3 ? current.points.length * 112 : undefined) : current.points.length * 68 }}>
            <ProgressChart
              // remount per metric so Recharts starts from a clean scale
              key={current.key}
              points={current.points}
              primaryTitle={current.primaryTitle}
              secondaryTitle={current.secondaryTitle}
              summary={current.summary}
              connectNulls={showChanges}
              valueLabels={showChanges}
            />
          </div>
        </div>
        {!showChanges && current.points.length > (current.key === "sets" ? 3 : 4) ? <p className="mt-1 text-[10px] text-muted">Scroll sideways to see every workout.</p> : null}
        {footer}
      </div>
    </div>
  );
}
