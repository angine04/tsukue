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
