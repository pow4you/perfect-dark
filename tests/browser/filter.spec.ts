import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { BUILT_IN_FILTER } from '../../src/engine.ts';
import type { FilterKind } from '../../src/engine.ts';
import { filterMarkup, PAGE_FILTER_ID, PHOTO_FILTER_ID } from '../../src/filter.ts';
import {
  converted,
  engineKind,
  expectColor,
  expectPhoto,
  openPage,
  photoDataUrl,
  pixel,
  testPage,
} from '../helpers/page.ts';

const SPRITE = `<svg width="0" height="0" style="position:absolute">${filterMarkup()}</svg>`;

type Options = Parameters<typeof testPage>[0] & {
  /** Set when the page's own CSS gives it a background. */
  hasBackground?: boolean;
  /** Photos that get the filter again. */
  photo?: string;
  /** Elements that the page filter misses, which get their own. */
  block?: string;
};

/** Opens a test page with the page filter on. */
async function openFiltered(page: Page, options: Options = {}): Promise<FilterKind> {
  await openPage(page, testPage());
  const kind = await engineKind(page);
  const { head = '', body = '', hasBackground = false, photo, block, ...rest } = options;
  const rule = (selector: string, id: string) =>
    `${selector}{filter:${kind === 'svg' ? `url(#${id})` : BUILT_IN_FILTER}}`;
  const css =
    rule('html', PAGE_FILTER_ID) +
    `html{min-height:100vh${hasBackground ? '' : ';background-color:Canvas'}}` +
    (photo ? rule(photo, PHOTO_FILTER_ID) : '') +
    (block ? rule(block, PAGE_FILTER_ID) : '');
  await openPage(
    page,
    testPage({ ...rest, head: `${head}<style>${css}</style>`, body: (kind === 'svg' ? SPRITE : '') + body }),
  );
  return kind;
}

/** Scrolls, waits for the frame to be drawn, and checks that the page really moved there. */
async function scrollTo(page: Page, left: number, top: number): Promise<void> {
  const at = await page.evaluate(
    async ([x, y]) => {
      window.scrollTo(x, y);
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return [window.scrollX, window.scrollY];
    },
    [left, top],
  );
  expect(at).toEqual([left, top]);
}

const fixedBox = (color: string) =>
  `<div style="position:fixed;left:100px;top:100px;width:200px;height:100px;background:${color}"></div>`;

test('a short page with no background turns black', async ({ page }) => {
  await openFiltered(page, { rows: 3 });
  expectColor(await pixel(page, 1200, 780), '#000000');
});

test('a background on the body reaches the whole short page', async ({ page }) => {
  const head = '<style>body{background:#f3f4f6}</style>';
  const kind = await openFiltered(page, { rows: 3, head, hasBackground: true });
  expectColor(await pixel(page, 1200, 780), converted('#f3f4f6', kind));
});

for (const { name, rows, stops } of [
  { name: 'a 30,000 px page is converted from top to bottom', rows: 1000, stops: [0, 15_000, 29_200] },
  { name: 'a 200,000 px page is still converted at 150,000', rows: 6667, stops: [150_000] },
]) {
  test(name, async ({ page }) => {
    const kind = await openFiltered(page, { rows, body: fixedBox('#0969da') });
    for (const top of stops) {
      await scrollTo(page, 0, top);
      expectColor(await pixel(page, 1200, 400), '#000000');
      expectColor(await pixel(page, 200, 150), converted('#0969da', kind));
    }
  });
}

for (const { name, direction, left } of [
  { name: 'a wide page is converted after scrolling right', direction: 'ltr', left: 1720 },
  { name: 'a wide right-to-left page is converted after scrolling left', direction: 'rtl', left: -1720 },
]) {
  test(name, async ({ page }) => {
    const head = `<style>html{direction:${direction}}</style>`;
    await openFiltered(page, { rows: 3, head, body: '<div style="width:3000px;height:30px"></div>' });
    await scrollTo(page, left, 0);
    expectColor(await pixel(page, 80, 780), '#000000');
    expectColor(await pixel(page, 1200, 780), '#000000');
  });
}

// WordPress shows its admin bar this way: the bar is fixed, and the margin makes room for it.
test('a fixed bar in the margin above the root element is converted', async ({ page, browserName }) => {
  test.fail(browserName === 'webkit', 'WebKit cuts off what lies above the root element, with any filter');
  const head = '<style>html{margin-top:32px}</style>';
  const body = '<div style="position:fixed;top:0;left:0;right:0;height:32px;background:#ffc107"></div>';
  const kind = await openFiltered(page, { head, body, rows: 100 });
  for (const y of [2, 30]) expectColor(await pixel(page, 600, y), converted('#ffc107', kind));
});

test('a photo with the photo filter keeps its colors', async ({ page }) => {
  const body = `<img src="${photoDataUrl()}" width="64" height="64" style="display:block">`;
  const kind = await openFiltered(page, { body, photo: 'img' });
  await page.locator('img').evaluate((img: HTMLImageElement) => img.decode());
  await expectPhoto(page, { kind });
});

// Chromium and WebKit draw dialogs and popovers outside the page filter, so they need their own.
// Firefox's page filter covers them. A modal dialog closes an open auto popover, hence two pages.
// Yellow, not white: white converts to the page's own black, so a missing element would pass.
for (const { name, body, selector, open } of [
  {
    name: 'an open modal dialog is converted',
    // The default backdrop would darken the page behind the dialog.
    body: '<style>::backdrop{background:transparent}</style><dialog></dialog>',
    selector: 'dialog',
    open: (element: HTMLElement) => (element as HTMLDialogElement).showModal(),
  },
  {
    name: 'an open popover is converted',
    body: '<div popover="auto"></div>',
    selector: '[popover]',
    open: (element: HTMLElement) => element.showPopover(),
  },
]) {
  test(name, async ({ page }) => {
    await openPage(page, testPage());
    const block = (await engineKind(page)) === 'svg' ? selector : undefined;
    const head = `<style>${selector}{width:400px;height:300px;border:0;background:#ffc107}</style>`;
    const kind = await openFiltered(page, { head, body, block });
    await page.locator(selector).evaluate(open);
    expectColor(await pixel(page, 640, 400), converted('#ffc107', kind));
  });
}
