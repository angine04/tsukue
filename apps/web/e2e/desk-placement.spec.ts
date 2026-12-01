import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

test.use({ hasTouch: true });

async function settleDesk(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.waitForFunction(
    () => !document.querySelector("astro-island[ssr]"),
  );
  // A stable box during the hidden pre-entry delay is not an interactive card.
  await page.locator('.desk-rail-wrap[data-desk-entry="complete"]').waitFor();
  return page.locator('.desk-card[data-kind="article"]').first();
}

async function center(card: Locator) {
  const box = await card.boundingBox();
  expect(box).not.toBeNull();
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
}

async function pose(card: Locator) {
  return card.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return { x: box.x, y: box.y };
  });
}

test("mouse placement stays at release and reset restores pose without rail movement", async ({
  page,
}) => {
  const card = await settleDesk(page);
  const rail = page.locator(".desk-rail");
  await rail.evaluate((element) => (element.scrollLeft = 0));
  const initial = await pose(card);
  const url = page.url();
  const point = await center(card);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 70, point.y + 45, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator("[data-reset-placements]")).toBeVisible();
  await expect(page.locator(".article-sheet-overlay")).toHaveCount(0);
  await expect(page).toHaveURL(url);
  await expect
    .poll(async () => {
      const moved = await pose(card);
      return Math.max(
        Math.abs(moved.x - initial.x - 70),
        Math.abs(moved.y - initial.y - 45),
      );
    })
    .toBeLessThan(0.1);
  const railScroll = await rail.evaluate((element) => element.scrollLeft);
  await page.locator("[data-reset-placements]").click();
  await expect(page.locator("[data-reset-placements]")).toHaveCount(0);
  await expect.poll(() => pose(card)).toEqual(initial);
  expect(await rail.evaluate((element) => element.scrollLeft)).toBe(railScroll);
});

test("placed cards reopen and close at their saved pose; a short click still opens", async ({
  page,
}) => {
  const card = await settleDesk(page);
  const href = await card.getAttribute("href");
  const original = await pose(card);
  const initialPoint = await center(card);
  await page.mouse.move(initialPoint.x, initialPoint.y);
  await page.mouse.down();
  await page.mouse.move(initialPoint.x + 70, initialPoint.y + 45, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const current = await pose(card);
      return Math.max(
        Math.abs(current.x - original.x - 70),
        Math.abs(current.y - original.y - 45),
      );
    })
    .toBeLessThan(0.1);
  const placed = await pose(card);
  const point = await center(card);
  await page.mouse.click(point.x, point.y);
  await expect(page.locator(".article-sheet-overlay")).toBeVisible();
  await expect(page).toHaveURL(new URL(href!, page.url()).toString());
  await page.keyboard.press("Escape");
  await expect(page.locator(".article-sheet-overlay")).toHaveCount(0);
  await expect
    .poll(async () => {
      const returned = await pose(card);
      return Math.max(
        Math.abs(returned.x - placed.x),
        Math.abs(returned.y - placed.y),
      );
    })
    .toBeLessThan(0.1);

  const clickPoint = await center(card);
  await page.mouse.move(clickPoint.x, clickPoint.y);
  await page.mouse.down();
  await page.mouse.move(clickPoint.x + 2, clickPoint.y + 2);
  await page.mouse.up();
  await expect(page.locator(".article-sheet-overlay")).toBeVisible();
});

test("native touch scroll still works after mouse placement and reset", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Requires native Chromium CDP touch input",
  );
  const card = await settleDesk(page);
  const point = await center(card);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 70, point.y + 45, { steps: 8 });
  await page.mouse.up();
  const reset = page.locator("[data-reset-placements]");
  await expect(reset).toBeVisible();

  const rail = page.locator(".desk-rail");
  const railBox = await rail.boundingBox();
  expect(railBox).not.toBeNull();
  const touchX = railBox!.x + railBox!.width / 2;
  const touchY = railBox!.y + railBox!.height / 2;
  await rail.evaluate((element) => (element.scrollLeft = 0));
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: touchX + 120, y: touchY }],
    });
    for (let step = 1; step <= 5; step++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: touchX + 120 - step * 48, y: touchY }],
      });
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve()),
          ),
      );
    }
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect
      .poll(() => rail.evaluate((element) => element.scrollLeft))
      .toBeGreaterThan(0);
    const resetPoint = await center(reset);
    await page.touchscreen.tap(resetPoint.x, resetPoint.y);
    await expect(page.locator("[data-reset-placements]")).toHaveCount(0);
    await expect(page.locator(".article-sheet-overlay")).toHaveCount(0);
  } finally {
    await cdp.detach();
  }
});

test("keyboard focus stays on a placed edge card when scrolling cannot centre it", async ({
  page,
}) => {
  const first = await settleDesk(page);
  const card = page.locator('.desk-card[data-kind="article"]').last();
  const href = await card.getAttribute("href");
  const distance = (element: Element) => {
    const box = element.getBoundingClientRect();
    const rail = element.closest(".desk-rail")!.getBoundingClientRect();
    return Math.abs(box.x + box.width / 2 - rail.x - rail.width / 2);
  };
  await card.focus();
  await expect.poll(() => card.evaluate(distance)).toBeLessThan(2);
  const point = await center(card);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 450, point.y, { steps: 16 });
  await page.mouse.up();
  await expect(page.locator("[data-reset-placements]")).toBeVisible();
  await page.keyboard.press("Home");
  await expect.poll(() => first.evaluate(distance)).toBeLessThan(2);
  await card.focus();
  const focusedFrames = await card.evaluate(
    (element) =>
      new Promise<boolean[]>((resolve) => {
        const samples: boolean[] = [];
        const sample = () => {
          samples.push(element.getAttribute("aria-current") === "true");
          if (samples.length === 60) resolve(samples);
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }),
  );
  expect(focusedFrames.every(Boolean)).toBe(true);
  await page.keyboard.press("Enter");
  await expect(page.locator(".article-sheet-overlay")).toBeVisible();
  await expect(page).toHaveURL(new URL(href!, page.url()).toString());
});

