import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { BUILT_IN_FILTER } from '../../src/engine.ts';
import type { FilterKind } from '../../src/engine.ts';
import { filterMarkup, PHOTO_FILTER_ID } from '../../src/filter.ts';
import { BARE_ATTRIBUTE, buildRules, ON_ATTRIBUTE, SVG_ATTRIBUTE } from '../../src/rules.ts';
import {
  converted,
  engineKind,
  expectColor,
  expectPhoto,
  openPage,
  photoDataUrl,
  pixel,
  QUADRANTS,
  restored,
  screen,
  testPage,
} from '../helpers/page.ts';

type Options = Parameters<typeof testPage>[0] & {
  bare?: boolean;
  /** Changes the rules before the page gets them. */
  edit?: (rules: string) => string;
};

/**
 * Opens a test page with the rules for its engine switched on. The page is white unless told
 * otherwise, so that a filtered page shows black wherever nothing else is drawn.
 */
async function openRules(page: Page, options: Options = {}): Promise<FilterKind> {
  await openPage(page, testPage());
  const kind = await engineKind(page);
  const { head = '', body = '', background = '#ffffff', bare = false, edit = (rules) => rules, rows } = options;
  const sprite = kind === 'svg' ? `<svg ${SVG_ATTRIBUTE}>${filterMarkup()}</svg>` : '';
  const html = testPage({
    head: `<style>${edit(buildRules(kind))}</style>${head}`,
    body: sprite + body,
    background,
    rows,
  });
  const attributes = bare ? `${ON_ATTRIBUTE} ${BARE_ATTRIBUTE}="html"` : ON_ATTRIBUTE;
  await openPage(page, html.replace('<html>', `<html ${attributes}>`));
  return kind;
}

/**
 * How to expect a photo or "keep" element outside the page filter: with no pass at all, except in
 * Firefox, whose page filter still covers it, so there it gets two.
 */
const keptKind = (kind: FilterKind) => (kind === 'svg' ? undefined : kind);

const decode = (image: Locator) => image.evaluate((img: HTMLImageElement) => img.decode());

/** A point that no test draws on. */
const blank = (page: Page) => pixel(page, 1200, 780);

const PHOTO = `<img src="${photoDataUrl()}" width="64" height="64" style="display:block">`;

const BLACK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64"/></svg>';

function blackPng(): string {
  const png = new PNG({ width: 64, height: 64 });
  for (let at = 0; at < png.data.length; at += 4) png.data.set([0, 0, 0, 255], at);
  return `data:image/png;base64,${PNG.sync.write(png).toString('base64')}`;
}

// The other tests take their expected colors from this answer, so it needs a check of its own.
test('each browser gets its own kind of filter', async ({ page }, testInfo) => {
  await openPage(page, testPage());
  expect(await engineKind(page)).toBe(testInfo.project.name === 'firefox' ? 'built-in' : 'svg');
});

test('a photo keeps its colors, also one added after load', async ({ page }) => {
  const kind = await openRules(page, { body: PHOTO });
  await decode(page.locator('img'));
  await expectPhoto(page, { kind });
  await page.evaluate((html) => document.body.insertAdjacentHTML('beforeend', html), PHOTO);
  await decode(page.locator('img').last());
  await expectPhoto(page, { top: 64, kind });
  expectColor(await blank(page), '#000000');
});

for (const { name, src } of [
  { name: 'an SVG file', src: 'logo.svg' },
  { name: 'an SVG file with a query', src: 'logo.svg?v=3' },
  { name: 'an SVG file with a fragment', src: 'logo.svg#mark' },
  { name: 'an inline SVG address', src: `data:image/svg+xml,${encodeURIComponent(BLACK_SVG)}` },
]) {
  test(`a logo from ${name} is converted`, async ({ page }) => {
    await page.route(/\/logo\.svg/, (route) => route.fulfill({ contentType: 'image/svg+xml', body: BLACK_SVG }));
    await openRules(page, { body: `<img src='${src}' style="display:block">` });
    await decode(page.locator('img'));
    expectColor(await pixel(page, 32, 32), '#ffffff');
  });
}

test('an image marked "flip" is converted', async ({ page }) => {
  const body = `<img src="${blackPng()}" data-perfect-dark="flip" style="display:block">`;
  await openRules(page, { body });
  await decode(page.locator('img'));
  expectColor(await pixel(page, 32, 32), '#ffffff');
});

