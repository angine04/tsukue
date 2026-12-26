import { expect, test, type Page } from "@playwright/test";
async function settle(page: Page) {
  await page.goto("/");
  await page.locator('.desk-rail-wrap[data-desk-entry="complete"]').waitFor();
  const viewport = page.viewportSize()!;
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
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
  const position = () => rail.evaluate((element) => element.scrollLeft);
  const send = (mode: number) =>
    rail.evaluate((element, mode) => {
      element.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: 1,
          deltaMode: mode,
          bubbles: true,
          cancelable: true,
        }),
      );
    }, mode);
  await send(1);
  await expect.poll(position).toBe(16);
  const end = await rail.evaluate(
    (element) => element.scrollWidth - element.clientWidth,
  );
  await send(2);
  await expect.poll(position).toBe(end);
  // A single Page wheel notch at the edge isn't a screen-wide fling.
  await send(2);
  await expect.poll(async () => (await rail.boundingBox())!.x).toBeLessThan(-1);
  expect(Math.abs((await rail.boundingBox())!.x)).toBeLessThan(60);
  await expect(page.locator("[data-desk-distance-record]")).toBeHidden();
});

test("wheel notches accumulate, carry the paper shadow and reverse without snapping", async ({
  page,
}) => {
  await settle(page);
  const rail = page.locator(".desk-rail");
  const position = () => rail.evaluate((element) => element.scrollLeft);
  const canvas = page.locator(".desk-lighting-canvas");
  const shader = await canvas.isVisible();
  const snapshot = rail.evaluate(
    (element) =>
      new Promise<{ x: number; shadow: string; canvas: string }>((resolve) => {
        element.addEventListener(
          "scroll",
          () => {
            const card = element.querySelector(".desk-card")!;
            resolve({
              x: element.scrollLeft,
              shadow: getComputedStyle(card).boxShadow,
              canvas: getComputedStyle(
                document.querySelector(".desk-lighting-canvas")!,
              ).visibility,
            });
          },
          { once: true },
        );
      }),
  );
  await page.mouse.wheel(0, 120);
  await page.mouse.wheel(0, 120);
  await page.mouse.wheel(0, 120);
  const moving = await snapshot;
  expect(moving.x).toBeGreaterThan(0);
  expect(moving.x).toBeLessThan(360);
  expect(moving.shadow).not.toBe("none");
  expect(moving.canvas).toBe("hidden");
  await expect.poll(position).toBe(360);
  if (shader) await expect(canvas).toBeVisible();
  await page.mouse.wheel(0, -120);
  await expect.poll(position).toBe(240);
});

test("vertical mouse wheel can throw all paper past either end and record the peak", async ({
  page,
}) => {
  await settle(page);
  const rail = page.locator(".desk-rail");
  const score = page.locator("[data-desk-distance-record]");
  const end = await rail.evaluate(
    (element) => element.scrollWidth - element.clientWidth,
  );
  for (const direction of [-1, 1]) {
    if (direction === 1) {
      await page.mouse.wheel(0, end);
      await expect
        .poll(() => rail.evaluate((element) => element.scrollLeft))
        .toBe(end);
    }
    await page.mouse.wheel(0, direction * 2400);
    await expect
      .poll(async () => -direction * (await rail.boundingBox())!.x, {
        intervals: [10],
      })
      .toBeGreaterThan(900);
    await expect(score).toBeVisible();
    await expect.poll(async () => (await rail.boundingBox())!.x).toBe(0);
    expect(
      Number(await score.getAttribute("data-desk-distance-current")),
    ).toBeGreaterThan(500);
  }
});

test.describe("touch input", () => {
  test.use({ hasTouch: true });

  test("phone controls stay clear of the card across rotation, reading and return", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await settle(page);
    const buttons = page.locator(".desk-scroll-label");
    await expect(buttons.last()).toBeInViewport({ ratio: 1 });
    await buttons.last().tap();
    const card = page.locator(".desk-card").nth(1);
    const centered = () =>
      card.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return Math.abs(box.x + box.width / 2 - innerWidth / 2);
      });
    await expect.poll(centered).toBeLessThan(2);
    await page.setViewportSize({ width: 568, height: 320 });
    await expect.poll(centered).toBeLessThan(2);
    const box = (await card.boundingBox())!;
    const header = (await page.locator(".desk-header").boundingBox())!;
    const footer = (await page.locator(".desk-rail-footer").boundingBox())!;
    expect(box.y).toBeGreaterThan(header.y + header.height);
    expect(box.y + box.height).toBeLessThan(footer.y);
    const href = await card.getAttribute("href");
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page).toHaveURL(new URL(href!, page.url()).toString());
    await page.locator(".sheet-back").tap();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(centered).toBeLessThan(2);
    await buttons.first().tap();
    await expect
      .poll(() =>
        page.locator(".desk-rail").evaluate((element) => element.scrollLeft),
      )
      .toBe(0);
  });

  test("tablet contact after a wheel step does not jump before a native swipe", async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "Native multi-event touch input uses CDP",
    );
    await page.setViewportSize({ width: 820, height: 1180 });
    await settle(page);
    const rail = page.locator(".desk-rail");
    const position = () => rail.evaluate((element) => element.scrollLeft);
    await page.mouse.wheel(0, 120);
    await expect.poll(position).toBe(120);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y: 550 }],
      });
    try {
      await touch("touchStart", 510);
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      expect(await position()).toBe(120);
      for (let x = 480; x >= 300; x -= 30) await touch("touchMove", x);
      await touch("touchEnd");
      await expect.poll(position).toBeGreaterThan(200);
      await expect
        .poll(() =>
          rail.evaluate((element) => {
            const box = element
              .querySelector('.desk-card[aria-current="true"]')!
              .getBoundingClientRect();
            return Math.abs(box.x + box.width / 2 - innerWidth / 2);
          }),
        )
        .toBeLessThan(2);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.locator("[data-reset-placements]")).toHaveCount(0);
      const before = await position();
      await page.mouse.wheel(0, -80);
      await expect.poll(position).toBe(before - 80);
    } finally {
      await cdp.detach();
    }
  });
});
