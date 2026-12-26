import { expect, test, type Page, type Locator } from "@playwright/test";

const SPRINGS = ["soft", "medium", "firm"] as const;

test.use({ viewport: { width: 1280, height: 900 } });

async function openLab(
  page: Page,
  spring: (typeof SPRINGS)[number] | "free",
  controlled = false,
) {
  if (controlled) {
    const start = new Date("2026-01-01T00:00:00Z");
    await page.clock.install({ time: start });
    await page.clock.pauseAt(new Date(start.getTime() + 100));
  }
  await page.goto(`/design-lab/rebound/?spring=${spring}`, {
    waitUntil: controlled ? "commit" : "load",
  });
  if (controlled) {
    await expect(page.locator(".desk-card").first()).toHaveCSS("opacity", "0");
    await page.evaluate(() => {
      for (const animation of document.getAnimations()) animation.pause();
    });
    await page.waitForSelector("astro-island[ssr]", { state: "detached" });
    await page.locator("body[inert]").waitFor({ state: "attached" });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.clock.runFor(1200);
  }
  await expect(page.locator(`[data-edge-spring="${spring}"]`)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator('.desk-rail-wrap[data-desk-entry="complete"]').waitFor();
}

async function push(rail: Locator, delta: number, momentum: boolean) {
  await rail.evaluate(
    (element, { delta, momentum }) => {
      const event = new WheelEvent("wheel", {
        deltaX: -delta,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperties(event, {
        momentum: { value: momentum },
        timeStamp: { value: performance.now() },
      });
      element.dispatchEvent(event);
    },
    { delta, momentum },
  );
}

async function paint(page: Page) {
  await page.clock.runFor(16);
}

for (const spring of SPRINGS) {
  test(`${spring} applies distance-proportional restoring force and settles without crossing the boundary`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await openLab(page, spring, true);
    const rail = page.locator(".desk-rail");
    // Compare decay from the actual displacement, since the initial input
    // meets different resistance at reading pace and at throwing speed.
    const remaining = async (distance: number) => {
      await push(rail, distance, false);
      await paint(page);
      const peak = (await rail.boundingBox())!.x;
      await page.clock.runFor(64);
      const current = (await rail.boundingBox())!.x;
      expect(current).toBeGreaterThan(0);
      expect(current).toBeLessThan(peak);
      return current / peak;
    };
    const large = await remaining(300);
    await page.keyboard.press("Escape");
    const small = await remaining(120);
    expect(large).toBeCloseTo(small, 2);
    let previous = (await rail.boundingBox())!.x;
    for (let frame = 0; frame < 20; frame += 1) {
      await paint(page);
      const current = (await rail.boundingBox())!.x;
      expect(current).toBeGreaterThanOrEqual(0);
      expect(current).toBeLessThan(previous);
      previous = current;
    }
    await page.clock.runFor(4000);
    expect((await rail.boundingBox())!.x).toBe(0);
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(0);
  });

  test(`${spring} keeps spring velocity continuous through momentum and gesture end`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await openLab(page, spring, true);
    const rail = page.locator(".desk-rail");
    for (let index = 0; index < 10; index += 1) {
      await push(rail, 20, false);
      await paint(page);
    }
    for (const delta of [16, 12, 8, 4]) {
      await push(rail, delta, true);
      await paint(page);
    }
    let previous = (await rail.boundingBox())!.x;
    let previousStep = 0;
    // This interval straddles the detector's idle end: no pause, restart from
    // rest, or release-time velocity discontinuity may appear in the paper.
    for (let frame = 0; frame < 8; frame += 1) {
      await paint(page);
      const current = (await rail.boundingBox())!.x;
      const step = previous - current;
      expect(current).toBeGreaterThan(0);
      expect(step).toBeGreaterThan(0);
      if (previousStep) {
        expect(step / previousStep).toBeGreaterThan(0.65);
        expect(step / previousStep).toBeLessThan(1.8);
      }
      previous = current;
      previousStep = step;
    }
    await page.clock.runFor(4000);
    expect((await rail.boundingBox())!.x).toBe(0);
  });

  test(`${spring} keeps offscreen inertia without clamping and hands inward travel back to native scrolling`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await openLab(page, spring, true);
    const rail = page.locator(".desk-rail");
    await push(rail, 2200, false);
    // Compare at the same point in the outward stroke, before the peak.
    for (let i = 0; i < 32; i++) {
      await paint(page);
      if ((await rail.boundingBox())!.x > 1200) break;
    }
    expect(
      await rail
        .locator(".desk-card")
        .evaluateAll((cards) =>
          cards.every(
            (card) => card.getBoundingClientRect().left >= innerWidth,
          ),
        ),
    ).toBe(true);
    let previous = (await rail.boundingBox())!.x;
    expect(previous).toBeGreaterThan(1200);
    for (let index = 0; index < 4; index += 1) {
      await push(rail, 400, true);
      await paint(page);
      const current = (await rail.boundingBox())!.x;
      expect(current).toBeGreaterThan(previous);
      previous = current;
    }
    await rail.evaluate((element) => {
      // Sample after the spring's frame step. Between frames, input first
      // integrates elapsed spring motion, so an older box is not the remainder.
      requestAnimationFrame(() => {
        const event = new WheelEvent("wheel", {
          deltaX: element.getBoundingClientRect().x + 80,
          bubbles: true,
          cancelable: true,
        });
        Object.defineProperties(event, {
          momentum: { value: false },
          timeStamp: { value: performance.now() },
        });
        element.dispatchEvent(event);
      });
    });
    await paint(page);
    expect((await rail.boundingBox())!.x).toBe(0);
    // Rendered transforms and native scrolling have different subpixel
    // precision. Preserve the fractional target even if 80px rounds down to 79.
    const native = await rail.evaluate((element) => element.scrollLeft);
    expect(Math.abs(native - 80)).toBeLessThanOrEqual(1);
    await push(rail, -0.25, false);
    await paint(page);
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(80);
    await page.clock.runFor(1000);
    expect((await rail.boundingBox())!.x).toBe(0);
  });
}

