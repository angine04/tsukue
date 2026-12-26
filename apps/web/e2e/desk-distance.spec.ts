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
  await expect(page.locator(recordSelector)).toBeHidden();
  await page.mouse.wheel(-120, 0);
  await returnToDesk(page);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), RECORD_KEY),
  ).toBeNull();
  await expect(page.locator(recordSelector)).toBeHidden();

  await page.mouse.wheel(-2400, 0);
  await expect(page.locator(recordSelector)).toBeVisible();
  await returnToDesk(page);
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
  await expect(page.locator(recordSelector)).toBeHidden();
  expect(
    await page.evaluate((key) => localStorage.getItem(key), RECORD_KEY),
  ).toBe(String(best));
  await page.mouse.move(640, 400);
  // Clearing the screen alone is no longer a score, but the spring must
  // still let the entire rail pass the edge.
  await page.mouse.wheel(-1650, 0);
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll(".desk-card")).every(
      (card) => card.getBoundingClientRect().left >= innerWidth + 480,
    ),
  );
  await expect(page.locator(recordSelector)).toBeHidden();
  await returnToDesk(page);
  await expect(page.locator(recordSelector)).toBeHidden();
  await page.mouse.wheel(-1800, 0);
  await expect(page.locator(recordSelector)).toBeVisible();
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
  await page.mouse.wheel(-2400, 0);
  await expect(page.locator(recordSelector)).toBeVisible();
  await returnToDesk(page);
  const best = await page
    .locator(recordSelector)
    .getAttribute("data-desk-distance-record");
  // Locator.click can scroll a transformed card before pointerdown. Click
  // the visible paper where it returned, not a newly scrolled layout box.
  const card = page.locator('.desk-card[data-kind="article"]').first();
  const box = (await card.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(recordSelector)).toHaveAttribute(
    "data-desk-distance-record",
    best!,
  );
});

test("feedback appears in flight, expires after return, and a new throw cancels the old dismissal", async ({
  page,
}) => {
  const start = new Date("2026-01-01T00:00:00Z");
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 100));
  await page.goto("/", { waitUntil: "commit" });
  await page.waitForSelector("astro-island[ssr]", { state: "detached" });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.clock.runFor(1200);
  await expect(page.locator(recordSelector)).toBeHidden();
  await page.mouse.move(640, 400);
  await page.mouse.wheel(-2400, 0);
  await page.clock.runFor(16);
  await expect(page.locator(recordSelector)).toBeHidden();
  await page.clock.runFor(288);
  await expect(page.locator(recordSelector)).toBeVisible();
  const rail = page.locator(".desk-rail");
  expect(
    await rail.evaluate((element) =>
      Number.parseFloat(element.style.getPropertyValue("--rail-edge-x")),
    ),
  ).toBeGreaterThan(0);
  await page.clock.runFor(3200);
  await returnToDesk(page);
  await expect(page.locator(recordSelector)).toBeVisible();

  await page.mouse.wheel(-2400, 0);
  await page.clock.runFor(1600);
  await expect(page.locator(recordSelector)).toBeVisible();
  await page.clock.runFor(2400);
  await returnToDesk(page);
  await expect(page.locator(recordSelector)).toBeVisible();
  const best = await page.evaluate(
    (key) => localStorage.getItem(key),
    RECORD_KEY,
  );
  await page.clock.runFor(2000);
  await expect(page.locator(recordSelector)).toBeHidden();
  expect(
    await page.evaluate((key) => localStorage.getItem(key), RECORD_KEY),
  ).toBe(best);
});

test("this throw's live record increases independently of an unbeaten best and never counts down", async ({
  page,
}) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, "5000"),
    RECORD_KEY,
  );
  const start = new Date("2026-01-01T00:00:00Z");
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 100));
  await page.goto("/", { waitUntil: "commit" });
  await page.waitForSelector("astro-island[ssr]", { state: "detached" });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.clock.runFor(1200);
  await page.mouse.move(640, 400);
  const feedback = page.locator(recordSelector);
  const current = async () =>
    Number(await feedback.getAttribute("data-desk-distance-current"));
  await page.mouse.wheel(-2400, 0);
  await page.clock.runFor(448);
  await expect(feedback).toBeVisible();
  const first = await current();
  expect(first).toBeGreaterThan(500);
  expect(first).toBeLessThan(5000);
  await expect(feedback).toHaveAttribute("data-desk-distance-record", "5000");
  await expect(feedback).toContainText(first.toLocaleString("en"));
  await expect(feedback).toContainText((5000).toLocaleString("en"));
  const rail = page.locator(".desk-rail");
  const offset = () =>
    rail.evaluate((element) =>
      Number.parseFloat(element.style.getPropertyValue("--rail-edge-x")),
    );
  const initialOffset = await offset();

  await page.clock.runFor(80);
  const returning = await current();
  expect(await offset()).toBeLessThan(initialOffset);
  expect(returning).toBe(first);
  await page.mouse.wheel(-2400, 0);
  await page.clock.runFor(448);
  const outward = await current();
  expect(outward).toBeGreaterThan(returning);
  await page.clock.runFor(2800);
  await returnToDesk(page);
  const result = await current();
  expect(result).toBe(outward);
  expect(result).toBeLessThan(5000);
  await expect(feedback).toContainText(result.toLocaleString("en"));
  await expect(feedback).toHaveAttribute("data-desk-distance-record", "5000");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), RECORD_KEY),
  ).toBe("5000");
  await page.clock.runFor(4000);
  await expect(feedback).toBeHidden();
});
