import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { expectColor, pixel } from '../helpers/page.ts';

/** The address a double-click opens, so that the demo can't come to depend on a server. */
const DEMO = pathToFileURL('demo/index.html').href;

/**
 * How far dark mode may move any channel of any pixel in the photo. Two passes over this picture's
 * muted colors move them by up to 8 with the SVG filter and not at all with the built-in one, worked
 * out with `restored()`. The other 4 are for rounding, as in `expectColor`. A single pass would move
 * half of the pixels by 70 or more.
 */
const TOLERANCE = 12;

/** Every error the page reports, including a file that cannot be loaded. */
let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(DEMO);
});

test.afterEach(() => expect(errors).toEqual([]));

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('Dark turns the page black and leaves a photo alone, and Light brings the page back', async ({ page }) => {
  const photo = page.getByAltText('A hut with lit windows in a clearing among fir trees in fog');
  await photo.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    img.scrollIntoView({ block: 'center' });
    // Between two pixels, Firefox draws the photo's edges differently with and without a filter.
    scrollTo(0, Math.round(scrollY));
  });
  const box = (await photo.boundingBox())!;
  // The rounded corners show the page, not the photo.
  const clip = { x: box.x + 8, y: Math.ceil(box.y) + 8, width: box.width - 16, height: Math.floor(box.height) - 16 };
  const drawn = async () => PNG.sync.read(await page.screenshot({ clip, scale: 'css' })).data;
  const beside = () => pixel(page, 8, Math.round(box.y + box.height / 2));

  const original = await drawn();
  const expectOriginal = async (tolerance: number) => {
    const now = await drawn();
    expect(now.length).toBe(original.length);
    const off = original.reduce((most, value, i) => Math.max(most, Math.abs(value - now[i])), 0);
    expect(off).toBeLessThanOrEqual(tolerance);
  };
  expectColor(await beside(), '#ffffff');

  await button(page, 'Dark').click();
  expectColor(await beside(), '#000000');
  await expectOriginal(TOLERANCE);

  await button(page, 'Light').click();
  expectColor(await beside(), '#ffffff');
  // Unfiltered again. A graphics card can still round a pixel the other way the second time.
  await expectOriginal(1);
});

test('the buttons stay in view, work with the keyboard and show which one is active', async ({ page }) => {
  const expectActive = async (active: string) => {
    for (const name of ['Auto', 'Light', 'Dark']) {
      await expect(button(page, name)).toHaveAttribute('aria-pressed', String(name === active));
    }
  };
  await expectActive('Auto');
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  for (const [name, color] of [
    ['Dark', '#000000'],
    ['Auto', '#ffffff'],
  ]) {
    await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    await button(page, name).press('Enter');
    await expectActive(name);
    expectColor(await pixel(page, 8, 780), color);
  }
});
