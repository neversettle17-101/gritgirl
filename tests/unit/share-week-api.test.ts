import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActivityRow } from "@/lib/activities/mappers";

// GET /api/share/week with a fake supabase client that behaves like RLS: it
// only ever returns the session user's rows. Checks that the route has no
// way to name another user, that it serves only the caller's week, and that
// it draws a real 1080 × 1350 PNG. (RLS itself: tests/db/rls.test.ts.)

vi.mock("server-only", () => ({}));

type OwnedRow = ActivityRow & { user_id: string };

const state: {
  user: string | null;
  rows: OwnedRow[];
  queries: { table: string; gte?: string; lte?: string }[];
  fail: boolean;
} = { user: "user-1", rows: [], queries: [], fail: false };

function rlsClient(userId: string) {
  return {
    from(table: string) {
      const q: { table: string; select?: string; gte?: string; lte?: string } = { table };
      const api: Record<string, unknown> = {
        select: (s: string) => ((q.select = s.trim()), state.queries.push(q), api),
        gte: (_c: string, v: string) => ((q.gte = v), api),
        lte: (_c: string, v: string) => ((q.lte = v), api),
        order: () => api,
        eq: () => api,
        returns: async () => {
          if (state.fail) return { data: null, error: { code: "XX000", message: "boom" } };
          // RLS: owner_user_id = auth.uid(), whatever the query asks for.
          const rows = state.rows.filter((r) => r.user_id === userId && r.date >= q.gte! && r.date <= q.lte!);
          return { data: q.select === "date" ? rows.map((r) => ({ date: r.date })) : rows, error: null };
        },
        maybeSingle: async () => ({
          data: { weight_unit: "kg", distance_unit: "km", timezone: "UTC", week_starts_on: 1 },
          error: null,
        }),
      };
      return api;
    },
  };
}

vi.mock("@/lib/api/session", () => ({
  getSession: async () => (state.user ? { supabase: rlsClient(state.user), userId: state.user } : null),
}));

const route = await import("@/app/api/share/week/route");
const get = (qs: string) => route.GET(new NextRequest(`http://localhost/api/share/week${qs}`));

let n = 0;
const row = (user_id: string, o: Partial<ActivityRow> & Pick<ActivityRow, "date">): OwnedRow => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
  user_id,
  type: "running",
  start_time: null,
  duration_sec: 1800,
  notes: null,
  feel: null,
  distance_m: 5000,
  avg_heart_rate: null,
  template_id: null,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
  activity_exercises: [],
  ...o,
});

/** Width and height from a PNG's IHDR chunk. */
function pngSize(buf: ArrayBuffer) {
  const v = new DataView(buf);
  return { width: v.getUint32(16), height: v.getUint32(20) };
}

beforeEach(() => {
  state.user = "user-1";
  state.queries = [];
  state.fail = false;
  state.rows = [
    row("user-1", { date: "2026-11-23", duration_sec: 2460, distance_m: 7310, notes: "mine, private" }),
    row("user-2", { date: "2026-11-24", duration_sec: 6000, distance_m: 21100, notes: "someone else's" }),
    row("user-2", { date: "2026-11-25", duration_sec: 600, distance_m: 1000 }),
  ];
});

describe("GET /api/share/week", () => {
  it("401 when signed out, for the image and the text", async () => {
    state.user = null;
    for (const qs of ["?date=2026-11-25", "?date=2026-11-25&format=text"]) {
      const res = await get(qs);
      expect(res.status, qs).toBe(401);
      expect(res.headers.get("content-type")).toContain("application/json");
    }
  });

  it("400 for a bad date or format", async () => {
    for (const qs of ["?date=2026-02-30", "?date=last-week", "?format=gif"]) {
      const res = await get(qs);
      expect(res.status, qs).toBe(400);
      expect((await res.json()).error.code).toBe("bad_request");
    }
  });

  it("draws the caller's week as a private 1080 × 1350 PNG", async () => {
    const res = await get("?date=2026-11-25");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("content-disposition")).toBe('inline; filename="grit-girl-week-2026-11-23.png"');
    const png = await res.arrayBuffer();
    expect(new Uint8Array(png.slice(0, 8))).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    expect(pngSize(png)).toEqual({ width: 1080, height: 1350 });
  });

  it("text: only the caller's own week, never another user's, whatever the query says", async () => {
    // There is no user parameter: extra ones are ignored, and the data comes
    // from the session's RLS-scoped client.
    const res = await get("?date=2026-11-25&format=text&user_id=user-2&user=user-2&owner_user_id=user-2");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = await res.json();
    expect(body).toMatchObject({ start: "2026-11-23", end: "2026-11-29", filename: "grit-girl-week-2026-11-23.png" });
    expect(body.text).toContain("SESSIONS 1 (1 RUN)");
    expect(body.text).toContain("DISTANCE 7.31 KM");
    expect(body.text).not.toContain("21.10");
    expect(body.text).not.toMatch(/TUE {2}RUN/);
    expect(body.text).not.toContain("private");
    expect(Object.keys(body).sort()).toEqual(["end", "filename", "start", "text"]);

    // And user-2 signed in sees only their own.
    state.user = "user-2";
    const theirs = await (await get("?date=2026-11-25&format=text")).json();
    expect(theirs.text).toContain("SESSIONS 2 (2 RUNS)");
    expect(theirs.text).not.toContain("7.31");
  });

  it("reads activities only: never cycle or period tables", async () => {
    await get("?date=2026-11-25&format=text");
    expect(new Set(state.queries.map((q) => q.table))).toEqual(new Set(["user_settings", "activities"]));
  });

  it("500 when the database fails", async () => {
    state.fail = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await get("?date=2026-11-25")).status).toBe(500);
  });
});
