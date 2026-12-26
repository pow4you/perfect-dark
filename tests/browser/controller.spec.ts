import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { build } from 'esbuild';
import type { Options, PerfectDark } from '../../src/index.ts';
import { BARE_ATTRIBUTE, ON_ATTRIBUTE, SVG_ATTRIBUTE } from '../../src/rules.ts';
import { converted, engineKind, expectColor, openPage, pixel, testPage } from '../helpers/page.ts';

declare global {
  interface Window {
    PerfectDark: { install(options?: Options): PerfectDark };
    perfectDark: PerfectDark;
    /** Set by one test's page script. */
    bareThen?: boolean;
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
  // With a dark system, only "auto" itself can turn the filter on.
  await page.evaluate(() => window.perfectDark.set('light'));
  await changeSystem(page, 'dark');
  await page.evaluate(() => window.perfectDark.set('auto'));
  await expectState(page, 'dark', true);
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

// Computed colors keep different forms, and each has its own way of saying "fully transparent".
for (const color of ['rgba(255, 255, 255, 0)', 'color(srgb 1 1 1 / 0)', 'oklch(1 0 0 / 0)']) {
  test(`a background of ${color} counts as none`, async ({ page }) => {
    const head = `<style>html,body{background-color:${color}}</style>`;
    await openInstalled(page, { system: 'dark', background: '', head });
    await isBare(page, true);
    expectColor(await blank(page), '#000000');
  });
}

/** Where a page's late CSS can come from. Each adds it and leaves the rest to the browser. */
const LATE_SHEETS = [
  {
    from: 'a <style>',
    add: (page: Page, css: string) =>
      page.evaluate((text) => {
        const style = document.createElement('style');
        style.textContent = text;
        document.head.append(style);
      }, css),
  },
  {
    from: 'a <link>',
    add: async (page: Page, css: string) => {
      await page.route('**/late.css', (route) => route.fulfill({ contentType: 'text/css', body: css }));
      await page.evaluate(() => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'late.css';
        document.head.append(link);
      });
    },
  },
];

for (const { from, add } of LATE_SHEETS) {
  for (const element of ['html', 'body']) {
    // As in an app that renders itself: bare when loaded, styled afterwards.
    test(`a ${element} background from ${from} added after load is noticed`, async ({ page }) => {
      await openInstalled(page, { system: 'dark', background: '' });
      await isBare(page, true);
      await add(page, `${element}{background-color:#ffc107}`);
      await isBare(page, false);
      expectColor(await blank(page), converted('#ffc107', await engineKind(page)));
    });
  }
}

test('a stylesheet that loads while the filter is off leaves the page alone', async ({ page }) => {
  await openInstalled(page, { system: 'dark', background: '' });
  await page.evaluate(() => window.perfectDark.set('light'));
  await page.evaluate(
    () =>
      new Promise((loaded) => {
        const style = document.createElement('style');
        style.textContent = 'html{background-color:#ffc107}';
        style.onload = loaded;
        document.head.append(style);
      }),
  );
  // Nothing has looked again, and the attribute has no effect while the filter is off.
  await isBare(page, true);
  expectColor(await blank(page), '#ffc107');
});

// The background is added between the first check and the one on DOMContentLoaded, and the page
// is read right after that one, before the check on load could make up for it.
test('a background that arrives while the page is parsed is noticed at DOMContentLoaded', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const late = script(`
    const root = document.documentElement;
    const add = () => { document.body.style.background = '#f3f4f6'; };
    document.addEventListener('readystatechange', add, { once: true });
    document.addEventListener('DOMContentLoaded', () => { window.bareThen = root.hasAttribute('${BARE_ATTRIBUTE}'); });
  `);
  await openPage(page, testPage({ head: installScript() + late, rows: 3 }));
  expect(await page.evaluate(() => window.bareThen)).toBe(false);
});

test('a background that arrives between DOMContentLoaded and load is noticed', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const late = script(`
    document.addEventListener('DOMContentLoaded', () => { document.body.style.background = '#f3f4f6'; });
  `);
  await openPage(page, testPage({ head: installScript() + late, rows: 3 }));
  await isBare(page, false);
});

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

/** How many SVG elements the library should have added. */
const sprites = async (page: Page) => ((await engineKind(page)) === 'svg' ? 1 : 0);