test('an element marked "keep" keeps its colors', async ({ page }) => {
  const body = '<div data-perfect-dark="keep" style="width:200px;height:100px;background:#ffffff"></div>';
  await openRules(page, { body });
  expectColor(await pixel(page, 100, 50), '#ffffff');
  expectColor(await blank(page), '#000000');
});

test('a photo inside a "keep" element keeps its colors', async ({ page }) => {
  const kind = await openRules(page, { body: `<div data-perfect-dark="keep">${PHOTO}</div>` });
  await decode(page.locator('img'));
  await expectPhoto(page, { kind });
  expectColor(await blank(page), '#000000');
});

/** Checks every pixel of a rectangle. */
async function expectArea(page: Page, [left, top, width, height]: number[], color: string): Promise<void> {
  for (const drawn of (await screen(page)).area(left, top, width, height)) expectColor(drawn, color);
}

// WebKit draws nothing outside a filter's area, so that area has to reach past the element.
test('a menu that hangs out of a "keep" element is drawn in full', async ({ page }) => {
  const menu = '<div style="position:absolute;top:60px;left:0;width:200px;height:300px;background:#ffc107"></div>';
  const style = 'position:relative;height:60px;background:#0969da';
  const kind = await openRules(page, { body: `<header data-perfect-dark="keep" style="${style}">${menu}</header>` });
  await expectArea(page, [0, 0, 1280, 60], restored('#0969da', kind));
  await expectArea(page, [0, 60, 200, 300], restored('#ffc107', kind));
  await expectArea(page, [200, 60, 1080, 740], '#000000');
});

test('a very tall "keep" element is drawn to its end', async ({ page }) => {
  const kind = await openRules(page, { body: '<div data-perfect-dark="keep" style="height:150000px;background:#ffc107"></div>' });
  await page.evaluate(() => scrollTo(0, 149_200));
  await expectArea(page, [0, 0, 1280, 800], restored('#ffc107', kind));
});

test('a submenu that hangs out of a popover is drawn in full', async ({ page }) => {
  const submenu = '<div style="position:absolute;top:0;left:150px;width:150px;height:300px;background:#0969da"></div>';
  const style =
    'inset:0 auto auto 0;margin:0;padding:0;border:0;overflow:visible;width:150px;height:100px;background:#ffc107';
  const kind = await openRules(page, { body: `<div popover style="${style}">${submenu}</div>` });
  await page.locator('[popover]').evaluate((element: HTMLElement) => element.showPopover());
  await expectArea(page, [0, 0, 150, 100], converted('#ffc107', kind));
  await expectArea(page, [150, 0, 150, 300], converted('#0969da', kind));
  await expectArea(page, [0, 100, 150, 700], '#000000');
});

test('a photo in an inline "keep" element is drawn in full', async ({ page }) => {
  // Three times its size, without blending, so that every pixel has one of its colors.
  const photo = `<img src="${photoDataUrl()}" style="width:192px;height:192px;image-rendering:pixelated">`;
  const kind = await openRules(page, { body: `<span data-perfect-dark="keep">${photo}</span>` });
  await decode(page.locator('img'));
  const { x, y } = (await page.locator('img').boundingBox())!;
  for (const [i, color] of QUADRANTS.entries()) {
    await expectArea(page, [x + (i % 2) * 96, y + (i < 2 ? 0 : 96), 96, 96], restored(color, kind));
  }
});

// WebKit draws almost nothing of an SVG element whose filter has the large area.
for (const { name, body } of [
  {
    name: 'an inline SVG',
    body: '<svg data-perfect-dark="keep" width="24" height="24"><rect width="24" height="24" fill="#ffc107"/></svg>',
  },
  {
    name: 'a part of an inline SVG',
    body: '<svg><g data-perfect-dark="keep"><rect width="24" height="24" fill="#ffc107"/></g></svg>',
  },
]) {
  test(`${name} marked "keep" is drawn in full`, async ({ page }) => {
    const kind = await openRules(page, { head: '<style>svg{display:block}</style>', body });
    await expectArea(page, [0, 0, 24, 24], restored('#ffc107', kind));
    await expectArea(page, [24, 0, 1256, 800], '#000000');
  });
}

