import { expect, test } from "@playwright/test";

declare global {
  interface Window {
    deskSelectionDocument: string;
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(
    () => !document.querySelector("astro-island[ssr]"),
  );
  const first = page.locator('.desk-card[data-kind="article"]').first();
  await first.focus();
  await expect(first).toHaveAttribute("aria-current", "true");
  await expect
    .poll(() =>
      first.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const rail = element.closest(".desk-rail")!.getBoundingClientRect();
        return Math.abs(box.x + box.width / 2 - rail.x - rail.width / 2);
      }),
    )
    .toBeLessThan(2);
  await page.evaluate(() => {
    window.deskSelectionDocument = "same desk";
  });
  await page.mouse.move(180, 180);
  await page.mouse.wheel(90, 0);
  await expect
    .poll(() =>
      page.locator(".desk-rail").evaluate((element) => element.scrollLeft),
    )
    .toBeGreaterThan(80);
});

test("one click centres and opens a fully visible offset card", async ({
  page,
}) => {
  const card = page.locator('.desk-card[aria-current="true"]');
  const href = await card.getAttribute("href");
  const point = await card.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const rail = element.closest(".desk-rail")!.getBoundingClientRect();
    return {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
      distance: Math.abs(box.x + box.width / 2 - rail.x - rail.width / 2),
    };
  });
  expect(point.distance).toBeGreaterThan(20);

  // Locator.click() can scroll the rail first, changing the card's visibility.
  await page.mouse.click(point.x, point.y);
  await expect(page.locator(".article-sheet-overlay")).toBeVisible();
  await expect(page).toHaveURL(new URL(href!, page.url()).toString());
  expect(await page.evaluate(() => window.deskSelectionDocument)).toBe(
    "same desk",
  );
  await expect
    .poll(() =>
      page.locator(".desk-slot[data-expanded]").evaluate((element) => {
        const box = element.getBoundingClientRect();
        const rail = element.closest(".desk-rail")!.getBoundingClientRect();
        return Math.abs(box.x + box.width / 2 - rail.x - rail.width / 2);
      }),
    )
    .toBeLessThan(2);
});

test("one click opens a fully visible card even when another card is nearest", async ({
  page,
}) => {
  const card = page
    .locator('.desk-card[data-kind="article"]:not([aria-current="true"])')
    .first();
  const href = await card.getAttribute("href");
  const point = await card.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const rail = element.closest(".desk-rail")!.getBoundingClientRect();
    return {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
      visible:
        box.left >= Math.max(0, rail.left) &&
        box.right <= Math.min(innerWidth, rail.right) &&
        box.top >= Math.max(0, rail.top) &&
        box.bottom <= Math.min(innerHeight, rail.bottom),
    };
  });
  expect(point.visible).toBe(true);
  await page.mouse.click(point.x, point.y);
  await expect(page.locator(".article-sheet-overlay")).toBeVisible();
  await expect(page).toHaveURL(new URL(href!, page.url()).toString());
  expect(await page.evaluate(() => window.deskSelectionDocument)).toBe(
    "same desk",
  );
  await expect
    .poll(() =>
      page.locator(".desk-slot[data-expanded]").evaluate((element) => {
        const box = element.getBoundingClientRect();
        const rail = element.closest(".desk-rail")!.getBoundingClientRect();
        return Math.abs(box.x + box.width / 2 - rail.x - rail.width / 2);
      }),
    )
    .toBeLessThan(2);
});

test.describe("clipped cards", () => {
  // Keep this pointer-clipping case independent of native touch snapping.
  test.use({ viewport: { width: 800, height: 800 } });

  test("a clipped card only centres, even if focus reveals it before release", async ({
    page,
  }) => {
    const card = page.locator('.desk-card[data-kind="article"]').first();
    const href = await card.getAttribute("href");
    const toClip = await card.evaluate(
      (element) => Math.max(0, element.getBoundingClientRect().left) + 24,
    );
    await page.mouse.wheel(toClip, 0);
    await expect
      .poll(() =>
        card.evaluate((element) => element.getBoundingClientRect().left),
      )
      .toBeLessThan(0);
    await page.locator(".desk-rail").focus();
    const point = await card.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const rail = element.closest(".desk-rail")!.getBoundingClientRect();
      return {
        x: (box.x + box.width / 2 + rail.x + rail.width / 2) / 2,
        y: box.y + box.height / 2,
      };
    });
    expect(
      await card.evaluate(
        (element, point) =>
          document.elementFromPoint(point.x, point.y)?.closest(".desk-card") ===
          element,
        point,
      ),
    ).toBe(true);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await card.focus();
    await expect
      .poll(() =>
        card.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const rail = element.closest(".desk-rail")!.getBoundingClientRect();
          return Math.abs(box.x + box.width / 2 - rail.x - rail.width / 2);
        }),
      )
      .toBeLessThan(2);
    expect(
      await card.evaluate(
        (element, point) =>
          document.elementFromPoint(point.x, point.y)?.closest(".desk-card") ===
          element,
        point,
      ),
    ).toBe(true);
    await page.mouse.up();
    await expect(page).toHaveURL(new URL("/", page.url()).toString());
    await expect(page.locator(".article-sheet-overlay")).toHaveCount(0);
    await expect(card).toHaveAttribute("aria-current", "true");

    const centre = await card.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    await page.mouse.click(centre.x, centre.y);
    await expect(page.locator(".article-sheet-overlay")).toBeVisible();
    await expect(page).toHaveURL(new URL(href!, page.url()).toString());
  });
});
