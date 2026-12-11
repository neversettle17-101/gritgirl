import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
vi.mock("server-only", () => ({}));
vi.mock("@/components/progress/progress-chart", () => ({ ProgressChart: (props: unknown) => React.createElement("div", { "data-chart": JSON.stringify(props) }) }));
import { RunningOverview, RunningProgress } from "@/components/progress/running-progress";
import { buildRunningProgress } from "@/lib/domain/running-progress";
import { listRunningHistory } from "@/lib/progress/repo";

function client(pages: { data: unknown[] | null; error: { message: string } | null }[]) {
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range: vi.fn().mockReturnThis(),
    returns: vi.fn().mockImplementation(async () => pages.shift()),
  };
  const from = vi.fn().mockReturnValue(query);
  return { supabase: { from } as unknown as SupabaseClient, from, query };
}

describe("running history data access", () => {
  it("queries only running rows with stable pagination and maps SI values", async () => {
    const row = { id: "run", date: "2026-11-23", duration_sec: 1800, distance_m: "5000" };
    const { supabase, from, query } = client([{ data: Array(500).fill(row), error: null }, { data: [{ ...row, distance_m: null }], error: null }]);
    const result = await listRunningHistory(supabase);
    expect(from).toHaveBeenCalledWith("activities");
    expect(query.eq).toHaveBeenCalledWith("type", "running");
    expect(query.order.mock.calls).toContainEqual(["id", { ascending: true }]);
    expect(query.range.mock.calls).toEqual([[0, 499], [500, 999]]);
    expect(result.data).toHaveLength(501);
    expect(result.data?.[0]).toEqual({ id: "run", date: "2026-11-23", durationSec: 1800, distanceM: 5000, runKind: "regular" });
    expect(result.data?.[500]?.distanceM).toBeNull();
  });
  it("returns an error, not a partial history, when a later page fails", async () => {
    const { supabase } = client([{ data: Array(500).fill({ id: "run", date: "2026-11-23" }), error: null }, { data: null, error: { message: "offline" } }]);
    expect(await listRunningHistory(supabase)).toEqual({ data: null, error: { message: "offline" } });
  });
  it("returns an empty history", async () => {
    expect(await listRunningHistory(client([{ data: [], error: null }]).supabase)).toEqual({ data: [], error: null });
  });
});

const weeks = buildRunningProgress([
  { id: "a", date: "2026-11-16", durationSec: 1800, distanceM: 5000 },
  { id: "b", date: "2026-11-23", durationSec: 2100, distanceM: 6000 },
], 1);
const props = { weeks, unit: "km" as const, today: "2026-11-24", weekStartsOn: 1 as const, periods: new Map<string, string[]>() };
const render = (p: React.ComponentProps<typeof RunningProgress> = props) => renderToStaticMarkup(React.createElement(RunningProgress, p));

describe("running progress UI", () => {
  it("links the overview to running progress, with a useful empty state", () => {
    const overview = renderToStaticMarkup(React.createElement(RunningOverview, { weeks, unit: "km" }));
    expect(overview).toContain('href="/progress/running"');
    expect(overview).toContain("+1.00 KM");
    expect(render({ ...props, weeks: [] })).toContain("No runs logged yet");
    expect(render({ ...props, weeks: [] })).toContain('href="/log/run"');
  });
  it("renders the chart above the weekly summary, with distance, time, weighted pace and comparison", () => {
    const html = render();
    for (const text of ["6.00 KM", "35 MIN", "5:50 /km", "+1.00 KM", "THIS WEEK", "Running week by week", "data-chart"]) expect(html).toContain(text);
    expect(html.indexOf("data-chart")).toBeLessThan(html.indexOf("Running summary"));
    expect(render({ ...props, unit: "mi" })).toContain("3.73 MI");
  });
  it("shows encouragement instead of a chart after one week", () => {
    const html = render({ ...props, weeks: weeks.slice(0, 1) });
    expect(html).toContain("Log runs in another week to see your chart");
    expect(html).not.toContain("data-chart");
  });
  it("marks period weeks only when supplied and does not invent missing distances", () => {
    expect(render({ ...props, periods: new Map([["2026-11-23", ["2026-11-23"]]]) })).toContain("(period day)");
    expect(render()).not.toContain("(period day)");
    const timeOnly = buildRunningProgress([{ id: "a", date: "2026-11-16", durationSec: 1800, distanceM: null }, { id: "b", date: "2026-11-23", durationSec: 900, distanceM: null }], 1);
    const html = render({ ...props, weeks: timeOnly });
    expect(html).toContain("WITHOUT DISTANCE");
    expect(html).toContain("TIME (MIN)");
    expect(html).not.toContain("0.00 KM");
  });
  it("shows run template mix when long or tempo runs are present", () => {
    const mixed = buildRunningProgress([
      { id: "a", date: "2026-11-23", durationSec: 1800, distanceM: 5000, runKind: "regular" },
      { id: "b", date: "2026-11-24", durationSec: 2400, distanceM: 7000, runKind: "tempo" },
      { id: "c", date: "2026-11-25", durationSec: 5400, distanceM: 15000, runKind: "long" },
    ], 1);
    const html = render({ ...props, weeks: mixed });
    expect(html).toContain("RUN TYPES");
    expect(html).toContain("1 RUN · 1 LONG · 1 TEMPO");
  });
});
