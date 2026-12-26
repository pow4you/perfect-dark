import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { build } from 'esbuild';
import type { Options, PerfectDark } from '../../src/index.ts';
import { BARE_ATTRIBUTE, ON_ATTRIBUTE } from '../../src/rules.ts';
import { converted, engineKind, expectColor, openPage, pixel, testPage } from '../helpers/page.ts';

declare global {
  interface Window {
    PerfectDark: { install(options?: Options): PerfectDark };
    perfectDark: PerfectDark;
  }
}

/** The library as a classic script that defines `window.PerfectDark`. */
let library: string;

test.beforeAll(async () => {
  const bundle = await build({
    entryPoints: ['src/index.ts'],
    bundle: true,
    format: 'iife',
    globalName: 'PerfectDark',
    write: false,
  });
  library = bundle.outputFiles[0].text;
});

const script = (code: string) => `<script>${code}</script>`;

/** Loads the library and calls `install`. */
const installScript = (options?: Options) =>
  script(library) + script(`window.perfectDark = PerfectDark.install(${JSON.stringify(options) ?? ''});`);

type Setup = Parameters<typeof testPage>[0] & {
  system?: 'light' | 'dark';
  options?: Options;
};

/**
 * Opens a test page that installs the library at the end of its body. The page is white unless
 * told otherwise.
 */
async function openInstalled(page: Page, setup: Setup = {}): Promise<void> {
  const { system = 'light', options, body = '', background = '#ffffff', ...rest } = setup;
  await page.emulateMedia({ colorScheme: system });
  await openPage(page, testPage({ ...rest, background, body: body + installScript(options) }));
}

/** A point that no test draws on. */
const blank = (page: Page) => pixel(page, 1200, 780);

/** Checks what the library says it shows, whether the filter is on, and how the page looks. */
async function expectState(page: Page, current: 'light' | 'dark', on: boolean): Promise<void> {
  expect(await page.evaluate(() => window.perfectDark.current)).toBe(current);
  await expect(page.locator(`html[${ON_ATTRIBUTE}]`)).toHaveCount(on ? 1 : 0);
  expectColor(await blank(page), on ? '#000000' : '#ffffff');
}

/** Changes the system setting and waits until the page has been told. */
async function changeSystem(page: Page, system: 'light' | 'dark'): Promise<void> {
  // Listeners run in the order they were added, so the library's has run when this one does.
  await page.evaluate(() => {
    document.body.removeAttribute('data-told');
    const query = matchMedia('(prefers-color-scheme: dark)');
    query.addEventListener('change', () => document.body.setAttribute('data-told', ''), { once: true });
  });
  await page.emulateMedia({ colorScheme: system });
  await page.locator('body[data-told]').waitFor({ state: 'attached' });
}

test('a light site is turned dark when the system is dark', async ({ page }) => {
  await openInstalled(page, { system: 'dark' });
  await expectState(page, 'dark', true);
});

test('a light site is left alone when the system is light', async ({ page }) => {
  await openInstalled(page);
  await expectState(page, 'light', false);
});

test('a dark site is filtered when the system is light', async ({ page }) => {
  await openInstalled(page, { options: { site: 'dark' } });
  await expectState(page, 'light', true);
});

test('the mode given to install wins over the system', async ({ page }) => {
  await openInstalled(page, { options: { mode: 'dark' } });
  await expectState(page, 'dark', true);
});

test('set() switches between dark, light and the system setting', async ({ page }) => {
  await openInstalled(page);
  await page.evaluate(() => window.perfectDark.set('dark'));
  await expectState(page, 'dark', true);
  await page.evaluate(() => window.perfectDark.set('light'));
  await expectState(page, 'light', false);
  await page.evaluate(() => window.perfectDark.set('auto'));
  await expectState(page, 'light', false);
});

test('in "auto" the page follows the system without a reload', async ({ page }) => {
  await openInstalled(page);
  await changeSystem(page, 'dark');
  await expectState(page, 'dark', true);
  await changeSystem(page, 'light');
  await expectState(page, 'light', false);
});

test('after set("light") a dark system changes nothing', async ({ page }) => {
  await openInstalled(page);
  await page.evaluate(() => window.perfectDark.set('light'));
  await changeSystem(page, 'dark');
  await expectState(page, 'light', false);
});

const isBare = (page: Page, bare: boolean) =>
  expect(page.locator(`html[${BARE_ATTRIBUTE}]`)).toHaveCount(bare ? 1 : 0);

test('a page with no background is given one and turns black', async ({ page }) => {
  await openInstalled(page, { system: 'dark', background: '', rows: 3 });
  await isBare(page, true);
  expectColor(await blank(page), '#000000');
});

test('a page with no background stays black after off and on again', async ({ page }) => {
  await openInstalled(page, { system: 'dark', background: '' });
  await page.evaluate(() => window.perfectDark.set('light'));
  await page.evaluate(() => window.perfectDark.set('dark'));
  await isBare(page, true);
  expectColor(await blank(page), '#000000');
  // Once more while already on: the check must not take the library's own background for the page's.
  await page.evaluate(() => window.perfectDark.set('dark'));
  await isBare(page, true);
  expectColor(await blank(page), '#000000');
});

// A transition makes the browser report the old color for a while after a rule stops applying.
test('a page that animates color changes still counts as having no background', async ({ page }) => {
  const head = '<style>html{transition:background-color 60s}</style>';
  await openInstalled(page, { system: 'dark', background: '', head });
  await page.evaluate(() => window.perfectDark.set('dark'));
  await isBare(page, true);
  expectColor(await blank(page), '#000000');
});

const IMAGE = 'linear-gradient(#f3f4f6, #f3f4f6)';

for (const { name, css } of [
  { name: 'a body with a background color', css: 'body{background-color:#f3f4f6}' },
  { name: 'a body with a background image', css: `body{background-image:${IMAGE}}` },
  { name: 'a root with a background color', css: 'html{background-color:#f3f4f6}' },
  { name: 'a root with a background image', css: `html{background-image:${IMAGE}}` },
]) {
  // Installed from the head, so the first check runs before there is a body to look at.
  test(`${name} is not given another one`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openPage(page, testPage({ head: `<style>${css}</style>${installScript()}`, rows: 30 }));
    await isBare(page, false);
    const kind = await engineKind(page);
    expectColor(await blank(page), converted('#f3f4f6', kind));
  });
}

// Each of these adds the background at a time when only one of the later checks can see it.
for (const { name, when } of [
  { name: 'before DOMContentLoaded', when: "document.addEventListener('readystatechange', add, { once: true })" },
  { name: 'between DOMContentLoaded and load', when: "document.addEventListener('DOMContentLoaded', add)" },
]) {
  test(`a background that arrives ${name} is noticed`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const late = script(`const add = () => { document.body.style.background = '#f3f4f6'; }; ${when};`);
    await openPage(page, testPage({ head: installScript() + late, rows: 3 }));
    await isBare(page, false);
  });
}

test('the background is checked again when the filter turns on', async ({ page }) => {
  await openInstalled(page, { system: 'dark', background: '' });
  await isBare(page, true);
  await page.evaluate(() => {
    window.perfectDark.set('light');
    document.body.style.background = '#f3f4f6';
    window.perfectDark.set('dark');
  });
  await isBare(page, false);
});