const sheetCount = (page: Page) => page.evaluate(() => document.adoptedStyleSheets.length);

test('the SVG filter is added only where it is used', async ({ page }) => {
  await openInstalled(page, { system: 'dark' });
  await expect(page.locator('svg')).toHaveCount(await sprites(page));
  await expect(page.locator(`html > svg[${SVG_ATTRIBUTE}]`)).toHaveCount(await sprites(page));
});

test('a second install returns the first object and changes nothing', async ({ page }) => {
  await openInstalled(page);
  // The library is loaded again first, as when a page holds two copies of it.
  await page.addScriptTag({ content: library });
  const same = await page.evaluate(() => window.PerfectDark.install({ site: 'dark', mode: 'dark' }) === window.perfectDark);
  expect(same).toBe(true);
  await expectState(page, 'light', false);
  await expect(page.locator(`svg[${SVG_ATTRIBUTE}]`)).toHaveCount(await sprites(page));
  expect(await sheetCount(page)).toBe(1);
});

test("the page's own adopted stylesheets are kept", async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const own = script(`
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('body { margin-top: 7px }');
    document.adoptedStyleSheets = [sheet];
  `);
  await openPage(page, testPage({ body: own + installScript() }));
  expect(await sheetCount(page)).toBe(2);
  await expect(page.locator('body')).toHaveCSS('margin-top', '7px');
  expectColor(await blank(page), '#000000');
});

test('a replaced body is still converted', async ({ page }) => {
  await openInstalled(page, { system: 'dark' });
  await page.evaluate(() => document.body.replaceWith(document.createElement('body')));
  expectColor(await blank(page), '#000000');
});

test('install from a script in the head works', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openPage(page, testPage({ head: installScript(), background: '#ffffff' }));
  await expect(page.locator('body')).toHaveCount(1);
  await expect(page.locator(`html > svg[${SVG_ATTRIBUTE}]`)).toHaveCount(await sprites(page));
  expectColor(await blank(page), '#000000');
});

test('a security policy that requires trusted types does not stop it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  // Tries the kind of call that the policy forbids, to show whether it is in force.
  const probe = script(`
    try {
      document.createElement('div').innerHTML = '<b></b>';
    } catch {
      document.documentElement.dataset.enforced = '';
    }
  `);
  const html = testPage({ body: probe + installScript(), background: '#ffffff' });
  await openPage(page, html, { 'content-security-policy': "require-trusted-types-for 'script'" });
  const supported = await page.evaluate(() => 'trustedTypes' in window);
  await expect(page.locator('html[data-enforced]')).toHaveCount(supported ? 1 : 0);
  expectColor(await blank(page), '#000000');
  expect(errors).toEqual([]);
});

test("a security policy that forbids styles doesn't stop it", async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const html = testPage({ body: installScript() });
  await openPage(page, html, { 'content-security-policy': "style-src 'none'" });
  // The page's own style element is refused, which shows that the policy is in force.
  await expect(page.locator('body')).toHaveCSS('margin-top', '8px');
  // Before the screenshot, because Playwright adds styles of its own to take one.
  await expect(page.locator('[style]')).toHaveCount(0);
  expectColor(await blank(page), '#000000');
});

test('set() with an unknown mode throws and changes nothing', async ({ page }) => {
  await openInstalled(page, { system: 'dark' });
  const thrown = await page.evaluate(() => {
    try {
      window.perfectDark.set('blue' as 'dark');
    } catch (error) {
      return (error as Error).name;
    }
  });
  expect(thrown).toBe('TypeError');
  await expectState(page, 'dark', true);
});

for (const options of [{ mode: 'blue' }, { site: 'blue' }]) {
  test(`install(${JSON.stringify(options)}) throws and leaves the page alone`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openPage(page, testPage({ body: script(library) }));
    const before = await page.evaluate(() => document.documentElement.outerHTML);
    const thrown = await page.evaluate((bad) => {
      try {
        window.PerfectDark.install(bad as object);
      } catch (error) {
        return (error as Error).name;
      }
    }, options);
    expect(thrown).toBe('TypeError');
    expect(await page.evaluate(() => document.documentElement.outerHTML)).toBe(before);
    expect(await sheetCount(page)).toBe(0);
    expectColor(await blank(page), '#ffffff');
  });
}