test('a menu that hangs out of a "keep" element inside an SVG is drawn in full', async ({ page }) => {
  const menu = '<div style="position:absolute;top:50px;width:100px;height:140px;background:#0969da"></div>';
  const block = `<div data-perfect-dark="keep" style="position:relative;width:100px;height:50px;background:#ffc107">${menu}</div>`;
  const body = `<svg width="300" height="200" style="display:block"><foreignObject width="300" height="200">${block}</foreignObject></svg>`;
  const kind = await openRules(page, { body });
  await expectArea(page, [0, 0, 100, 50], restored('#ffc107', kind));
  await expectArea(page, [0, 50, 100, 140], restored('#0969da', kind));
});

// With the large area that "keep" elements get, a page full of photos would be drawn much slower.
test('a photo gets the photo filter, also when it is marked "keep"', async ({ page }) => {
  const kind = await openRules(page, { body: PHOTO + PHOTO.replace('<img', '<img data-perfect-dark="keep"') });
  const expected = kind === 'svg' ? new RegExp(`#${PHOTO_FILTER_ID}\\b`) : BUILT_IN_FILTER;
  for (const photo of await page.locator('img').all()) await expect(photo).toHaveCSS('filter', expected);
});

test('a bare page with no background turns black', async ({ page }) => {
  await openRules(page, { background: '', bare: true, rows: 3 });
  expectColor(await blank(page), '#000000');
});

test('a printed page is not filtered', async ({ page }) => {
  await openRules(page);
  await page.emulateMedia({ media: 'print' });
  expectColor(await blank(page), '#ffffff');
});

test('removing the "on" attribute leaves the page and photo alone', async ({ page }) => {
  await openRules(page, { body: PHOTO });
  await decode(page.locator('img'));
  expectColor(await blank(page), '#000000');
  await page.evaluate((name) => document.documentElement.removeAttribute(name), ON_ATTRIBUTE);
  expectColor(await blank(page), '#ffffff');
  await expectPhoto(page, {});
});

// Chromium and WebKit draw dialogs, popovers and fullscreen elements outside the page filter.
// Yellow, not white: white converts to the page's own black, so a missing element would pass.
// The default backdrop would darken the page behind a dialog.
const overlayStyle = (color: string) =>
  `<style>::backdrop{background:transparent}dialog,[popover]{width:400px;height:300px;padding:0;border:0;background:${color}}</style>`;

const showModal = (dialog: Locator) => dialog.evaluate((element: HTMLDialogElement) => element.showModal());

test('a modal dialog is converted and its photo keeps its colors', async ({ page }) => {
  const kind = await openRules(page, { head: overlayStyle('#ffc107'), body: `<dialog>${PHOTO}</dialog>` });
  await showModal(page.locator('dialog'));
  await decode(page.locator('img'));
  expectColor(await pixel(page, 640, 400), converted('#ffc107', kind));
  const box = (await page.locator('img').boundingBox())!;
  await expectPhoto(page, { left: box.x, top: box.y, kind });
  expectColor(await blank(page), '#000000');
});

test('an open popover is converted', async ({ page }) => {
  const kind = await openRules(page, { head: overlayStyle('#ffc107'), body: '<div popover></div>' });
  await page.locator('[popover]').evaluate((element: HTMLElement) => element.showPopover());
  expectColor(await pixel(page, 640, 400), converted('#ffc107', kind));
});

// White is safe here, because the page behind the dialog is black.
test('a modal dialog marked "keep" keeps its colors', async ({ page }) => {
  const body = '<dialog data-perfect-dark="keep"></dialog>';
  await openRules(page, { head: overlayStyle('#ffffff'), body });
  await showModal(page.locator('dialog'));
  expectColor(await pixel(page, 640, 400), '#ffffff');
  expectColor(await blank(page), '#000000');
});

/** Browsers only allow fullscreen in answer to a real click. */
async function enterFullscreen(page: Page, selector: string): Promise<void> {
  await page.locator(selector).evaluate((element) => {
    element.addEventListener('click', () => element.requestFullscreen());
  });
  await page.locator(selector).click();
  await page.waitForFunction((target) => document.fullscreenElement?.matches(target), selector);
}

