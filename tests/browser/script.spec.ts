import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { SVG_ATTRIBUTE } from '../../src/rules.ts';
import { changeSystem, expectState, openPage, testPage } from '../helpers/page.ts';

/** A tag for the built script, so that these tests run what ships. */
const tag = (attributes = '') => `<script src="/perfect-dark.js" ${attributes}></script>`;

/** Every error the page reports, including a script that cannot be loaded. */
let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.route('**/perfect-dark.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', path: 'dist/perfect-dark.js' }),
  );
});

test.afterEach(() => expect(errors).toEqual([]));

/** Opens a white test page with `head` in its head. */
async function openWith(page: Page, system: 'light' | 'dark', head: string): Promise<void> {
  await page.emulateMedia({ colorScheme: system });
  await openPage(page, testPage({ head, background: '#ffffff' }));
}

test('a script tag turns a light page dark when the system is dark', async ({ page }) => {
  await openWith(page, 'dark', tag());
  await expectState(page, 'dark', true);
});

test('data-site and data-mode are passed on', async ({ page }) => {
  await openWith(page, 'light', tag('data-site="dark" data-mode="dark"'));
  await expectState(page, 'dark', false);
});

test('unknown values are ignored', async ({ page }) => {
  await openWith(page, 'dark', tag('data-site="blue" data-mode="blue"'));
  await expectState(page, 'dark', true);
  // Following the system is what shows that the mode is auto.
  await changeSystem(page, 'light');
  await expectState(page, 'light', false);
});

test('a second script tag changes nothing', async ({ page }) => {
  await openWith(page, 'dark', tag() + tag('data-site="dark"'));
  await expectState(page, 'dark', true);
  expect(await page.locator(`[${SVG_ATTRIBUTE}]`).count()).toBeLessThanOrEqual(1);
});

test('a script tag added by another script reads its own attributes', async ({ page }) => {
  const add = `<script>
    const added = document.createElement('script');
    added.src = '/perfect-dark.js';
    added.dataset.site = 'dark';
    added.dataset.mode = 'dark';
    document.head.append(added);
  </script>`;
  await openWith(page, 'light', add);
  await expectState(page, 'dark', false);
});

test('a script with no current tag uses the defaults', async ({ page }) => {
  // A module has no `document.currentScript`.
  await openWith(page, 'dark', tag('type="module" data-site="dark"'));
  await expectState(page, 'dark', true);
});
