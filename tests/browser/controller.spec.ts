import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { build } from 'esbuild';
import type { Options, PerfectDark } from '../../src/index.ts';
import { BARE_ATTRIBUTE, ON_ATTRIBUTE, SVG_ATTRIBUTE } from '../../src/rules.ts';
import {
  blank,
  changeSystem,
  converted,
  engineKind,
  expectColor,
  expectState,
  forceColors,
  openPage,
  photoDataUrl,
  pixel,
  QUADRANTS,
  screen,
  testPage,
} from '../helpers/page.ts';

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

test.describe('with forced colors', () => {
  const expectOff = async (page: Page, current: 'light' | 'dark') => {
    expect(await page.evaluate(() => window.perfectDark.current)).toBe(current);
    await expect(page.locator(`html[${ON_ATTRIBUTE}]`)).toHaveCount(0);
  };

  for (const system of ['light', 'dark'] as const) {
    test(`the page is left alone in every mode, on a ${system} system`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: system, forcedColors: 'active' });
      await openPage(page, testPage());
      const untouched = await blank(page);
      await openInstalled(page, { system });
      expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
      for (const mode of ['auto', 'light', 'dark'] as const) {
        await page.evaluate((next) => window.perfectDark.set(next), mode);
        await expectOff(page, system);
        expectColor(await blank(page), untouched);
      }
    });
  }

  test('the filter goes off when they start and comes back when they end, in the last mode', async ({ page }) => {
    await openInstalled(page, { options: { mode: 'dark' } });
    await expectState(page, 'dark', true);
    await forceColors(page, 'active');
    await expectOff(page, 'light');
    await forceColors(page, 'none');
    await expectState(page, 'dark', true);

    await page.evaluate(() => window.perfectDark.set('light'));
    await forceColors(page, 'active');
    await page.evaluate(() => window.perfectDark.set('dark'));
    await expectOff(page, 'light');
    await forceColors(page, 'none');
    await expectState(page, 'dark', true);
  });
});

/** Checks which element the library gives a background color, if any. */
async function isBare(page: Page, element: 'html' | 'body' | false): Promise<void> {
  const root = page.locator('html');
  if (element) await expect(root).toHaveAttribute(BARE_ATTRIBUTE, element);
  else await expect(root).not.toHaveAttribute(BARE_ATTRIBUTE);
}

test('a page with no background is given one and turns black', async ({ page }) => {
  await openInstalled(page, { system: 'dark', background: '', rows: 3 });
  await isBare(page, 'html');
  expectColor(await blank(page), '#000000');
});

test('a page with no background stays black after off and on again', async ({ page }) => {
  await openInstalled(page, { system: 'dark', background: '' });
  await page.evaluate(() => window.perfectDark.set('light'));
  await page.evaluate(() => window.perfectDark.set('dark'));
  await isBare(page, 'html');
  expectColor(await blank(page), '#000000');
  // Once more while already on: the check must not take the library's own background for the page's.
  await page.evaluate(() => window.perfectDark.set('dark'));
  await isBare(page, 'html');
  expectColor(await blank(page), '#000000');
});

// A transition makes the browser report the old color for a while after a rule stops applying.
test('a page that animates color changes still counts as having no background', async ({ page }) => {
  const head = '<style>html{transition:background-color 60s}</style>';
  await openInstalled(page, { system: 'dark', background: '', head });
  await page.evaluate(() => window.perfectDark.set('dark'));
  await isBare(page, 'html');
  expectColor(await blank(page), '#000000');
});

for (const element of ['html', 'body']) {
  // Installed from the head, so the first check runs before there is a body to look at.
  test(`an opaque background color on the ${element} is not given another one`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const head = `<style>${element}{background-color:#ffc107}</style>${installScript()}`;
    await openPage(page, testPage({ head, rows: 30 }));
    await isBare(page, false);
    expectColor(await blank(page), converted('#ffc107', await engineKind(page)));
  });
}

const TEXT = '#1f2328';

/** Backgrounds that let the browser's white show through, and the colors to look for in each. */
const SEE_THROUGH = [
  {
    name: 'a pattern with gaps',
    // Straight edges on whole pixels, so that nothing is blended.
    css: 'linear-gradient(#ffc107 8px, transparent 8px) 0 0 / 20px 20px',
    page: '#ffffff',
    image: ['#ffc107'],
  },
  { name: 'an image that does not repeat', css: `url(${photoDataUrl()}) no-repeat`, page: '#ffffff', image: QUADRANTS },
  { name: 'a translucent color', css: 'rgba(0, 0, 0, 0.05)', page: '#f2f2f2', image: [] },
];

const styleRule = (selector: string) => (css: string) => ({ head: `<style>${selector}{background:${css}}</style>` });

