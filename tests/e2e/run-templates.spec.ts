import { expect, test, type Locator } from "@playwright/test";
import { clockFields, expectClock, fillClock } from "./clock";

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
    await fillClock(clockFields(page, "Duration"), "1:27:00");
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

test("log a tempo run with warm-up, run+recover repeats by pace, cool-down, edit it, and view day ledger", async ({ page }) => {
  const createdIds: string[] = [];
  try {
    await page.goto("/log/run");
    await page.getByRole("button", { name: "TEMPO" }).click();
    await expect(page.getByRole("heading", { name: /One tempo run/ })).toBeVisible();

    // Warm-up: 1.5 km in 10:00
    await page.getByLabel("WARM-UP distance in km").fill("1.5");
    await fillClock(clockFields(page, "WARM-UP duration"), "10:00");

    // Repeat 1: 2 km at 5:00 /km (derives 10:00) + 0.4 km recover in 2:30
    await page.getByLabel("REPEAT 1 RUN distance in km").fill("2");
    await fillClock(clockFields(page, "REPEAT 1 RUN pace per km"), "5:00");
    await page.getByLabel("REPEAT 1 RECOVER distance in km").fill("0.4");
    await fillClock(clockFields(page, "REPEAT 1 RECOVER duration"), "2:30");

    // Add Repeat 2 — copies Repeat 1's run and recover values
    await page.getByRole("button", { name: "+ ADD REPEAT" }).click();
    await expect(page.getByLabel("REPEAT 2 RUN distance in km")).toHaveValue("2");
    await expectClock(clockFields(page, "REPEAT 2 RUN pace per km"), "5:00");
    await expect(page.getByLabel("REPEAT 2 RECOVER distance in km")).toHaveValue("0.4");
    await expectClock(clockFields(page, "REPEAT 2 RECOVER duration"), "2:30");

    // Cool-down: 1.5 km in 10:00
    await page.getByLabel("COOL-DOWN distance in km").fill("1.5");
    await fillClock(clockFields(page, "COOL-DOWN duration"), "10:00");

    // Auto-rolled-up totals: 7.80 km in 45:00 → 5:46 /KM
    await expect(page.getByTestId("pace")).toHaveText("5:46 /KM");
    await page.getByRole("button", { name: "SPICY" }).click();

    await page.getByRole("button", { name: /PRINT RECEIPT/ }).click();
    await expect(page.getByRole("heading", { name: /Printed/ })).toBeVisible();
    const id = new URL(page.url()).pathname.split("/").pop()!;
    createdIds.push(id);

    const mine = visible(page.locator("[aria-current=true]"));
    await expect(mine).toContainText("TEMPO RUN");
    await expect(mine).toContainText("45 MIN");
    await expect(mine).toContainText("7.80 KM · 5:46 /KM · FELT SPICY · NEW");

    const segments = mine.getByRole("list", { name: "Run segments" });
    await expect(segments).toContainText("WARM-UP");
    await expect(segments).toContainText("1.50 KM · 10:00 · 6:40 /KM");
    await expect(segments).toContainText("REPEAT 1");
    await expect(segments).toContainText("2.00 KM · 10:00 · 5:00 /KM");
    await expect(segments).toContainText("RECOVERY 1");
    await expect(segments).toContainText("0.40 KM · 2:30 · 6:15 /KM");
    await expect(segments).toContainText("REPEAT 2");
    await expect(segments).toContainText("RECOVERY 2");
    await expect(segments).toContainText("COOL-DOWN");

    // Edit: add a 3rd repeat (copies run + recover) and reprint.
    await page.getByRole("link", { name: /EDIT IT/ }).click();
    await expect(page.getByRole("heading", { name: /Fixing the/ })).toBeVisible();
    await expect(visible(page.getByLabel("REPEAT 1 RUN distance in km"))).toHaveValue("2");
    await expectClock(clockFields(page, "REPEAT 1 RECOVER duration", visible), "2:30");
    await page.getByRole("button", { name: "+ ADD REPEAT" }).click();
    await page.getByRole("button", { name: /REPRINT RECEIPT/ }).click();
    await expect(page.getByRole("heading", { name: /Printed/ })).toBeVisible();
    const reprinted = visible(page.locator("[aria-current=true]"));
    await expect(reprinted).toContainText("58 MIN");
    await expect(reprinted).toContainText("REPEAT 3");
    await expect(reprinted).toContainText("RECOVERY 3");

    // Day ledger shows the tempo run and its itemized segments.
    await page.getByRole("link", { name: /SEE TODAY'S LEDGER/ }).click();
    await expect(visible(page.getByText("TEMPO RUN")).first()).toBeVisible();
    await expect(page.getByRole("list", { name: "Run segments" }).first()).toContainText("REPEAT 3");
    await expect(page.getByRole("list", { name: "Run segments" }).first()).toContainText("RECOVERY 3");
  } finally {
    for (const id of createdIds) await page.request.delete(`/api/activities/${id}`);
  }
});
