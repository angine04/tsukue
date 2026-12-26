import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    deskWheelEvents: { deltaX: number; prevented: boolean }[];
  }
}

async function clockedDesk(page: Page) {
  const start = new Date("2026-01-01T00:00:00Z");
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 100));
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.locator(".desk-card").first()).toHaveCSS("opacity", "0");
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.pause();
  });
  await page.waitForSelector("astro-island[ssr]", { state: "detached" });
  await page.locator("body[inert]").waitFor({ state: "attached" });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.clock.runFor(1200);
  await expect(page.locator(".desk-rail-wrap")).toHaveAttribute(
    "data-desk-entry",
    "complete",
  );
  return page.locator(".desk-rail");
}

// Observe real hit testing and preventDefault, but sample at a known frame.
// A round trip to the test runner can outlast a small edge deflection.
async function nativeWheelFrame(page: Page, deltaX: number) {
  const count = await page.evaluate(() => window.deskWheelEvents.length);
  await page.mouse.wheel(deltaX, 0);
  await expect
    .poll(() => page.evaluate(() => window.deskWheelEvents.length))
    .toBeGreaterThan(count);
  await page.clock.runFor(16);
}

async function wheel(page: Page, deltaX: number, momentum?: boolean) {
  await page.locator(".desk-rail").evaluate(
    (surface, { deltaX, momentum }) => {
      const event = new WheelEvent("wheel", {
        deltaX,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(event, "timeStamp", { value: performance.now() });
      if (momentum !== undefined)
        Object.defineProperty(event, "momentum", { value: momentum });
      surface.dispatchEvent(event);
    },
    { deltaX, momentum },
  );
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.deskWheelEvents = [];
    document.addEventListener(
      "wheel",
      (event) => {
        window.deskWheelEvents.push({
          deltaX: event.deltaX,
          prevented: event.defaultPrevented,
        });
      },
      { passive: true },
    );
  });
  await page.goto("/");
  await page.waitForFunction(
    () => !document.querySelector("astro-island[ssr]"),
  );
  await page.locator('.desk-rail-wrap[data-desk-entry="complete"]').waitFor();
  await page.mouse.move(180, 180);
});

test("owns outward horizontal wheel gestures at both rail edges", async ({
  page,
}) => {
  const rail = page.locator(".desk-rail");
  for (const end of [false, true]) {
    await rail.evaluate(async (element, atEnd) => {
      // Let responsive rail geometry settle before exercising its boundary.
      let stable = 0;
      let previousWidth = -1;
      for (let frame = 0; frame < 60 && stable < 3; frame += 1) {
        element.scrollLeft = atEnd ? element.scrollWidth : 0;
        await new Promise<number>((resolve) => requestAnimationFrame(resolve));
        const width = element.scrollWidth;
        const edge = atEnd ? width - element.clientWidth : 0;
        stable =
          width === previousWidth && Math.abs(element.scrollLeft - edge) < 1
            ? stable + 1
            : 0;
        previousWidth = width;
      }
    }, end);
    await expect
      .poll(() =>
        rail.evaluate(
          (element, atEnd) =>
            atEnd
              ? element.scrollWidth - element.clientWidth - element.scrollLeft
              : element.scrollLeft,
          end,
        ),
      )
      .toBeLessThan(1);
    const before = await rail.evaluate((element) => element.scrollLeft);
    const count = await page.evaluate(() => window.deskWheelEvents.length);
    await page.mouse.wheel(end ? 160 : -160, 0);
    await expect
      .poll(() => page.evaluate(() => window.deskWheelEvents.length))
      .toBeGreaterThan(count);
    const wheel = await page.evaluate(() => window.deskWheelEvents.at(-1)!);
    // Cancelling the browser's default action matters even when the rail cannot move.
    expect(wheel.prevented).toBe(true);
    expect(wheel.deltaX).toBe(end ? 160 : -160);
    expect(await rail.evaluate((element) => element.scrollLeft)).toBeCloseTo(
      before,
      0,
    );
    await expect(page).toHaveURL(/\/$/);
  }
});

