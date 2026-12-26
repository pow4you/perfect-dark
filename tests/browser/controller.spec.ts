import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { build } from 'esbuild';
import type { Options, PerfectDark } from '../../src/index.ts';
import { ON_ATTRIBUTE } from '../../src/rules.ts';
import { engineKind, expectColor, openPage, pixel, testPage } from '../helpers/page.ts';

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
