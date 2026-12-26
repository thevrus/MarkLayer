import { expect, test } from '@playwright/test';

test.use({ baseURL: process.env.URL });
const PAGES = ['/', '/pricing', '/features', '/guides/how-marklayer-works'];
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

for (const path of PAGES) {
  for (const vp of VIEWPORTS) {
    test(`${path} @ ${vp.width}`, async ({ page }) => {
      await page.setViewportSize(vp);
      await page.goto(path, { waitUntil: 'networkidle' });
      // Scroll to trigger lazy content, then wait for fonts and images.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 400) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 100));
        }
        window.scrollTo(0, 0);
        await document.fonts.ready;
        await Promise.all(
          [...document.images].map((i) =>
            i.complete
              ? 0
              : new Promise((r) => {
                  i.onload = i.onerror = r;
                }),
          ),
        );
      });
      await expect(page).toHaveScreenshot({ fullPage: true, animations: 'disabled', maxDiffPixelRatio: 0.001 });
    });
  }
}