test("leaves vertical edge scrolling and pinch zoom to the browser", async ({
  page,
}) => {
  const rail = page.locator(".desk-rail");
  await rail.evaluate((element) => {
    element.scrollLeft = 0;
  });
  await page.mouse.wheel(0, -160);
  await expect
    .poll(() => page.evaluate(() => window.deskWheelEvents.length))
    .toBeGreaterThan(0);
  expect(
    await page.evaluate(() => window.deskWheelEvents.at(-1)!.prevented),
  ).toBe(false);
  const zoom = await rail.evaluate((element) => {
    const event = new WheelEvent("wheel", {
      deltaX: 100,
      deltaY: 100,
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(zoom).toBe(false);
});

test("fine horizontal wheel input moves paper evenly without catch-up steps", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    const frame = Promise.withResolvers<void>();
    requestAnimationFrame(() => requestAnimationFrame(() => frame.resolve()));
    await frame.promise;
  });
  const rail = page.locator(".desk-rail");
  const card = rail.locator(".desk-card").first();
  const centre = () =>
    card.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.left + bounds.width / 2;
    });
  let previous = await centre();
  const responses: number[] = [];
  for (let step = 0; step < 6; step += 1) {
    const before = await rail.evaluate((element) => element.scrollLeft);
    await page.mouse.wheel(1, 0);
    await expect
      .poll(() => rail.evaluate((element) => element.scrollLeft))
      .toBeGreaterThan(before);
    await page.evaluate(async () => {
      const frame = Promise.withResolvers<void>();
      requestAnimationFrame(() => requestAnimationFrame(() => frame.resolve()));
      await frame.promise;
    });
    const after = await rail.evaluate((element) => element.scrollLeft);
    const current = await centre();
    responses.push((previous - current) / (after - before));
    previous = current;
  }
  // Equal fine input must move paper evenly, not pause its fan then catch up.
  expect(Math.min(...responses)).toBeGreaterThan(0.9);
  expect(Math.max(...responses) - Math.min(...responses)).toBeLessThan(0.05);
});

test("retains fractional wheel input and returns fully to the starting edge", async ({
  page,
}) => {
  const movement = await page.locator(".desk-rail").evaluate((element) => {
    element.scrollLeft = 0;
    const positions: number[] = [];
    for (const direction of [1, -1]) {
      for (let step = 0; step < 8; step += 1)
        element.dispatchEvent(
          new WheelEvent("wheel", {
            deltaX: direction * 0.25,
            bubbles: true,
            cancelable: true,
          }),
        );
      positions.push(element.scrollLeft);
    }
    return positions;
  });
  expect(movement[0]).toBeCloseTo(2, 6);
  expect(movement[1]).toBeCloseTo(0, 6);
});