test("the reference preserves one-to-one free overscroll until the stream ends", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openLab(page, "free", true);
  const rail = page.locator(".desk-rail");
  await push(rail, 160, false);
  await paint(page);
  expect((await rail.boundingBox())!.x).toBe(160);
  let distance = 160;
  for (const delta of [16, 8, 4]) {
    await push(rail, delta, true);
    await paint(page);
    distance += delta;
    expect((await rail.boundingBox())!.x).toBe(distance);
  }
  await page.clock.runFor(2000);
  expect((await rail.boundingBox())!.x).toBe(0);
});

test("switching springs stops the old replay; manual wheel input takes over the next one", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openLab(page, "soft");
  const rail = page.locator(".desk-rail");
  await page.locator("[data-rebound-replay]").click();
  await expect
    .poll(async () => (await rail.boundingBox())!.x)
    .toBeGreaterThan(8);
  await page.locator('[data-edge-spring="medium"]').click();
  await expect.poll(async () => (await rail.boundingBox())!.x).toBe(0);
  const idle = await rail.evaluate(async (element) => {
    const positions: number[] = [];
    for (let index = 0; index < 30; index += 1) {
      const next = Promise.withResolvers<void>();
      requestAnimationFrame(() => next.resolve());
      await next.promise;
      positions.push(element.getBoundingClientRect().x);
    }
    return positions;
  });
  expect(idle.every((position) => position === 0)).toBe(true);
  await page.locator("[data-rebound-replay]").click();
  await expect
    .poll(async () => (await rail.boundingBox())!.x)
    .toBeGreaterThan(8);
  const bounds = (await rail.boundingBox())!;
  await page.mouse.move(bounds.x + 100, bounds.y + bounds.height / 2);
  await page.mouse.wheel(320, 0);
  await expect
    .poll(() => rail.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0);
  const before = await rail.evaluate((element) => element.scrollLeft);
  await rail.evaluate(async () => {
    for (let index = 0; index < 40; index += 1) {
      const next = Promise.withResolvers<void>();
      requestAnimationFrame(() => next.resolve());
      await next.promise;
    }
  });
  expect(await rail.evaluate((element) => element.scrollLeft)).toBe(before);
  expect((await rail.boundingBox())!.x).toBe(0);
});

test("reduced motion disables replay and rebound without disabling navigation", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openLab(page, "firm");
  await expect(page.locator("[data-rebound-replay]")).toBeDisabled();
  const rail = page.locator(".desk-rail");
  const bounds = (await rail.boundingBox())!;
  await page.mouse.move(100, bounds.y + bounds.height / 2);
  await page.mouse.wheel(-160, 0);
  expect((await rail.boundingBox())!.x).toBe(0);
  await rail.locator('.desk-card[aria-current="true"]').focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => rail.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0);
});
