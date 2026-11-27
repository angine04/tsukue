import { expect, test } from "@playwright/test";

declare global {
  interface Window {
    deskWheelEvents: { deltaX: number; prevented: boolean }[];
  }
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