test('a fullscreen photo keeps its colors', async ({ page }) => {
  const kind = await openRules(page, { body: PHOTO });
  await decode(page.locator('img'));
  expectColor(await blank(page), '#000000');
  await enterFullscreen(page, 'img');
  // The photo is scaled to the height of the 1280 x 800 viewport and centered.
  await expectPhoto(page, { left: 240, size: 800, kind: keptKind(kind) });
});

test('a fullscreen element is converted', async ({ page }) => {
  const body = '<div id="panel" style="width:200px;height:100px;background:#ffc107"></div>';
  const kind = await openRules(page, { body });
  await enterFullscreen(page, '#panel');
  expectColor(await pixel(page, 640, 400), converted('#ffc107', kind));
});

test('an inline SVG is converted in fullscreen', async ({ page }) => {
  const rect = '<rect width="24" height="24" fill="#ffc107"/>';
  const kind = await openRules(page, { body: `<svg id="drawing" width="24" height="24" viewBox="0 0 24 24">${rect}</svg>` });
  await enterFullscreen(page, '#drawing');
  // Scaled to the height of the window and centered. Firefox's window grows in fullscreen.
  await expectArea(page, [400, 100, 480, 600], converted('#ffc107', kind));
});

// "keep" covers what its element contains, also what is drawn outside the page filter.
const inKeep = (content: string) => `<div data-perfect-dark="keep">${content}</div>`;

for (const { name, body, selector, open } of [
  {
    name: 'a modal dialog',
    body: `<dialog>${PHOTO}</dialog>`,
    selector: 'dialog',
    open: (element: HTMLElement) => (element as HTMLDialogElement).showModal(),
  },
  {
    name: 'a popover',
    body: `<div popover>${PHOTO}</div>`,
    selector: '[popover]',
    open: (element: HTMLElement) => element.showPopover(),
  },
]) {
  test(`${name} inside a "keep" element keeps its colors, and so does its photo`, async ({ page }) => {
    const kind = await openRules(page, { head: overlayStyle('#ffc107'), body: inKeep(body) });
    await page.locator(selector).evaluate(open);
    await decode(page.locator('img'));
    const kept = keptKind(kind);
    expectColor(await pixel(page, 640, 400), kept ? restored('#ffc107', kept) : '#ffc107');
    const box = (await page.locator('img').boundingBox())!;
    await expectPhoto(page, { left: box.x, top: box.y, kind: kept });
    expectColor(await blank(page), '#000000');
  });
}

test('a fullscreen photo inside a "keep" element keeps its colors', async ({ page }) => {
  const kind = await openRules(page, { body: inKeep(PHOTO) });
  await decode(page.locator('img'));
  expectColor(await blank(page), '#000000');
  await enterFullscreen(page, 'img');
  await expectPhoto(page, { left: 240, size: 800, kind: keptKind(kind) });
});

// Only plain photos and videos are left alone outside the page filter. A missing image would not
// read white in these two: the page behind the popover is black, and so is the fullscreen backdrop.
test('an image marked "flip" is converted as a popover', async ({ page }) => {
  const style = 'border:0;padding:0;background:transparent';
  await openRules(page, { body: `<img popover src="${blackPng()}" data-perfect-dark="flip" style="${style}">` });
  await page.locator('img').evaluate((element: HTMLElement) => element.showPopover());
  await decode(page.locator('img'));
  expectColor(await pixel(page, 640, 400), '#ffffff');
});

test('an SVG image is converted in fullscreen', async ({ page }) => {
  await openRules(page, { body: `<img src='data:image/svg+xml,${encodeURIComponent(BLACK_SVG)}'>` });
  await decode(page.locator('img'));
  await enterFullscreen(page, 'img');
  expectColor(await pixel(page, 640, 400), '#ffffff');
});

// A browser drops a whole rule over one selector it does not know, unless a forgiving list such as
// :is() holds it. A made-up name stands in for an older browser that lacks a real one.
test('a photo keeps its colors in a browser without popovers', async ({ page }) => {
  const edit = (rules: string) => {
    expect(rules).toContain(':popover-open');
    return rules.replaceAll(':popover-open', ':made-up');
  };
  const kind = await openRules(page, { body: PHOTO, edit });
  await decode(page.locator('img'));
  await expectPhoto(page, { kind });
  expectColor(await blank(page), '#000000');
});
