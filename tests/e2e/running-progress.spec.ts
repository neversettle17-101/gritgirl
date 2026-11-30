import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

/** Real authenticated persistence + navigation, using isolated historical weeks. */
test("running progress includes saved runs, updates after edits, and excludes walks", async ({ page }) => {
  const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const docs = [
    { id: ids[0], type: "running", date: "2001-01-01", durationSec: 1800, distanceM: 5000 },
    { id: ids[1], type: "running", date: "2001-01-08", durationSec: 2100, distanceM: 6000 },
    { id: ids[2], type: "running", date: "2001-01-09", durationSec: 600 },
    { id: ids[3], type: "walking", date: "2001-01-08", durationSec: 3600, distanceM: 10000 },
  ];
  try {
    for (const doc of docs) expect((await page.request.post("/api/activities", { data: doc })).ok()).toBeTruthy();
    await page.goto(`/activities/${ids[1]}`);
    await page.getByRole("link", { name: "VIEW RUNNING PROGRESS" }).click();
    await expect(page.getByRole("heading", { name: "Running progress" })).toBeVisible();
    const table = page.getByRole("table", { name: "Running week by week" });
    const row = table.getByRole("row").filter({ hasText: "8 – 14 JAN" });
    await expect(row).toContainText("6.00 KM");
    await expect(row).toContainText("2 RUNS");
    await expect(row).toContainText("45 MIN");
    await expect(row).toContainText("5:50 /km");
    await expect(row).toContainText("1 WITHOUT DISTANCE");
    await expect(page.getByTestId("progress-chart")).toBeVisible();
    expect((await page.request.put(`/api/activities/${ids[1]}`, { data: { ...docs[1], distanceM: 7000 } })).ok()).toBeTruthy();
    await page.reload();
    await expect(row).toContainText("7.00 KM");
    expect((await page.request.delete(`/api/activities/${ids[1]}`)).ok()).toBeTruthy();
    await page.reload();
    await expect(row).not.toContainText("7.00 KM");
    await page.getByRole("link", { name: "Back to progress" }).click();
    await expect(page.getByRole("region", { name: "Running progress" })).toBeVisible();
    await page.getByRole("link", { name: "Progress for running" }).click();
    await expect(page.getByRole("heading", { name: "Running progress" })).toBeVisible();
  } finally {
    for (const id of ids) await page.request.delete(`/api/activities/${id}`);
  }
});
