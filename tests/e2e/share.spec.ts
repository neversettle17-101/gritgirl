import { expect, test, type Locator } from "@playwright/test";

/**
 * Share the weekly statement: the Week page's SHARE button prints a PNG of
 * the week, hands it to the phone's share sheet (navigator.share, stubbed
 * here), offers it as a download, and copies a text summary. The image is
 * the signed-in user's own and needs a session.
 */

const visible = (l: Locator) => l.filter({ visible: true });

declare global {
  interface Window {
    __shared?: { files: { name: string; type: string; size: number }[]; title?: string; text?: string }[];
    __copied?: string[];
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__shared = [];
    window.__copied = [];
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: (data?: ShareData) => Boolean(data?.files?.length),
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data: ShareData) => {
        window.__shared!.push({
          files: (data.files ?? []).map((f) => ({ name: f.name, type: f.type, size: f.size })),
          title: data.title,
          text: data.text,
        });
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (t: string) => void window.__copied!.push(t) },
    });
  });
});

test("share this week: image to the share sheet, download, and copy summary", async ({ page }) => {
  await page.goto("/week");
  await expect(page.getByRole("heading", { name: /Weekly\s+statement/ })).toBeVisible();

  await visible(page.getByRole("button", { name: "SHARE THIS WEEK" })).click();
  const preview = visible(page.getByTestId("share-preview"));
  await expect(preview).toBeVisible();
  await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1080);
  expect(await preview.evaluate((img: HTMLImageElement) => img.naturalHeight)).toBe(1350);

  // Send: the PNG goes to the share sheet with the caption.
  await visible(page.getByLabel("CAPTION (OPTIONAL)")).fill("Week done.");
  await visible(page.getByRole("button", { name: "SEND IMAGE" })).click();
  await expect(visible(page.getByRole("status"))).toHaveText("Sent to the share sheet.");
  const shared = await page.evaluate(() => window.__shared!);
  expect(shared).toHaveLength(1);
  expect(shared[0]!.text).toBe("Week done.");
  expect(shared[0]!.files).toHaveLength(1);
  expect(shared[0]!.files[0]!.name).toMatch(/^grit-girl-week-\d{4}-\d{2}-\d{2}\.png$/);
  expect(shared[0]!.files[0]!.type).toBe("image/png");
  expect(shared[0]!.files[0]!.size).toBeGreaterThan(10_000);

  // Download fallback.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    visible(page.getByRole("link", { name: "DOWNLOAD PNG" })).click(),
  ]);
  expect(download.suggestedFilename()).toBe(shared[0]!.files[0]!.name);

  // Copy summary: caption, then the statement, no cycle data.
  await visible(page.getByRole("button", { name: "COPY SUMMARY" })).click();
  await expect(visible(page.getByRole("status"))).toHaveText("Summary copied.");
  const copied = await page.evaluate(() => window.__copied!);
  expect(copied[0]).toMatch(/^Week done\.\n\nGRIT GIRL · WEEKLY STATEMENT\n/);
  expect(copied[0]).toContain("ACTIVE DAYS");
  expect(copied[0]!.toLowerCase()).not.toMatch(/period|cycle/);
});

test("a past week shares that week", async ({ page }) => {
  await page.goto("/week?date=2026-01-07");
  await visible(page.getByRole("button", { name: "SHARE THIS WEEK" })).click();
  await expect(visible(page.getByTestId("share-preview"))).toBeVisible();
  await visible(page.getByRole("button", { name: "SEND IMAGE" })).click();
  await expect.poll(() => page.evaluate(() => window.__shared!.length)).toBe(1);
  const name = await page.evaluate(() => window.__shared![0]!.files[0]!.name);
  // Week starts default to Monday: 7 Jan 2026 is in the week of 5 Jan.
  expect(name).toBe("grit-girl-week-2026-01-05.png");
});

test("the share image needs a session", async ({ playwright, baseURL }) => {
  const signedIn = await playwright.request.newContext({ baseURL, storageState: "tests/e2e/.auth/user.json" });
  const ok = await signedIn.get("/api/share/week?date=2026-01-07");
  expect(ok.status()).toBe(200);
  expect(ok.headers()["content-type"]).toBe("image/png");
  expect(ok.headers()["cache-control"]).toContain("no-store");
  await signedIn.dispose();

  const anon = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const res = await anon.get("/api/share/week?date=2026-01-07");
  expect(res.status()).toBe(401);
  await anon.dispose();
});
