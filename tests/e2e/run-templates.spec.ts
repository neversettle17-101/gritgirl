import { expect, test, type Locator } from "@playwright/test";

/**
 * Mobile E2E tests for run templates: Long Run and Tempo Run
 * (warm-up, repeats with pace derivation, cool-down, receipt, edit, day ledger).
 */

const visible = (l: Locator) => l.filter({ visible: true });

test("log a long run and see it labelled on receipt and home", async ({ page }) => {
  const createdIds: string[] = [];
  try {
    await page.goto("/log/run");
    await expect(page.getByRole("group", { name: "Run template" })).toBeVisible();

    await page.getByRole("button", { name: "LONG RUN" }).click();
    await expect(page.getByRole("heading", { name: /One long run/ })).toBeVisible();

    await page.getByLabel("Distance in km").fill("14.5");
    await page.getByLabel("DURATION").fill("1:27:00");
    await page.getByRole("button", { name: "SOLID" }).click();
    await expect(page.getByTestId("pace")).toHaveText("6:00 /KM");

    await page.getByRole("button", { name: /PRINT RECEIPT/ }).click();
    await expect(page.getByRole("heading", { name: /Printed/ })).toBeVisible();
    const id = new URL(page.url()).pathname.split("/").pop()!;
    createdIds.push(id);

    const mine = visible(page.locator("[aria-current=true]"));
    await expect(mine).toContainText("LONG RUN");
    await expect(mine).toContainText("1 H 27 MIN");
    await expect(mine).toContainText("14.50 KM · 6:00 /KM · FELT SOLID · NEW");

    await page.getByRole("link", { name: "BACK HOME" }).click();
    await expect(page.getByRole("link", { name: /LONG RUN 14.50 KM/ }).first()).toBeVisible();
  } finally {
    for (const id of createdIds) await page.request.delete(`/api/activities/${id}`);
  }
});

test("log a tempo run with warm-up, repeats by pace, cool-down, edit it, and view day ledger", async ({ page }) => {
  const createdIds: string[] = [];
  try {
    await page.goto("/log/run");
    await page.getByRole("button", { name: "TEMPO" }).click();
    await expect(page.getByRole("heading", { name: /One tempo run/ })).toBeVisible();

    // Warm-up: 1.5 km in 10:00
    await page.getByLabel("WARM-UP distance in km").fill("1.5");
    await page.getByLabel("WARM-UP duration").fill("10:00");

    // Repeat 1: 2 km at 5:00 /km (derives 10:00)
    await page.getByLabel("REPEAT 1 distance in km").fill("2");
    await page.getByLabel("REPEAT 1 pace per km").fill("5:00");

    // Add Repeat 2 — copies Repeat 1's distance and pace
    await page.getByRole("button", { name: "+ ADD REPEAT" }).click();
    await expect(page.getByLabel("REPEAT 2 distance in km")).toHaveValue("2");
    await expect(page.getByLabel("REPEAT 2 pace per km")).toHaveValue("5:00");

    // Cool-down: 1.5 km in 10:00
    await page.getByLabel("COOL-DOWN distance in km").fill("1.5");
    await page.getByLabel("COOL-DOWN duration").fill("10:00");

    // Auto-rolled-up totals: 7.00 km in 40:00 → 5:43 /KM
    await expect(page.getByTestId("pace")).toHaveText("5:43 /KM");
    await page.getByRole("button", { name: "SPICY" }).click();

    await page.getByRole("button", { name: /PRINT RECEIPT/ }).click();
    await expect(page.getByRole("heading", { name: /Printed/ })).toBeVisible();
    const id = new URL(page.url()).pathname.split("/").pop()!;
    createdIds.push(id);

    const mine = visible(page.locator("[aria-current=true]"));
    await expect(mine).toContainText("TEMPO RUN");
    await expect(mine).toContainText("40 MIN");
    await expect(mine).toContainText("7.00 KM · 5:43 /KM · FELT SPICY · NEW");

    const segments = mine.getByRole("list", { name: "Run segments" });
    await expect(segments).toContainText("WARM-UP");
    await expect(segments).toContainText("1.50 KM · 10:00 · 6:40 /KM");
    await expect(segments).toContainText("REPEAT 1");
    await expect(segments).toContainText("2.00 KM · 10:00 · 5:00 /KM");
    await expect(segments).toContainText("REPEAT 2");
    await expect(segments).toContainText("COOL-DOWN");

    // Edit: add a 3rd repeat and reprint.
    await page.getByRole("link", { name: /EDIT IT/ }).click();
    await expect(page.getByRole("heading", { name: /Fixing the/ })).toBeVisible();
    await expect(visible(page.getByLabel("REPEAT 1 distance in km"))).toHaveValue("2");
    await page.getByRole("button", { name: "+ ADD REPEAT" }).click();
    await page.getByRole("button", { name: /REPRINT RECEIPT/ }).click();
    await expect(page.getByRole("heading", { name: /Printed/ })).toBeVisible();
    const reprinted = visible(page.locator("[aria-current=true]"));
    await expect(reprinted).toContainText("50 MIN");
    await expect(reprinted).toContainText("REPEAT 3");

    // Day ledger shows the tempo run and its itemized segments.
    await page.getByRole("link", { name: /SEE TODAY'S LEDGER/ }).click();
    await expect(visible(page.getByText("TEMPO RUN")).first()).toBeVisible();
    await expect(page.getByRole("list", { name: "Run segments" }).first()).toContainText("REPEAT 3");
  } finally {
    for (const id of createdIds) await page.request.delete(`/api/activities/${id}`);
  }
});
