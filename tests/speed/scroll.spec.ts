import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { BUILT_IN_FILTER } from '../../src/engine.ts';
import { filterMarkup, PAGE_FILTER_ID, PART_FILTER_ID } from '../../src/filter.ts';
import { engineKind, expectColor, openPage, photoDataUrl, pixel, testPage } from '../helpers/page.ts';

const SPRITE = `<svg width="0" height="0" style="position:absolute">${filterMarkup()}</svg>`;

// The positive control: a filter that is certainly expensive. A measure that does not
// put it over the limit cannot tell a cheap filter from one it does not see.
const SLOW_FILTER = 'blur(100px) blur(100px)';

type Variant = 'unfiltered' | 'builtIn' | 'ours' | 'slow';

async function open(page: Page, variant: Variant): Promise<void> {
  const builtIn = [BUILT_IN_FILTER, BUILT_IN_FILTER];
  const [whole, photo] = {
    unfiltered: ['none', 'none'],
    builtIn,
    slow: [SLOW_FILTER, 'none'],
    ours: (await engineKind(page)) === 'svg' ? [`url(#${PAGE_FILTER_ID})`, `url(#${PART_FILTER_ID})`] : builtIn,
  }[variant];
  const photos = Array.from(
    { length: 12 },
    (_, i) => `<img src="${photoDataUrl()}" style="position:absolute;left:300px;top:${i * 2500 + 100}px;width:600px;height:400px">`,
  ).join('');
  const head = `<style>html{filter:${whole};min-height:100vh}img{filter:${photo}}</style>`;
  await openPage(page, testPage({ head, body: SPRITE + photos, background: '#ffffff', rows: 1000 }));
  // A filter that is not drawn would be as fast as no filter.
  if (variant === 'slow') {
    // Just left of the first photo, where only the blur can put color. It takes a full
    // screenshot: Firefox blurs a clipped one without the pixels around the clip.
    const shot = PNG.sync.read(await page.screenshot({ scale: 'css' }));
    const at = (300 * shot.width + 290) * 4;
    expect([...shot.data.subarray(at, at + 3)]).not.toEqual([255, 255, 255]);
  } else {
    expectColor(await pixel(page, 1200, 780), variant === 'unfiltered' ? '#ffffff' : '#000000');
  }
}

const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** Scrolls 40 px per animation frame for 2.5 s and returns the median frame time in ms. */
async function medianFrame(page: Page): Promise<number> {
  const { times, scrolled } = await page.evaluate(
    () =>
      new Promise<{ times: number[]; scrolled: number }>((done) => {
        const times: number[] = [];
        let start = 0;
        let last = 0;
        const frame = (now: number) => {
          if (start) times.push(now - last);
          else start = now;
          last = now;
          window.scrollBy(0, 40);
          if (now - start < 2500) requestAnimationFrame(frame);
          else done({ times, scrolled: window.scrollY });
        };
        requestAnimationFrame(frame);
      }),
  );
  // One step for the first frame, then one for each timed frame.
  expect(scrolled, 'the page did not scroll as far as it was told to').toBe((times.length + 1) * 40);
  return median(times);
}

/**
 * Changes a line of text, takes a screenshot, and returns the median time of that in ms.
 * Unlike animation frame intervals, this waits for the filter to be drawn.
 */
async function medianRepaint(page: Page): Promise<number> {
  await page.evaluate(() => window.scrollTo(0, 0));
  const times: number[] = [];
  for (let i = 0; i < 11; i++) {
    await page.locator('.row').first().evaluate((row, text) => (row.textContent = text), `Changed ${i}`);
    const start = performance.now();
    await page.screenshot();
    times.push(performance.now() - start);
  }
  return median(times);
}

for (const deviceScaleFactor of [1, 2]) {
  test.describe(`at device scale factor ${deviceScaleFactor}`, () => {
    test.use({ deviceScaleFactor });

    test('drawing stays close to the baseline', async ({ page }, info) => {
      await openPage(page, testPage());
      const kind = await engineKind(page);
      const measure = async (variant: Variant) => {
        await open(page, variant);
        return { frame: await medianFrame(page), repaint: await medianRepaint(page) };
      };

      const unfiltered = await measure('unfiltered');
      const builtIn1 = await measure('builtIn');
      const ours1 = await measure('ours');
      const ours2 = await measure('ours');
      const builtIn2 = await measure('builtIn');
      const slow = await measure('slow');

      // A covered or throttled window makes every number meaningless.
      expect(unfiltered.frame, 'invalid run: unfiltered scrolling is slower than a 60 Hz frame').toBeLessThan(20);

      const results = (['frame', 'repaint'] as const).map((by) => {
        const builtIn = (builtIn1[by] + builtIn2[by]) / 2;
        const ours = (ours1[by] + ours2[by]) / 2;
        // In Firefox ours is the built-in filter, so it is held to the unfiltered page.
        const limit = (kind === 'svg' ? builtIn : unfiltered[by]) * 1.5;
        const sees = slow[by] > limit;
        const ms = (...values: number[]) => values.map((v) => v.toFixed(2)).join(', ');
        console.log(
          `${info.project.name} @${deviceScaleFactor}x ${by}: unfiltered ${ms(unfiltered[by])}; ` +
            `built-in ${ms(builtIn)} (${ms(builtIn1[by], builtIn2[by])}); ours ${ms(ours)} (${ms(ours1[by], ours2[by])}); ` +
            `slow ${ms(slow[by])}; limit ${ms(limit)}; ${sees ? 'sees' : 'BLIND to'} the slow filter`,
        );
        return { by, ours, limit, sees };
      });

      expect(results.filter((r) => r.sees).length, 'inconclusive: no measure sees the slow filter').toBeGreaterThan(0);
      for (const { by, ours, limit, sees } of results) {
        if (sees) expect.soft(ours, `median ${by} time`).toBeLessThanOrEqual(limit);
      }
    });
  });
}
