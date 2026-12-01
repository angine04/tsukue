import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

declare global {
  interface Window {
    deskLightingProbe: {
      center: [number, number];
      request: {
        near: { x: number; y: number };
        far: { x: number; y: number };
      } | null;
      alpha: { near: number; far: number } | null;
    };
  }
}

test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.deskLightingProbe = { center: [0, 0], request: null, alpha: null };
    if (typeof WebGL2RenderingContext === "undefined") return;
    const prototype = WebGL2RenderingContext.prototype;
    const names = new WeakMap<WebGLUniformLocation, string>();
    const getUniformLocation = prototype.getUniformLocation;
    const uniform4fv = prototype.uniform4fv;
    const drawArrays = prototype.drawArrays;
    prototype.getUniformLocation = function (program, name) {
      const location = getUniformLocation.call(this, program, name);
      if (location) names.set(location, name);
      return location;
    };
    prototype.uniform4fv = function (...args) {
      const [location, values, offset = 0] = args;
      if (location && names.get(location) === "cards[0]") {
        const data = Array.from(values);
        window.deskLightingProbe.center = [data[offset], data[offset + 1]];
      }
      return uniform4fv.apply(this, args);
    };
    prototype.drawArrays = function (...args) {
      drawArrays.apply(this, args);
      const probe = window.deskLightingProbe;
      if (!probe.request) return;
      const canvas = this.canvas as HTMLCanvasElement;
      const bounds = canvas.getBoundingClientRect();
      const pixel = new Uint8Array(4);
      const alphaAt = (point: { x: number; y: number }) => {
        const x = Math.floor(
          ((point.x - bounds.x) * canvas.width) / bounds.width,
        );
        const y =
          canvas.height -
          1 -
          Math.floor(((point.y - bounds.y) * canvas.height) / bounds.height);
        this.readPixels(x, y, 1, 1, this.RGBA, this.UNSIGNED_BYTE, pixel);
        return pixel[3] / 255;
      };
      probe.alpha = {
        near: alphaAt(probe.request.near),
        far: alphaAt(probe.request.far),
      };
      probe.request = null;
    };
  });
  await page.goto("/");
  await page.waitForFunction(
    () => !document.querySelector("astro-island[ssr]"),
  );
  const supported = await page
    .locator(".desk-lighting-canvas")
    .evaluate((canvas) => !!(canvas as HTMLCanvasElement).getContext("webgl2"));
  test.skip(
    !supported,
    "WebGL2 is unavailable; this browser uses the CSS fallback.",
  );
  await expect(page.locator(".desk")).toHaveAttribute(
    "data-desk-renderer",
    "shader",
  );
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.locator('.desk-rail-wrap[data-desk-entry="complete"]').waitFor();
});

async function drag(page: Page, card: Locator, dx: number, dy: number) {
  const box = await card.boundingBox();
  expect(box).not.toBeNull();
  const x = box!.x + box!.width / 2;
  const y = box!.y + box!.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator("[data-reset-placements]")).toBeVisible();
  await page.mouse.move(0, 0);
  await expect
    .poll(() =>
      card.evaluate(
        (element, target) => {
          const current = element.getBoundingClientRect();
          return Math.max(
            Math.abs(current.x - target.x),
            Math.abs(current.y - target.y),
          );
        },
        { x: box!.x + dx, y: box!.y + dy },
      ),
    )
    .toBeLessThan(0.1);
}

test("light and shadow centres stay aligned after horizontal paper placement", async ({
  page,
}) => {
  const card = page.locator('.desk-card[data-kind="article"]').first();
  await drag(page, card, 150, 0);
  await expect
    .poll(() =>
      card.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const [x, y] = window.deskLightingProbe.center;
        return Math.max(
          Math.abs(box.x + box.width / 2 - x),
          Math.abs(box.y + box.height / 2 - y),
        );
      }),
    )
    .toBeLessThan(0.1);
});

test("moving paper up the desk does not create an elevated floating shadow", async ({
  page,
}) => {
  const card = page.locator('.desk-card[data-kind="article"]').first();
  await drag(page, card, 0, -80);
  await card.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const x = box.x + box.width * 0.55;
    window.deskLightingProbe.request = {
      near: { x, y: box.bottom + 4 },
      far: { x, y: box.bottom + 56 },
    };
  });
  await card.hover();
  await expect
    .poll(() => page.evaluate(() => window.deskLightingProbe.alpha))
    .not.toBeNull();
  const alpha = await page.evaluate(() => window.deskLightingProbe.alpha!);
  expect(alpha.near).toBeGreaterThan(0.02);
  expect(alpha.far).toBeLessThan(0.03);
});

test("switching spring strength while stretched settles both the paper and its shadow", async ({
  page,
}) => {
  await page.goto("/design-lab/rebound/?spring=soft");
  await page.locator('.desk-rail-wrap[data-desk-entry="complete"]').waitFor();
  const rail = page.locator(".desk-rail");
  await page.locator("[data-rebound-replay]").click();
  await expect
    .poll(async () => (await rail.boundingBox())!.x)
    .toBeGreaterThan(16);
  await page.locator('[data-edge-spring="medium"]').click();
  await expect.poll(async () => (await rail.boundingBox())!.x).toBe(0);
  await expect
    .poll(() =>
      rail
        .locator(".desk-card")
        .first()
        .evaluate((element) => {
          const box = element.getBoundingClientRect();
          const stage = element.closest(".desk-app")!.getBoundingClientRect();
          const [x, y] = window.deskLightingProbe.center;
          return Math.max(
            Math.abs(box.x + box.width / 2 - stage.x - x),
            Math.abs(box.y + box.height / 2 - stage.y - y),
          );
        }),
    )
    .toBeLessThan(0.1);
});