for (const { name, css, page: pageColor, image } of SEE_THROUGH) {
  for (const { where, element, setup } of [
    { where: 'on the html', element: 'html', setup: styleRule('html') },
    { where: 'on the body', element: 'body', setup: styleRule('body') },
    // Only an important rule wins over this one.
    { where: "in the body's style attribute", element: 'body', setup: (own: string) => ({ bodyStyle: `background:${own}` }) },
  ] as const) {
    test(`${name} ${where} stays, on a black page with light text`, async ({ page }) => {
      const { head = '', bodyStyle = '' } = setup(css) as { head?: string; bodyStyle?: string };
      const html = testPage({
        head: `${head}<style>body{margin:10px;color:${TEXT}}p{margin:200px 0;font:80px sans-serif}</style>${installScript()}`,
        body: '<p>HHHH</p>',
      }).replace('<body>', `<body style="${bodyStyle}">`);
      const drawn = async (colorScheme: 'light' | 'dark') => {
        await page.emulateMedia({ colorScheme });
        await openPage(page, html);
        return screen(page);
      };
      const before = await drawn('light');
      const after = await drawn('dark');

      // Every pixel of a known color has to have turned into the right one, in the same place.
      const kind = await engineKind(page);
      const expected = new Map([...image, TEXT].map((color) => [color, converted(color, kind)]));
      expected.set(pageColor, '#000000');
      for (const [from, to] of expected) {
        const places = before.places(from);
        expect(places.length, `${from} should be on the page`).toBeGreaterThan(500);
        for (const color of new Set(places.map(after.at))) expectColor(color, to);
      }
      await isBare(page, element);
    });
  }
}

test('a body that animates color changes gets its background at once', async ({ page }) => {
  const head = `<style>body{background:${SEE_THROUGH[1].css};transition:background-color 60s}</style>`;
  await openInstalled(page, { system: 'dark', background: '', head });
  await page.evaluate(() => window.perfectDark.set('dark'));
  expectColor(await blank(page), '#000000');
  await isBare(page, 'body');
});

// Computed colors keep different forms, and each has its own way of saying "fully transparent".
for (const color of ['rgba(255, 255, 255, 0)', 'color(srgb 1 1 1 / 0)', 'oklch(1 0 0 / 0)']) {
  test(`a background of ${color} counts as none`, async ({ page }) => {
    const head = `<style>html,body{background-color:${color}}</style>`;
    await openInstalled(page, { system: 'dark', background: '', head });
    await isBare(page, 'html');
    expectColor(await blank(page), '#000000');
  });
}

test.describe('while a script loads', () => {
  // Playwright waits for the page's fonts before a screenshot, and in WebKit and Firefox they are
  // not ready until the page has loaded.
  test.beforeEach(() => {
    process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY = '1';
  });
  test.afterEach(() => {
    delete process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY;
  });

  for (const element of ['html', 'body']) {
    test(`a dark site with its background on the ${element} is readable`, async ({ page }) => {
      // A deferred script holds DOMContentLoaded back, so the page is on screen long before it.
      let release = () => {};
      const pending = new Promise<void>((done) => (release = done));
      await page.route('**/slow.js', async (route) => {
        await pending;
        await route.fulfill({ contentType: 'text/javascript', body: '' });
      });
      // From a file, so that the load event of the <style> above is over when the library starts.
      await page.route('**/library.js', (route) => route.fulfill({ contentType: 'text/javascript', body: library }));
      await page.emulateMedia({ colorScheme: 'light' });
      const css = `${element}{background:#111111;color:#eeeeee}p{margin:0;font:80px sans-serif}`;
      const head =
        `<style>${css}</style><script src="library.js"></script>` +
        script("PerfectDark.install({ site: 'dark' });") +
        '<script defer src="slow.js"></script>';
      await openPage(page, testPage({ head, body: '<p>HHHH</p>' }), {}, 'commit');
      await page.locator('p').waitFor();

      const kind = await engineKind(page);
      const expectReadable = async () => {
        expectColor(await blank(page), converted('#111111', kind));
        // The middle of the first letter's left stem.
        expectColor(await pixel(page, 11, 30), converted('#eeeeee', kind));
      };
      expect(await page.evaluate(() => document.readyState)).not.toBe('complete');
      await expectReadable();
      release();
      await page.waitForLoadState('load');
      await expectReadable();
    });
  }
});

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
      await isBare(page, 'html');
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
  await isBare(page, 'html');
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
  await isBare(page, 'html');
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

for (const { name, remove } of [
  { name: 'its stylesheet', remove: () => void (document.adoptedStyleSheets = []) },
  { name: 'its SVG', remove: () => document.querySelector('html > svg')?.remove() },
  {
    name: 'the whole document',
    remove: () => {
      const root = document.createElement('html');
      root.innerHTML = '<head></head><body></body>';
      root.style.background = '#ffffff';
      document.documentElement.replaceWith(root);
    },
  },
]) {
  test(`set() works again after the page has replaced ${name}`, async ({ page }) => {
    await openInstalled(page, { system: 'dark' });
    await page.evaluate(remove);
    // Twice, so that a second copy of anything would show.
    await page.evaluate(() => window.perfectDark.set('dark'));
    await page.evaluate(() => window.perfectDark.set('dark'));
    await expectState(page, 'dark', true);
    await expect(page.locator(`html > svg[${SVG_ATTRIBUTE}]`)).toHaveCount(await sprites(page));
    expect(await sheetCount(page)).toBe(1);
  });
}

test('a browser without constructed stylesheets gets an error and an untouched page', async ({ page }) => {
  await openPage(page, testPage({ body: script(library), background: '#ffffff' }));
  const { thrown, before, after } = await page.evaluate(() => {
    const html = () => document.documentElement.outerHTML;
    window.CSSStyleSheet = class {
      constructor() {
        throw new TypeError('Illegal constructor');
      }
    } as unknown as typeof CSSStyleSheet;
    const before = html();
    let thrown = '';
    try {
      window.PerfectDark.install({ mode: 'dark' });
    } catch (error) {
      thrown = (error as Error).message;
    }
    return { thrown, before, after: html() };
  });
  expect(thrown).toBe('Illegal constructor');
  expect(after).toBe(before);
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
