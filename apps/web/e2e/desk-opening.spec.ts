import { expect, test } from "@playwright/test";

test("keeps paper visible through cold and repeated card openings", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(
    () => !document.querySelector("astro-island[ssr]"),
  );

  for (let opening = 0; opening < 2; opening += 1) {
    await expect
      .poll(() =>
        page
          .locator('.desk-card[aria-current="true"]')
          .evaluate((element) => Number(getComputedStyle(element).opacity)),
      )
      .toBe(1);
    const continuity = page.evaluate(
      () =>
        new Promise<number[]>((resolve, reject) => {
          const card = document.querySelector<HTMLElement>(
            '.desk-card[aria-current="true"]',
          )!;
          const samples: number[] = [];
          let settled = 0;
          const started = performance.now();
          const opacity = (element: HTMLElement | null) => {
            if (!element?.isConnected || element.getClientRects().length === 0)
              return 0;
            let value = 1;
            for (
              let node: HTMLElement | null = element;
              node;
              node = node.parentElement
            ) {
              value *= Number(getComputedStyle(node).opacity);
            }
            return value;
          };
          const sample = () => {
            const sheet = document.querySelector<HTMLElement>(
              ".article-sheet-overlay .article-sheet",
            );
            samples.push(Math.max(opacity(card), opacity(sheet)));
            settled =
              sheet && getComputedStyle(sheet).transform === "none"
                ? settled + 1
                : 0;
            if (settled >= 2) {
              resolve(samples);
            } else if (performance.now() - started > 5000) {
              reject(new Error("The article opening did not settle."));
            } else {
              requestAnimationFrame(sample);
            }
          };
          requestAnimationFrame(sample);
        }),
    );
    await page.locator('.desk-card[aria-current="true"]').click();
    const samples = await continuity;
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(0.99);
    await expect(page.locator(".article-sheet-overlay")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".article-sheet-overlay")).toHaveCount(0);
  }
});

test("starts centring and expansion together after a delayed article is ready", async ({
  page,
}) => {
  let release!: () => void;
  const responseGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requested!: () => void;
  const requestStarted = new Promise<void>((resolve) => {
    requested = resolve;
  });
  await page.route("**/partials/**", async (route) => {
    requested();
    await responseGate;
    await route.continue();
  });
  try {
    await page.goto("/");
    await page.waitForFunction(
      () => !document.querySelector("astro-island[ssr]"),
    );
    const first = page.locator('.desk-card[data-kind="article"]').first();
    await first.focus();
    await expect(first).toHaveAttribute("aria-current", "true");
    const card = page.locator('.desk-card[data-kind="article"]').nth(1);
    const href = await card.getAttribute("href");
    // Hydration itself projects the CSS fallback into the enhanced card pose.
    let previous = await card.boundingBox();
    let stable = 0;
    await expect
      .poll(
        async () => {
          const next = await card.boundingBox();
          stable =
            previous &&
            next &&
            Math.abs(previous.x - next.x) < 0.01 &&
            Math.abs(previous.width - next.width) < 0.01
              ? stable + 1
              : 0;
          previous = next;
          return stable;
        },
        { intervals: [50] },
      )
      .toBeGreaterThanOrEqual(3);
    const before = await card.boundingBox();
    expect(before).not.toBeNull();
    // Assistive/virtual activation does not focus the link by itself.
    await card.evaluate((element) => (element as HTMLElement).click());
    await requestStarted;
    await expect(page).toHaveURL(new URL(href!, page.url()).toString());
    await expect(card).toBeFocused();
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          let frames = 0;
          const sample = () => {
            if (++frames === 30) resolve();
            else requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        }),
    );
    const waiting = await card.boundingBox();
    expect(waiting).not.toBeNull();
    expect(Math.abs(waiting!.x - before!.x)).toBeLessThan(2);
    await expect(page.locator(".article-sheet-overlay")).toHaveCount(0);

    release();
    await expect(page.locator(".article-sheet-overlay")).toBeVisible();
    await expect
      .poll(() =>
        page.locator(".desk-slot[data-expanded]").evaluate((element) => {
          const box = element.getBoundingClientRect();
          const rail = element.closest(".desk-rail")!.getBoundingClientRect();
          return Math.abs(box.x + box.width / 2 - rail.x - rail.width / 2);
        }),
      )
      .toBeLessThan(2);
  } finally {
    release();
  }
});
