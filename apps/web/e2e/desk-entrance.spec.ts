import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    deskEntranceFrames: { opacity: number; left: number; right: number }[];
  }
}

test.use({ viewport: { width: 1280, height: 800 } });

async function prepareEntranceClock(page: Page) {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const start = new Date("2026-01-01T00:00:00Z");
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 100));
}

async function loadPendingDesk(page: Page) {
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.locator(".desk-card").first()).toHaveCSS("opacity", "0");
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.pause();
  });
  await page.waitForSelector("astro-island[ssr]", { state: "detached" });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

test("an empty desk receives paper from the right before settling", async ({
  page,
}) => {
  await prepareEntranceClock(page);
  await page.addInitScript(() => {
    window.deskEntranceFrames = [];
    const sample = () => {
      const card = document.querySelector(".desk-card");
      if (card) {
        const box = card.getBoundingClientRect();
        window.deskEntranceFrames.push({
          opacity: Number(getComputedStyle(card).opacity),
          left: box.left,
          right: box.right,
        });
      }
      // Parser/network startup must not exhaust the observation window before
      // the paper exists; stop when the actual entrance has finished.
      if (
        document.querySelector<HTMLElement>(".desk-rail-wrap")?.dataset
          .deskEntry !== "complete"
      )
        requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await loadPendingDesk(page);
  await page.clock.runFor(1200);
  await page.locator('.desk-rail-wrap[data-desk-entry="complete"]').waitFor();
  const samples = await page.evaluate(() => window.deskEntranceFrames);
  expect(
    samples.some((sample) => sample.opacity === 1 && sample.left > 1280),
  ).toBe(true);
  expect(
    samples.some(
      (sample) =>
        sample.opacity === 1 && sample.left > 700 && sample.left < 1280,
    ),
  ).toBe(true);
  const card = page.locator(".desk-card").first();
  await expect(card).toHaveCSS("opacity", "1");
  const box = await card.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThan(1280);
});

test("a late-hydrating homepage still throws its cards onto the desk", async ({
  page,
}) => {
  await prepareEntranceClock(page);
  await page.route("**/_astro/DeskApp.*.js", async (route) => {
    await page.clock.runFor(2200);
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  await page.waitForSelector("astro-island[ssr]", { state: "detached" });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(page.locator("body")).toHaveAttribute("inert", "");
  await expect(page.locator(".desk-card").first()).toHaveCSS("opacity", "0");
  await page.clock.runFor(160);
  await expect(page.locator(".desk-rail-wrap")).toHaveAttribute(
    "data-desk-entry",
    "playing",
  );
  expect(
    (await page.locator(".desk-card").first().boundingBox())!.x,
  ).toBeGreaterThan(1280);
  await page.clock.runFor(1200);
  await expect(page.locator(".desk-rail-wrap")).toHaveAttribute(
    "data-desk-entry",
    "complete",
  );
  await expect(page.locator("body")).not.toHaveAttribute("inert", "");
  await page.locator(".desk-card").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

for (const { phase, elapsed } of [
  { phase: "pending", elapsed: 32 },
  { phase: "playing", elapsed: 360 },
]) {
  test(`input during ${phase} arrival is discarded, not replayed`, async ({
    page,
  }) => {
    await prepareEntranceClock(page);
    await loadPendingDesk(page);
    await page.clock.runFor(elapsed);
    const rail = page.locator(".desk-rail");
    await expect(page.locator(".desk-rail-wrap")).toHaveAttribute(
      "data-desk-entry",
      phase,
    );
    await page.mouse.move(750, 300);
    await page.mouse.wheel(640, 0);
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await page.mouse.click(750, 300);
    await page.mouse.down();
    await page.mouse.move(950, 360, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator(".desk-rail-wrap")).toHaveAttribute(
      "data-desk-entry",
      phase,
    );
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("[data-reset-placements]")).toHaveCount(0);
    await expect(page.locator(".desk-app :focus")).toHaveCount(0);
    await expect(page).toHaveURL("/");

    await page.clock.runFor(1200);
    await expect(page.locator(".desk-rail-wrap")).toHaveAttribute(
      "data-desk-entry",
      "complete",
    );
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("[data-reset-placements]")).toHaveCount(0);
    const card = rail.locator(".desk-card").first();
    await card.focus();
    await expect(card).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
  });
}

test("reduced motion exposes settled paper without waiting for an entrance", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const card = page.locator(".desk-card").first();
  await expect(card).toHaveCSS("opacity", "1");
  const box = await card.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThan(1280);
  await card.click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("the static desk stays readable when JavaScript is disabled", async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 1280, height: 800 },
    reducedMotion: "no-preference",
  });
  try {
    const page = await context.newPage();
    await page.goto("/");
    const card = page.locator(".desk-card").first();
    await expect(card).toHaveCSS("opacity", "1");
    const href = await card.getAttribute("href");
    await card.click();
    await expect(page).toHaveURL(new URL(href!, page.url()).toString());
    await expect(page.locator("article h1")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("failed hydration reveals working static article links", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/_astro/*.js", (route) => route.abort());
  await page.goto("/");
  const card = page.locator(".desk-card").first();
  await expect(card).toHaveCSS("opacity", "1");
  await expect(card).toHaveCSS("pointer-events", "auto");
  const href = await card.getAttribute("href");
  await card.click();
  await expect(page).toHaveURL(new URL(href!, page.url()).toString());
  await expect(page.locator("article h1")).toBeVisible();
});

test("wheel input is ignored until arrival ends and article round-trips do not replay it", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.locator('.desk-rail-wrap[data-desk-entry="playing"]').waitFor();
  await page.mouse.move(400, 150);
  await page.mouse.wheel(80, 0);
  const rail = page.locator(".desk-rail");
  expect(await rail.evaluate((element) => element.scrollLeft)).toBe(0);
  await page.locator('.desk-rail-wrap[data-desk-entry="complete"]').waitFor();
  await page.mouse.wheel(80, 0);
  await expect
    .poll(() => rail.evaluate((element) => element.scrollLeft))
    .toBe(80);
  const card = rail.locator(".desk-card").first();
  await page.evaluate(async () => {
    const frame = Promise.withResolvers<void>();
    requestAnimationFrame(() => requestAnimationFrame(() => frame.resolve()));
    await frame.promise;
  });
  // WebKit's automation scrollIntoView can move a transformed layout box
  // before pointerdown. Use the visible position a reader actually clicks.
  const visible = await card.boundingBox();
  await page.mouse.click(
    visible!.x + visible!.width / 2,
    visible!.y + visible!.height / 2,
  );
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".article-sheet-overlay")).toHaveCount(0);
  await expect(card).toHaveCSS("opacity", "1");
  // Normal unplaced-card opening may centre the rail. It must not fly in again.
  const returned = await card.boundingBox();
  expect(returned!.x + returned!.width).toBeLessThan(1280);
  expect(returned!.x).toBeGreaterThanOrEqual(0);
});

test("a press begun on incoming paper cannot activate a card after landing", async ({
  page,
}) => {
  await prepareEntranceClock(page);
  await loadPendingDesk(page);
  await page.clock.runFor(360);
  const card = page.locator(".desk-card").first();
  const box = await card.boundingBox();
  expect(box!.x).toBeGreaterThan(0);
  expect(box!.x + box!.width).toBeLessThan(1280);
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await expect(page.locator(".desk-rail-wrap")).toHaveAttribute(
    "data-desk-entry",
    "playing",
  );
  await page.clock.runFor(1200);
  await page.mouse.up();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("[data-reset-placements]")).toHaveCount(0);
  await expect(page).toHaveURL("/");
  const landed = await card.boundingBox();
  await page.mouse.click(
    landed!.x + landed!.width / 2,
    landed!.y + landed!.height / 2,
  );
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("a wheel gesture started during arrival cannot leak through after landing", async ({
  page,
}) => {
  await prepareEntranceClock(page);
  await loadPendingDesk(page);
  await page.clock.runFor(740);
  const rail = page.locator(".desk-rail");
  await page.mouse.move(600, 300);
  for (let packet = 0; packet < 24; packet += 1) {
    await page.mouse.wheel(80 * 0.9 ** packet, 0);
    await page.clock.runFor(16);
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(0);
  }
  await expect(page.locator(".desk-rail-wrap")).toHaveAttribute(
    "data-desk-entry",
    "complete",
  );
  await page.clock.runFor(500);
  await page.mouse.wheel(80, 0);
  await expect
    .poll(() => rail.evaluate((element) => element.scrollLeft))
    .toBe(80);
});

test("stalled fonts cannot leave the desk permanently locked", async ({
  page,
}) => {
  await prepareEntranceClock(page);
  // Leave requests pending rather than failing fast: font readiness never settles.
  await page.route("**/*.woff2", () => {});
  await page.goto("/", { waitUntil: "commit" });
  await page.waitForSelector("astro-island[ssr]", { state: "detached" });
  await page.clock.runFor(300);
  await expect(page.locator(".desk-rail-wrap")).toHaveAttribute(
    "data-desk-entry",
    "pending",
  );
  await page.clock.runFor(1200);
  await expect(page.locator(".desk-rail-wrap")).toHaveAttribute(
    "data-desk-entry",
    "complete",
  );
  const card = page.locator(".desk-card").first();
  await expect(card).toHaveCSS("opacity", "1");
  await card.focus();
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
});

test.describe("touch arrival", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("a swipe begun while locked stays inert through landing; a new swipe works", async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "Requires native Chromium CDP touch input",
    );
    await prepareEntranceClock(page);
    await loadPendingDesk(page);
    await page.clock.runFor(300);
    const rail = page.locator(".desk-rail");
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y: 400 }],
      });
    try {
      await touch("touchStart", 330);
      for (let step = 1; step <= 3; step += 1) {
        await touch("touchMove", 330 - step * 35);
        await page.clock.runFor(16);
      }
      expect(await rail.evaluate((element) => element.scrollLeft)).toBe(0);
      await page.clock.runFor(1000);
      for (let step = 4; step <= 7; step += 1) {
        await touch("touchMove", 330 - step * 35);
        await page.clock.runFor(16);
      }
      await touch("touchEnd");
      expect(await rail.evaluate((element) => element.scrollLeft)).toBe(0);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await touch("touchStart", 330);
      for (let step = 1; step <= 7; step += 1) {
        await touch("touchMove", 330 - step * 35);
        await page.clock.runFor(16);
      }
      await touch("touchEnd");
      await expect
        .poll(() => rail.evaluate((element) => element.scrollLeft))
        .toBeGreaterThan(100);
    } finally {
      await cdp.detach();
    }
  });
});
