import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
async function settle(page: Page) {
  await page.goto("/");
  await page.locator('.desk-rail-wrap[data-desk-entry="complete"]').waitFor();
  await page.mouse.move(640, 400);
}

test.use({ viewport: { width: 1280, height: 800 } });

test("CSS lighting fallback keeps wheel navigation usable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type,
      ...args
    ) {
      if (type === "webgl2") return null;
      return getContext.call(this, type, ...args);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await settle(page);
  await expect(page.locator(".desk")).not.toHaveAttribute(
    "data-desk-renderer",
    "shader",
  );
  const rail = page.locator(".desk-rail");
  const before = await rail.evaluate((element) => element.scrollLeft);
  await page.mouse.wheel(0, 240);
  await expect
    .poll(() => rail.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(before);
  await expect(page.locator(".desk-card").first()).toBeVisible();
});

test("line and page wheel units use browser-independent dimensions", async ({
  page,
}) => {
  await settle(page);
  const rail = page.locator(".desk-rail");
  const lineDelta = await rail.evaluate((element) => {
    const before = element.scrollLeft;
    element.dispatchEvent(
      new WheelEvent("wheel", {
        deltaY: 1,
        deltaMode: WheelEvent.DOM_DELTA_LINE,
        bubbles: true,
        cancelable: true,
      }),
    );
    return element.scrollLeft - before;
  });
  expect(lineDelta).toBe(16);

  const pageDelta = await rail.evaluate((element) => {
    const before = element.scrollLeft;
    element.dispatchEvent(
      new WheelEvent("wheel", {
        deltaY: 100,
        deltaMode: WheelEvent.DOM_DELTA_PAGE,
        bubbles: true,
        cancelable: true,
      }),
    );
    return element.scrollLeft - before;
  });
  expect(pageDelta).toBeGreaterThan(lineDelta);
});