test("dragged paper stays aligned throughout expansion and collapse", async ({
  page,
}) => {
  await settleDesk(page);
  const card = page.locator('.desk-card[data-kind="article"]').nth(1);
  const point = await center(card);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x - 120, point.y - 60, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator("[data-reset-placements]")).toBeVisible();
  const opening = card.evaluate(
    (element) =>
      new Promise<number>((resolve) => {
        let source = element.getBoundingClientRect();
        const sample = () => {
          const sheet = document.querySelector(".article-sheet");
          if (sheet) {
            const box = sheet.getBoundingClientRect();
            resolve(
              Math.max(
                Math.abs(box.x - source.x),
                Math.abs(box.y - source.y),
                Math.abs(box.width - source.width),
                Math.abs(box.height - source.height),
              ),
            );
          } else {
            source = element.getBoundingClientRect();
            requestAnimationFrame(sample);
          }
        };
        requestAnimationFrame(sample);
      }),
  );
  const movedPoint = await center(card);
  await page.mouse.click(movedPoint.x, movedPoint.y);
  expect(await opening).toBeLessThan(2);
  await expect
    .poll(() =>
      page.locator(".article-sheet").evaluate((element) => {
        const box = element.getBoundingClientRect();
        return Math.max(
          Math.abs(box.width - (element as HTMLElement).offsetWidth),
          Math.abs(box.height - (element as HTMLElement).offsetHeight),
        );
      }),
    )
    .toBeLessThan(0.5);
  const closing = page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const differences: number[] = [];
        const sample = () => {
          const sheet = document.querySelector(".article-sheet");
          const card = document.querySelector(
            '.desk-card[aria-current="true"]',
          );
          if (sheet && card) {
            const from = sheet.getBoundingClientRect();
            const to = card.getBoundingClientRect();
            differences.push(
              Math.max(
                Math.abs(from.x - to.x),
                Math.abs(from.y - to.y),
                Math.abs(from.width - to.width),
                Math.abs(from.height - to.height),
              ),
            );
          } else if (!sheet && differences.length > 0) {
            resolve(differences);
            return;
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }),
  );
  await page.locator(".sheet-back").click();
  expect(Math.max(...(await closing))).toBeLessThan(2);
});

for (const input of ["mouse", "touch"] as const) {
  test(`placed clipped-edge paper opens on one ${input} activation without moving the rail`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const card = await settleDesk(page);
    const href = await card.getAttribute("href");
    const rail = page.locator(".desk-rail");
    const point = await center(card);
    const initial = await pose(card);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x - initial.x - 40, point.y, { steps: 16 });
    await page.mouse.up();
    await expect(page.locator("[data-reset-placements]")).toBeVisible();
    await expect
      .poll(() =>
        card.evaluate((element) =>
          Math.abs(element.getBoundingClientRect().left),
        ),
      )
      .toBeLessThan(0.1);
    await page.mouse.move(400, 150);
    await page.mouse.wheel(40, 0);
    await expect
      .poll(() =>
        card.evaluate((element) => element.getBoundingClientRect().left),
      )
      .toBeLessThan(0);
    await page.evaluate(async () => {
      const frame = Promise.withResolvers<void>();
      requestAnimationFrame(() => requestAnimationFrame(() => frame.resolve()));
      await frame.promise;
    });
    const placed = await pose(card);
    const scroll = await rail.evaluate((element) => element.scrollLeft);
    const click = await center(card);
    if (input === "touch") await page.touchscreen.tap(click.x, click.y);
    else await page.mouse.click(click.x, click.y);
    await expect(page.locator(".article-sheet-overlay")).toBeVisible();
    await expect(page).toHaveURL(new URL(href!, page.url()).toString());
    await page.keyboard.press("Escape");
    await expect(page.locator(".article-sheet-overlay")).toHaveCount(0);
    await expect
      .poll(async () => {
        const returned = await pose(card);
        return Math.abs(returned.x - placed.x);
      })
      .toBeLessThan(0.1);
    expect(await rail.evaluate((element) => element.scrollLeft)).toBe(scroll);
  });
}

for (const reducedMotion of [false, true]) {
  test(`edge dragging resists and returns to the boundary, reduced motion ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({
      reducedMotion: reducedMotion ? "reduce" : "no-preference",
    });
    const card = await settleDesk(page);
    const initial = await pose(card);
    const point = await center(card);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x - initial.x - 120, point.y, { steps: 16 });
    await expect
      .poll(() =>
        card.evaluate((element) => element.getBoundingClientRect().left),
      )
      .toBeLessThan(-1);
    const overrun = -(await pose(card)).x;
    expect(overrun).toBeLessThan(120);
    await page.mouse.up();
    if (reducedMotion) {
      await page.evaluate(async () => {
        const frame = Promise.withResolvers<void>();
        requestAnimationFrame(() =>
          requestAnimationFrame(() => frame.resolve()),
        );
        await frame.promise;
      });
      expect(Math.abs((await pose(card)).x)).toBeLessThan(0.1);
    } else {
      await expect
        .poll(async () => Math.abs((await pose(card)).x))
        .toBeLessThan(0.1);
    }
    expect(initial.x - (await pose(card)).x).toBeGreaterThan(100);
    await expect(page.locator(".article-sheet-overlay")).toHaveCount(0);
  });
}
