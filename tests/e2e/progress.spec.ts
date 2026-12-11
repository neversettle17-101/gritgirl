import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

/**
 * Per-exercise progress (phone viewport): log a strength regular in two
 * different weeks and see first-to-latest performance on the progress page,
 * the Progress overview and the slip's "vs prev week" hint. Period days
 * (no Profile input needed) are written straight to period_days with the
 * service-role key, to see the "blood bank down" circle on the chart.
 */

// App Router keeps previous pages mounted but hidden during navigation.
const currentPage = (page: Page) => page.getByRole("main").filter({ visible: true });

const tag = () => Math.random().toString(36).slice(2, 7).toUpperCase();

/** Today in the test user's time zone (user_settings default: Asia/Kolkata), minus `days`. */
function localDate(days = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

async function printReceipt(page: Page) {
  await page.getByRole("button", { name: /PRINT RECEIPT/ }).click();
  await expect(page.getByRole("heading", { name: /Printed/ })).toBeVisible();
}

test("log a regular in two weeks, then see the change on the progress page", async ({ page }) => {
  const t = tag();
  const name = `E2E Push ${t}`;
  // A fresh custom exercise, so its history is only what this test logs.
  const ex = `E2E Press ${t}`;

  // Week 1 (seven days ago, so always the previous week): 8 × 40 kg, saved as a regular.
  await page.goto("/log/strength");
  await expect(page.getByRole("heading", { name: /Heavy items/ })).toBeVisible();
  await page.getByLabel("DATE", { exact: true }).fill(localDate(7));
  await page.getByRole("button", { name: "+ ADD AN ITEM" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("SEARCH EXERCISES").fill(ex);
  await dialog.getByRole("button", { name: "CREATE & ADD" }).click();
  await page.getByLabel(`Set 1 reps for ${ex}`).fill("8");
  await page.getByLabel(`Set 1 weight in kg for ${ex}`).fill("40");
  await page.getByRole("button", { name: "SAVE AS A NEW REGULAR" }).click();
  await page.getByLabel("NAME").fill(name);
  await printReceipt(page);

  // The receipt links each exercise to its progress: one week so far.
  await page.getByRole("link", { name: `Progress for ${ex}` }).click();
  await expect(page.getByRole("heading", { name: ex })).toBeVisible();
  await expect(currentPage(page).getByTestId("exercise-growth")).toContainText("Your starting point");
  await expect(currentPage(page).getByTestId("session-row")).toHaveCount(1);
  await expect(currentPage(page).getByTestId("starting-performance")).toHaveText("40 KG × 8");
  await expect(currentPage(page).getByTestId("progress-chart")).toHaveCount(1);
  const progressUrl = page.url();

  // Week 2 (today): ring the regular up from the Regulars screen, it is
  // pre-filled from last time, and the slip hints at last week's numbers.
  await page.goto("/regulars");
  const card = page.getByRole("list", { name: "Regulars" }).getByRole("listitem").filter({ hasText: name });
  await card.getByRole("link", { name: `Ring up ${name}` }).click();
  await expect(page.getByText(`FROM REGULAR: ${name.toUpperCase()}`)).toBeVisible();
  await page.getByRole("button", { name: new RegExp(`^${ex}\\s*1 × 8 reps`, "i") }).click();
  await expect(currentPage(page).getByTestId("progress-hint")).toContainText("TOP SET 40 KG × 8");
  await expect(page.getByLabel(`Set 1 weight in kg for ${ex}`)).toHaveValue("40");
  await page.getByLabel(`Set 1 reps for ${ex}`).fill("10");
  await page.getByLabel(`Set 1 weight in kg for ${ex}`).fill("42.5");
  await printReceipt(page);

  // Starting and latest are real session sets; growth is always since the first workout.
  await page.getByRole("link", { name: `Progress for ${ex}` }).click();
  await expect(page).toHaveURL(progressUrl);
  await expect(currentPage(page).getByTestId("starting-performance")).toHaveText("40 KG × 8");
  await expect(currentPage(page).getByTestId("latest-performance")).toHaveText("42.5 KG × 10");
  await expect(currentPage(page).getByTestId("exercise-growth")).toHaveText("+2.5 KG · +2 reps");
  await expect(currentPage(page).getByTestId("session-row")).toHaveCount(2);
  await expect(currentPage(page).getByTestId("session-row").first()).toContainText("42.5 KG · 10 reps");
  await expect(currentPage(page).getByTestId("session-row").last()).toContainText("STARTING WORKOUT");

  // Paired sets are the default, with independent weight and reps views; no volume.
  const tabs = page.getByRole("tablist", { name: "Progress metric" });
  await expect(tabs.getByRole("tab")).toHaveText(["PERFORMANCE", "WEIGHT", "REPS"]);
  await expect(tabs.getByRole("tab", { name: "PERFORMANCE" })).toHaveAttribute("aria-selected", "true");
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByTestId("progress-chart")).toBeVisible();
  await expect(panel).toContainText("REPS IN HEAVIEST SET");
  await expect(panel.getByTestId("set-point-label")).toHaveText(["40 KG × 8", "42.5 KG × 10"]);

  await tabs.getByRole("tab", { name: "REPS" }).click();
  await expect(tabs.getByRole("tab", { name: "REPS" })).toHaveAttribute("aria-selected", "true");
  await expect(panel).toHaveAttribute("data-metric", "reps");
  await expect(panel).toContainText("BEST SET (REPS)");

  // Arrow keys select a tab; missing measurements remain gaps.
  await page.keyboard.press("ArrowLeft");
  await expect(tabs.getByRole("tab", { name: "WEIGHT" })).toBeFocused();
  await expect(panel).toHaveAttribute("data-metric", "weight");

  // Capture the paired-set view for visual verification.
  await tabs.getByRole("tab", { name: "PERFORMANCE" }).click();
  await page.screenshot({ path: "test-results/screenshots/progress-exercise.png", fullPage: true });

  // The overview lists the same start, latest and growth values.
  await page.goto("/regulars");
  await page.getByRole("link", { name: /SEE YOUR PROGRESS BY EXERCISE/ }).click();
  await expect(page.getByRole("heading", { name: "Your progress" })).toBeVisible();
  const row = page.getByRole("link", { name: `Progress for ${ex}` });
  await expect(row).toContainText("+2.5 KG");
  await expect(row.getByTestId("starting-performance")).toHaveText("40 KG × 8");
  await expect(row.getByTestId("latest-performance")).toHaveText("42.5 KG × 10");
  await expect(row.getByTestId("exercise-growth")).toHaveText("+2.5 KG · +2 reps");
  await page.screenshot({ path: "test-results/screenshots/progress-overview.png", fullPage: true });
  await row.click();
  await expect(page).toHaveURL(progressUrl);
});

test("the Profile page links to the progress overview", async ({ page }) => {
  await page.goto("/profile");
  await expect(page.getByRole("region", { name: "Consistency", exact: true })).toContainText("training");
  await page.getByRole("link", { name: /YOUR GROWTH/ }).click();
  await expect(page.getByRole("heading", { name: "Your progress" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to profile" })).toBeVisible();
});

test("same-day workouts show growth for weighted, bodyweight and timed exercises", async ({ page }) => {
  const suffix = tag();
  const exercises = [
    { id: randomUUID(), name: `Squat ${suffix}`, tracking: "reps", start: { reps: 3, weightKg: 40 }, latest: { reps: 6, weightKg: 40 }, growth: "±0 KG · +3 reps", firstText: "40 KG × 3", latestText: "40 KG × 6" },
    { id: randomUUID(), name: `Push-ups ${suffix}`, tracking: "reps", start: { reps: 6 }, latest: { reps: 12 }, growth: "+6 reps", firstText: "6 reps", latestText: "12 reps" },
    { id: randomUUID(), name: `Plank ${suffix}`, tracking: "time", start: { durationSec: 20 }, latest: { durationSec: 45 }, growth: "+25 seconds", firstText: "20s", latestText: "45s" },
  ];
  const activities = [randomUUID(), randomUUID()];
  try {
    for (const ex of exercises) {
      const result = await page.request.post("/api/exercises", { data: { id: ex.id, name: ex.name, tracking: ex.tracking } });
      expect(result.ok()).toBeTruthy();
    }
    for (let i = 0; i < 2; i++) {
      const result = await page.request.post("/api/activities", { data: {
        id: activities[i], type: "strength", date: localDate(), startTime: i === 0 ? "08:00" : "18:00",
        exercises: exercises.map((ex) => ({ exerciseId: ex.id, sets: [i === 0 ? ex.start : ex.latest] })),
      } });
      expect(result.ok()).toBeTruthy();
    }
    await page.goto("/progress");
    await expect(page.getByRole("region", { name: "Consistency", exact: true })).toHaveCount(0);
    for (const ex of exercises) {
      const card = page.getByRole("link", { name: `Progress for ${ex.name}` });
      await expect(card.getByTestId("starting-performance")).toHaveText(ex.firstText);
      await expect(card.getByTestId("latest-performance")).toHaveText(ex.latestText);
      await expect(card.getByTestId("exercise-growth")).toHaveText(ex.growth);
    }
    for (const ex of exercises) {
      await page.getByRole("link", { name: `Progress for ${ex.name}` }).click();
      await expect(page.getByRole("heading", { name: ex.name })).toBeVisible();
      await expect(currentPage(page).getByTestId("session-row")).toHaveCount(2);
      await expect(currentPage(page).getByTestId("progress-chart")).toBeVisible();
      await expect(currentPage(page).getByTestId("exercise-growth")).toHaveText(ex.growth);
      if (ex.name.startsWith("Squat")) {
        await expect(currentPage(page).getByTestId("metric-panel")).toHaveAttribute("data-metric", "sets");
        await expect(currentPage(page).getByTestId("set-point-label")).toHaveText(["40 KG × 3", "40 KG × 6"]);
      }
      await page.getByRole("link", { name: "Back to progress" }).click();
    }
  } finally {
    for (const id of activities) await page.request.delete(`/api/activities/${id}`);
  }
});

test("history ranges preserve lifetime growth, all recorded metrics, and unit settings", async ({ page }) => {
  const ex = { id: randomUUID(), name: `Range lift ${tag()}`, tracking: "reps" };
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  try {
    expect((await page.request.post("/api/exercises", { data: ex })).ok()).toBeTruthy();
    for (const [i, days] of [140, 60, 0].entries()) {
      expect((await page.request.post("/api/activities", { data: {
        id: ids[i], type: "strength", date: localDate(days),
        exercises: [{ exerciseId: ex.id, sets: [{ reps: 8 + i, weightKg: 30 + i * 5 }, { reps: 12, durationSec: 60 }] }],
      } })).ok()).toBeTruthy();
    }
    await page.goto(`/progress/${ex.id}`);
    await expect(currentPage(page).getByTestId("session-row")).toHaveCount(3);
    await expect(currentPage(page).getByTestId("exercise-growth")).toHaveText("+10 KG · +2 reps");
    const tabs = page.getByRole("tablist", { name: "Progress metric" });
    await expect(tabs.getByRole("tab")).toHaveText(["PERFORMANCE", "WEIGHT", "REPS", "TIME"]);
    await tabs.getByRole("tab", { name: "TIME", exact: true }).click();
    await expect(currentPage(page).getByTestId("metric-panel")).toContainText("LONGEST SET (SECONDS)");
    const ranges = page.getByRole("group", { name: "History range" });
    await ranges.getByRole("button", { name: "1 month", exact: true }).click();
    await expect(currentPage(page).getByTestId("session-row")).toHaveCount(1);
    await expect(currentPage(page).getByTestId("exercise-growth")).toHaveText("+10 KG · +2 reps");
    await ranges.getByRole("button", { name: "3 months", exact: true }).click();
    await expect(currentPage(page).getByTestId("session-row")).toHaveCount(2);
    await ranges.getByRole("button", { name: "Since started", exact: true }).click();
    await expect(currentPage(page).getByTestId("session-row")).toHaveCount(3);

    expect((await page.request.patch("/api/profile", { data: { weightUnit: "lb" } })).ok()).toBeTruthy();
    await page.reload();
    await expect(currentPage(page).getByTestId("starting-performance")).toHaveText("66.1 LB × 8");
    await expect(currentPage(page).getByTestId("latest-performance")).toHaveText("88.2 LB × 10");
    await expect(currentPage(page).getByTestId("exercise-growth")).toHaveText("+22.1 LB · +2 reps");
  } finally {
    await page.request.patch("/api/profile", { data: { weightUnit: "kg" } });
    for (const id of ids) await page.request.delete(`/api/activities/${id}`);
  }
});

/** Service-role client for writing period days directly (the same key global-setup signs in with). */
function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** "28 NOV" for a YYYY-MM-DD date. */
const dayMonth = (iso: string) =>
  `${Number(iso.slice(8, 10))} ${["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][Number(iso.slice(5, 7)) - 1]}`;

async function logSet(page: Page, ex: string, date: string, kg: string, create: boolean) {
  await page.goto("/log/strength");
  await expect(page.getByRole("heading", { name: /Heavy items/ })).toBeVisible();
  await page.getByLabel("DATE", { exact: true }).fill(date);
  await page.getByRole("button", { name: "+ ADD AN ITEM" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("SEARCH EXERCISES").fill(ex);
  if (create) await dialog.getByRole("button", { name: "CREATE & ADD" }).click();
  else await dialog.getByRole("button", { name: new RegExp(`^${ex}`, "i") }).first().click();
  await page.getByLabel(`Set 1 reps for ${ex}`).fill("8");
  await page.getByLabel(`Set 1 weight in kg for ${ex}`).fill(kg);
  await printReceipt(page);
}

test("a week with a session on a period day is circled on the progress chart", async ({ page }) => {
  test.skip(!process.env.SUPABASE_SERVICE_ROLE_KEY, "needs the service-role key to write period days");
  const ex = `E2E Row ${tag()}`;
  const today = localDate(0);

  // Two weeks of a fresh exercise; today's session is a dip.
  await logSet(page, ex, localDate(7), "30", true);
  await page.getByRole("link", { name: `Progress for ${ex}` }).click();
  await expect(page.getByRole("heading", { name: ex })).toBeVisible();
  const progressUrl = page.url();
  const exerciseId = progressUrl.split("/progress/")[1]!.split(/[?#]/)[0]!;
  await logSet(page, ex, today, "25", false);

  // Today is a logged period day (and so is yesterday, with no session: not listed).
  const db = admin();
  const owner = await db.from("exercises").select("owner_user_id").eq("id", exerciseId).single();
  expect(owner.error).toBeNull();
  const userId = (owner.data as { owner_user_id: string }).owner_user_id;
  const rows = [localDate(1), today].map((date) => ({ user_id: userId, date }));
  expect((await db.from("period_days").upsert(rows, { onConflict: "user_id,date" })).error).toBeNull();

  try {
    await page.goto(progressUrl);
    await expect(currentPage(page).getByTestId("session-row")).toHaveCount(2);
    const chart = currentPage(page).getByTestId("progress-chart");
    await expect(chart).toHaveAttribute("aria-label", /circled/);
    await expect(chart.getByTestId("period-point")).toHaveCount(1);
    await expect(chart.getByText("BLOOD BANK DOWN", { exact: true })).toHaveCount(1);
    const notes = currentPage(page).getByTestId("period-notes");
    // Only the period day that had a session is listed.
    await expect(notes.getByText(/^BLOOD BANK DOWN · /)).toHaveText(`BLOOD BANK DOWN · ${dayMonth(today)}`);
    await expect(notes).toContainText("DIPS INSIDE A RED CIRCLE DON'T COUNT AGAINST YOU. BLOOD BANK WAS CLOSED FOR REPAIRS.");
    await expect(currentPage(page).getByTestId("session-row").first()).toContainText("(period day)");
    await expect(currentPage(page).getByTestId("session-row").last()).not.toContainText("(period day)");

    // The overview marks the row whose latest week had a period day.
    await page.goto("/progress");
    await expect(page.getByRole("link", { name: `Progress for ${ex}` }).getByTestId("period-session")).toHaveCount(1);

    // Switch "circle it on progress charts" off: no circles, no note.
    expect(
      (await db.from("user_settings").upsert({ user_id: userId, cycle_circle_progress: false }, { onConflict: "user_id" })).error,
    ).toBeNull();
    await page.goto(progressUrl);
    await expect(currentPage(page).getByTestId("progress-chart")).toBeVisible();
    await expect(currentPage(page).getByTestId("period-point")).toHaveCount(0);
    await expect(currentPage(page).getByTestId("period-notes")).toHaveCount(0);
    await expect(currentPage(page).getByTestId("progress-chart")).not.toHaveAttribute("aria-label", /circled/);
  } finally {
    await db.from("period_days").delete().eq("user_id", userId).in("date", rows.map((r) => r.date));
    await db.from("user_settings").update({ cycle_circle_progress: true }).eq("user_id", userId);
  }
});