test.describe("rail boundary feedback", () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.locator('.desk-rail-wrap[data-desk-entry="complete"]').waitFor();
  });

  test("the same outward travel stays close at reading pace but throws the paper on a fast flick", async ({
    page,
  }) => {
    const rail = await clockedDesk(page);
    const record = page.locator("[data-desk-distance-record]");
    const push = async (interval: number, packet: number) => {
      let peak = 0;
      for (let travelled = 0; travelled < 2400; travelled += packet) {
        await wheel(page, -packet, false);
        await page.clock.runFor(interval);
        peak = Math.max(peak, (await rail.boundingBox())!.x);
      }
      // A strong burst can still be travelling after its last packet.
      for (let i = 0; i < 16; i++) {
        await page.clock.runFor(16);
        peak = Math.max(peak, (await rail.boundingBox())!.x);
      }
      return peak;
    };

    const gentle = await push(96, 120);
    expect(gentle).toBeGreaterThan(0);
    expect(gentle).toBeLessThan(60);
    await expect(record).toBeHidden();
    await page.clock.runFor(3000);
    expect((await rail.boundingBox())!.x).toBe(0);

    // The rail moves freely even if the gesture never earns a score.
    const brisk = await push(16, 150);
    expect(brisk).toBeGreaterThan(1300);
    await expect(record).toBeHidden();
    await page.clock.runFor(3000);

    const fast = await push(16, 200);
    expect(fast).toBeGreaterThan(900);
    await expect(record).toBeVisible();
    await page.clock.runFor(3000);
    expect((await rail.boundingBox())!.x).toBe(0);
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(0);
  });

  test("one large wheel packet carries paper through visible frames and yields immediately on reversal", async ({
    page,
  }) => {
    const rail = await clockedDesk(page);
    const card = rail.locator(".desk-card").first();
    const origin = (await card.boundingBox())!.x;
    await wheel(page, -2400, false);
    let previous = origin;
    for (let i = 0; i < 7; i++) {
      await page.clock.runFor(16);
      const left = (await card.boundingBox())!.x;
      expect(left).toBeGreaterThan(previous);
      expect(left).toBeLessThan(1280);
      expect(left - previous).toBeLessThan(240);
      previous = left;
    }
    await expect(page.locator("[data-desk-distance-record]")).toBeHidden();
    await wheel(page, 100, false);
    for (let i = 0; i < 12; i++) {
      await page.clock.runFor(16);
      const left = (await card.boundingBox())!.x;
      expect(left).toBeLessThan(previous);
      previous = left;
    }
    await page.clock.runFor(2500);
    expect((await rail.boundingBox())!.x).toBe(0);
    await expect(page.locator("[data-desk-distance-record]")).toBeHidden();
  });

  test("off-desk combos count fresh swipes, not packets, and expire with the score", async ({
    page,
  }) => {
    await clockedDesk(page);
    const score = page.locator("[data-desk-distance-record]");
    const combo = score.locator(".desk-combo");
    const flick = async (distance: number, momentum = false) => {
      await wheel(page, -distance, momentum);
      await page.clock.runFor(16);
    };

    await flick(1800);
    await page.clock.runFor(320);
    await expect(score).toBeVisible();
    await flick(260);
    await flick(180, true);
    await flick(100, true);
    await expect(combo).toBeHidden();
    await flick(650);
    await expect(combo).toBeHidden();
    await flick(480);
    // Enough effort for a first hit, not a new stamp.
    await expect(combo).toBeHidden();
    await flick(500);
    await expect(combo).toHaveText("2× Combo");
    await flick(200, true);
    await expect(combo).toHaveText("2× Combo");
    await page.clock.runFor(2500);
    const position = (await score.locator("strong").boundingBox())!;
    const card = (await page.locator(".desk-card").first().boundingBox())!;
    expect(position.y + position.height).toBeLessThan(card.y);

    await flick(120);
    await expect(combo).toHaveText("2× Combo");
    await page.clock.runFor(300);
    // A throw that earned the initial slip doesn't clear the combo margin.
    await flick(1800);
    await page.clock.runFor(416);
    await expect(combo).toHaveText("2× Combo");
    await flick(2200);
    await page.clock.runFor(320);
    await expect(combo).toHaveText("3× Combo");
    await page.clock.runFor(300);
    await flick(120);
    await expect(combo).toHaveText("3× Combo");
    await flick(2200);
    await page.clock.runFor(320);
    await expect(combo).toHaveText("4× Combo");
    await page.clock.runFor(6000);
    await expect(score).toBeHidden();
    await flick(1800);
    await page.clock.runFor(320);
    await expect(score).toBeVisible();
    await expect(combo).toBeHidden();
  });

  test("homepage overflow restores continuously through momentum and gesture end without restarting", async ({
    page,
  }) => {
    const rail = await clockedDesk(page);
    await wheel(page, -160, false);
    await page.clock.runFor(32);
    const displaced = (await rail.boundingBox())!.x;
    expect(displaced).toBeGreaterThan(0);
    await wheel(page, 0, true);
    await page.clock.runFor(16);
    const restoring = (await rail.boundingBox())!.x;
    expect(restoring).toBeLessThan(displaced);
    await wheel(page, -20, true);
    await page.clock.runFor(16);
    let previous = (await rail.boundingBox())!.x;
    expect(previous).toBeGreaterThan(restoring);
    let previousStep = 0;
    for (let frame = 0; frame < 8; frame += 1) {
      await page.clock.runFor(16);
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
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(0);
  });

  test("a legacy-browser fling crosses the native boundary using its inertia tail", async ({
    page,
  }) => {
    const rail = await clockedDesk(page);
    await rail.evaluate((element) => (element.scrollLeft = 470));
    await page.clock.runFor(32);
    const packets = [
      ...Array<number>(6).fill(48),
      ...Array.from({ length: 24 }, (_, index) => 48 * 0.82 ** (index + 1)),
    ];
    let peak = 0;
    for (const [index, delta] of packets.entries()) {
      await wheel(page, -delta);
      await page.clock.runFor(33);
      if (index === 5)
        expect(
          await rail.evaluate((element) => element.scrollLeft),
        ).toBeGreaterThan(0);
      peak = Math.max(peak, (await rail.boundingBox())!.x);
    }
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(0);
    expect(peak).toBeGreaterThan(0);
    await page.clock.runFor(1800);
    expect((await rail.boundingBox())!.x).toBe(0);
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(0);
  });

  test("the fixed viewport keeps receiving native wheel input after the rail leaves the pointer", async ({
    page,
  }) => {
    const rail = await clockedDesk(page);
    await page.mouse.move(180, 180);
    await nativeWheelFrame(page, -650);
    await page.clock.runFor(144);
    const firstPush = (await rail.boundingBox())!.x;
    expect(firstPush).toBeGreaterThan(200);
    await page.mouse.move(181, 181);
    await nativeWheelFrame(page, -650);
    expect((await rail.boundingBox())!.x).toBeGreaterThan(firstPush);
    await page.clock.runFor(3000);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(await page.evaluate(() => document.documentElement.clientWidth));
    await expect.poll(async () => (await rail.boundingBox())!.x).toBe(0);
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(0);
    await expect(page).toHaveURL(/\/$/);
  });

  test("placed paper retains its pose through offscreen spring travel and later input", async ({
    page,
  }) => {
    const rail = await clockedDesk(page);
    const first = page.locator(".desk-card").first();
    const placed = page.locator(".desk-card").nth(1);
    const original = (await placed.boundingBox())!;
    await page.mouse.move(
      original.x + original.width / 2,
      original.y + original.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      original.x + original.width / 2 - 650,
      original.y + original.height / 2,
      { steps: 8 },
    );
    await page.clock.runFor(32);
    await page.mouse.up();
    await page.clock.runFor(32);
    await expect(page.locator("[data-reset-placements]")).toBeVisible();
    const firstBox = (await first.boundingBox())!;
    expect((await placed.boundingBox())!.x).toBeLessThan(firstBox.x - 100);
    const placedBox = (await placed.boundingBox())!;
    const relative = placedBox.x - firstBox.x;
    await wheel(page, -2600, false);
    await page.clock.runFor(304);
    expect(
      await page
        .locator(".desk-card")
        .evaluateAll((cards) =>
          cards.every(
            (card) => card.getBoundingClientRect().left >= innerWidth,
          ),
        ),
    ).toBe(true);
    let previous = (await rail.boundingBox())!.x;
    expect(previous).toBeGreaterThan(1600);
    for (let packet = 0; packet < 4; packet += 1) {
      await wheel(page, -400, true);
      await page.clock.runFor(16);
      const current = (await rail.boundingBox())!.x;
      expect(current).toBeGreaterThan(previous);
      previous = current;
    }
    expect(
      (await placed.boundingBox())!.x - (await first.boundingBox())!.x,
    ).toBeCloseTo(relative, 1);
    await page.clock.runFor(4000);
    expect((await rail.boundingBox())!.x).toBe(0);
    expect((await placed.boundingBox())!.x).toBeCloseTo(placedBox.x, 1);
    // A straggling native inertia packet is not a new hand gesture.
    await wheel(page, -40, true);
    await page.clock.runFor(16);
    expect((await rail.boundingBox())!.x).toBe(0);
    await wheel(page, -40, false);
    await page.clock.runFor(16);
    expect((await rail.boundingBox())!.x).toBeGreaterThan(0);
    expect((await rail.boundingBox())!.x).toBeLessThanOrEqual(40);
  });

  test("right-edge offscreen spring travel accepts inertia and immediate inward takeover", async ({
    page,
  }) => {
    const rail = await clockedDesk(page);
    await rail.evaluate(
      (element) => (element.scrollLeft = element.scrollWidth),
    );
    await page.clock.runFor(32);
    const end = await rail.evaluate((element) => element.scrollLeft);
    const right = await page
      .locator(".desk-card")
      .evaluateAll((cards) =>
        Math.max(...cards.map((card) => card.getBoundingClientRect().right)),
      );
    await wheel(page, right + 1200, false);
    await page.clock.runFor(304);
    expect(
      await page
        .locator(".desk-card")
        .evaluateAll((cards) =>
          cards.every((card) => card.getBoundingClientRect().right < 0),
        ),
    ).toBe(true);
    const hidden = (await rail.boundingBox())!.x;
    await wheel(page, 400, true);
    await page.clock.runFor(32);
    const continuing = (await rail.boundingBox())!.x;
    expect(continuing).toBeLessThan(hidden);
    // Sample and interrupt at the same physics time, after the frame's update.
    const handoff = await rail.evaluateHandle((element) => {
      const result = { before: 0, after: 0 };
      requestAnimationFrame(() => {
        result.before = element.getBoundingClientRect().x;
        const event = new WheelEvent("wheel", {
          deltaX: -100,
          bubbles: true,
          cancelable: true,
        });
        Object.defineProperties(event, {
          momentum: { value: true },
          timeStamp: { value: performance.now() },
        });
        element.dispatchEvent(event);
        result.after = element.getBoundingClientRect().x;
      });
      return result;
    });
    await page.clock.runFor(16);
    const controlled = await handoff.jsonValue();
    await handoff.dispose();
    expect(controlled.after).toBeCloseTo(controlled.before + 100, 2);
    await page.clock.runFor(4000);
    expect((await rail.boundingBox())!.x).toBe(0);
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(end);
  });

  for (const end of [false, true]) {
    test(`the ${end ? "right" : "left"} edge visibly stretches and returns without scrolling away`, async ({
      page,
    }) => {
      const rail = await clockedDesk(page);
      await rail.evaluate((element, atEnd) => {
        element.scrollLeft = atEnd ? element.scrollWidth : 0;
      }, end);
      const scroll = await rail.evaluate((element) => element.scrollLeft);
      const origin = (await rail.boundingBox())!.x;
      const direction = end ? -1 : 1;
      await nativeWheelFrame(page, end ? 160 : -160);
      const travel = ((await rail.boundingBox())!.x - origin) * direction;
      expect(travel).toBeGreaterThan(8);
      expect(travel).toBeLessThan(32);
      await page.clock.runFor(2500);
      await expect
        .poll(async () => Math.abs((await rail.boundingBox())!.x - origin))
        .toBeLessThan(0.1);
      expect(await rail.evaluate((element) => element.scrollLeft)).toBe(scroll);
      await expect(page).toHaveURL(/\/$/);
    });
  }

  test("reversing input resumes scrolling and preserves subsequent fine movement", async ({
    page,
  }) => {
    const rail = page.locator(".desk-rail");
    await page.mouse.wheel(-160, 0);
    await expect
      .poll(async () => (await rail.boundingBox())!.x)
      .toBeGreaterThan(8);
    await page.mouse.wheel(320, 0);
    await expect
      .poll(() => rail.evaluate((element) => element.scrollLeft))
      .toBeGreaterThan(0);
    expect(Math.abs((await rail.boundingBox())!.x)).toBeLessThan(0.1);
    const resumed = await rail.evaluate((element) => element.scrollLeft);
    await rail.evaluate((element) => {
      for (let index = 0; index < 4; index += 1)
        element.dispatchEvent(
          new WheelEvent("wheel", {
            deltaX: 0.25,
            bubbles: true,
            cancelable: true,
          }),
        );
    });
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(
      resumed + 1,
    );
    const scroll = await rail.evaluate((element) => element.scrollLeft);
    await page.evaluate(async () => {
      const done = Promise.withResolvers<void>();
      let remaining = 40;
      const sample = () => {
        if (--remaining === 0) done.resolve();
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      await done.promise;
    });
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(scroll);
  });

  test("reduced motion keeps the edge stationary without releasing history gestures", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const rail = page.locator(".desk-rail");
    await page.mouse.wheel(-160, 0);
    await expect
      .poll(() => page.evaluate(() => window.deskWheelEvents.length))
      .toBeGreaterThan(0);
    expect((await rail.boundingBox())!.x).toBe(0);
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(0);
    expect(
      await page.evaluate(() => window.deskWheelEvents.at(-1)!.prevented),
    ).toBe(true);
  });

  test("clicking stretched paper opens the selected article, not the neighbour", async ({
    page,
  }) => {
    const rail = await clockedDesk(page);
    const card = rail.locator(".desk-card").first();
    const href = await card.getAttribute("href");
    await nativeWheelFrame(page, -160);
    expect((await rail.boundingBox())!.x).toBeGreaterThan(8);
    const box = await card.boundingBox();
    await page.mouse.click(box!.x + box!.width - 12, box!.y + box!.height / 2);
    await page.clock.resume();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page).toHaveURL(new URL(href!, page.url()).toString());
    await page.keyboard.press("Escape");
    await expect(page.locator(".article-sheet-overlay")).toHaveCount(0);
    expect(Math.abs((await rail.boundingBox())!.x)).toBeLessThan(0.1);
  });
});
