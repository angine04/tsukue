import { expect, test, type Page } from "@playwright/test";

const RECORD_KEY = "tsukue:desk-distance-record:v1";
const recordSelector = "[data-desk-distance-record]";
test.use({
  viewport: { width: 1280, height: 800 },
  reducedMotion: "no-preference",
});

async function settle(page: Page) {
  await page.goto("/");
  await page.locator('.desk-rail-wrap[data-desk-entry="complete"]').waitFor();
  await page.mouse.move(640, 400);
}
async function returnToDesk(page: Page) {
  await page.waitForFunction(
    () =>
      (Number.parseFloat(
        document
          .querySelector<HTMLElement>(".desk-rail")!
          .style.getPropertyValue("--rail-edge-x"),
      ) || 0) === 0,
  );
}

test("only a fully off-screen throw unlocks a record, which survives reload and shorter throws", async ({
  page,
}) => {
  await settle(page);
  await expect(page.locator(recordSelector)).toHaveCount(0);
  await page.mouse.wheel(-120, 0);
  await returnToDesk(page);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), RECORD_KEY),
  ).toBeNull();
  await expect(page.locator(recordSelector)).toHaveCount(0);

  await page.mouse.wheel(-1800, 0);
  await expect(page.locator(recordSelector)).toBeVisible();
  const best = Number(
    await page
      .locator(recordSelector)
      .getAttribute("data-desk-distance-record"),
  );
  expect(best).toBeGreaterThan(500);
  await expect(page.locator(recordSelector)).toContainText(
    best.toLocaleString("en"),
  );
  expect(
    await page.evaluate((key) => localStorage.getItem(key), RECORD_KEY),
  ).toBe(String(best));

  await page.reload();
  await page.locator('.desk-rail-wrap[data-desk-entry="complete"]').waitFor();
  await expect(page.locator(recordSelector)).toHaveAttribute(
    "data-desk-distance-record",
    String(best),
  );
  await page.mouse.move(640, 400);
  await page.mouse.wheel(-1000, 0);
  await returnToDesk(page);
  await expect(page.locator(recordSelector)).toHaveAttribute(
    "data-desk-distance-record",
    String(best),
  );
  expect(
    await page.evaluate((key) => localStorage.getItem(key), RECORD_KEY),
  ).toBe(String(best));
});

test("denied storage keeps an in-memory record without breaking article reading", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Storage denied", "SecurityError");
      },
    });
  });
  await settle(page);
  await page.mouse.wheel(-1800, 0);
  await expect(page.locator(recordSelector)).toBeVisible();
  const best = await page
    .locator(recordSelector)
    .getAttribute("data-desk-distance-record");
  await page.locator('.desk-card[data-kind="article"]').first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(recordSelector)).toHaveAttribute(
    "data-desk-distance-record",
    best!,
  );
});
