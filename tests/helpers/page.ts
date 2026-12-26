import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { filterKind } from '../../src/engine.ts';
import type { FilterKind } from '../../src/engine.ts';
import { ON_ATTRIBUTE } from '../../src/rules.ts';

import { converted, restored } from './color.ts';

export { converted, restored };

const ORIGIN = 'http://perfect-dark.test/';

/** The colors of the test photo, left to right and top to bottom. */
export const QUADRANTS = ['#c3d1c2', '#0f191b', '#8a5a3c', '#5b6f82'];

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** A 64 x 64 PNG with one flat color in each quadrant. */
export function photoDataUrl(): string {
  const png = new PNG({ width: 64, height: 64 });
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const color = QUADRANTS[(y < 32 ? 0 : 2) + (x < 32 ? 0 : 1)];
      png.data.set([...channels(color), 255], (y * 64 + x) * 4);
    }
  }
  return `data:image/png;base64,${PNG.sync.write(png).toString('base64')}`;
}

/**
 * Checks each quadrant of the photo drawn as a square at `left`, `top`. With a `kind`, the photo
 * is expected to have been through the filter twice; without one, not to be filtered at all.
 */
export async function expectPhoto(
  page: Page,
  { left = 0, top = 0, size = 64, kind }: { left?: number; top?: number; size?: number; kind?: FilterKind },
): Promise<void> {
  for (const [i, color] of QUADRANTS.entries()) {
    const x = left + (size * (i % 2 ? 3 : 1)) / 4;
    const y = top + (size * (i < 2 ? 1 : 3)) / 4;
    expectColor(await pixel(page, x, y), kind ? restored(color, kind) : color);
  }
}

/** A document with `rows` rows of 30 px and, unless given, no background. */
export function testPage({ head = '', body = '', background = '', rows = 0 } = {}): string {
  const style =
    'body{margin:0}.row{height:30px;overflow:hidden}' + (background && `html{background:${background}}`);
  const filler = Array.from({ length: rows }, (_, i) => `<div class="row">Row ${i + 1}</div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${style}</style>${head}</head><body>${body}${filler}</body></html>`;
}

/** Serves `html` from a made-up origin and loads it, with any extra response `headers`. */
export async function openPage(
  page: Page,
  html: string,
  headers: Record<string, string> = {},
  waitUntil: 'load' | 'commit' = 'load',
): Promise<void> {
  await page.route(ORIGIN, (route) => route.fulfill({ contentType: 'text/html', headers, body: html }));
  await page.goto(ORIGIN, { waitUntil });
}

/** Which filter the browser behind `page` gets. */
export async function engineKind(page: Page): Promise<FilterKind> {
  return filterKind({ userAgent: await page.evaluate(() => navigator.userAgent) });
}

const hex = (data: Buffer, at: number) => '#' + data.toString('hex', at * 4, at * 4 + 3);

/** The color drawn at a viewport position, in CSS pixels. */
export async function pixel(page: Page, x: number, y: number): Promise<string> {
  const shot = await page.screenshot({ clip: { x, y, width: 1, height: 1 }, scale: 'css' });
  return hex(PNG.sync.read(shot).data, 0);
}

/** Everything drawn in the window, one pixel for each CSS pixel, numbered row by row. */
export async function screen(page: Page) {
  const { width, height, data } = PNG.sync.read(await page.screenshot({ scale: 'css' }));
  const colors = Array.from({ length: width * height }, (_, at) => hex(data, at));
  return {
    at: (index: number) => colors[index],
    /** The different colors in a rectangle. */
    area: (left: number, top: number, areaWidth: number, areaHeight: number) => {
      const rows = Array.from({ length: areaHeight }, (_, y) => (top + y) * width + left);
      return new Set(rows.flatMap((start) => colors.slice(start, start + areaWidth)));
    },
    /** Where a color is drawn. */
    places: (color: string) => colors.flatMap((c, at) => (c === color ? [at] : [])),
  };
}

/** Compares two colors channel by channel. */
export function expectColor(actual: string, expected: string, tolerance = 4): void {
  const got = channels(actual);
  const off = Math.max(...channels(expected).map((c, i) => Math.abs(c - got[i])));
  expect(off, `${actual} should be within ${tolerance} of ${expected}`).toBeLessThanOrEqual(tolerance);
}

/** A point that no test draws on. */
export const blank = (page: Page) => pixel(page, 1200, 780);

/** Checks what the library says it shows, whether the filter is on, and how the page looks. */
export async function expectState(page: Page, current: 'light' | 'dark', on: boolean): Promise<void> {
  expect(await page.evaluate(() => window.perfectDark.current)).toBe(current);
  await expect(page.locator(`html[${ON_ATTRIBUTE}]`)).toHaveCount(on ? 1 : 0);
  expectColor(await blank(page), on ? '#000000' : '#ffffff');
}

/** Changes an emulated setting and waits until the page has been told that `query` changed. */
async function changeMedia(page: Page, query: string, media: Parameters<Page['emulateMedia']>[0]): Promise<void> {
  // Listeners run in the order they were added, so the library's has run when this one does.
  await page.evaluate((text) => {
    document.body.removeAttribute('data-told');
    matchMedia(text).addEventListener('change', () => document.body.setAttribute('data-told', ''), { once: true });
  }, query);
  await page.emulateMedia(media);
  await page.locator('body[data-told]').waitFor({ state: 'attached' });
}

/** Changes the system's color scheme. */
export const changeSystem = (page: Page, colorScheme: 'light' | 'dark') =>
  changeMedia(page, '(prefers-color-scheme: dark)', { colorScheme });

/** Starts or ends forced colors, which replace every color of the page. */
export const forceColors = (page: Page, forcedColors: 'active' | 'none') =>
  changeMedia(page, '(forced-colors: active)', { forcedColors });
