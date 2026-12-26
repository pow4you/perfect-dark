import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { BUILT_IN_FILTER } from '../../src/engine.ts';
import { filterMarkup, PAGE_FILTER_ID, PART_FILTER_ID } from '../../src/filter.ts';
import { engineKind, expectColor, openPage, photoDataUrl, pixel, testPage } from '../helpers/page.ts';

const SPRITE = `<svg width="0" height="0" style="position:absolute">${filterMarkup()}</svg>`;

type Variant = 'unfiltered' | 'builtIn' | 'ours';

async function open(page: Page, variant: Variant): Promise<void> {
  const builtIn = [BUILT_IN_FILTER, BUILT_IN_FILTER];
  const [whole, photo] = {
    unfiltered: ['none', 'none'],
    builtIn,
    ours: (await engineKind(page)) === 'svg' ? [`url(#${PAGE_FILTER_ID})`, `url(#${PART_FILTER_ID})`] : builtIn,
  }[variant];
  const photos = Array.from(
    { length: 12 },
    (_, i) => `<img src="${photoDataUrl()}" style="position:absolute;left:300px;top:${i * 2500 + 100}px;width:600px;height:400px">`,
  ).join('');
  const head = `<style>html{filter:${whole};min-height:100vh}img{filter:${photo}}</style>`;
  await openPage(page, testPage({ head, body: SPRITE + photos, background: '#ffffff', rows: 1000 }));
  // A filter that is not drawn would be as fast as no filter.
  expectColor(await pixel(page, 1200, 780), variant === 'unfiltered' ? '#ffffff' : '#000000');
}

/** Scrolls 40 px per animation frame for 2.5 s and returns the median frame time in ms. */
function medianFrame(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((done) => {
        const times: number[] = [];
        let start = 0;
        let last = 0;
        const frame = (now: number) => {
          if (start) times.push(now - last);
          else start = now;
          last = now;
          window.scrollBy(0, 40);
          if (now - start < 2500) requestAnimationFrame(frame);
          else done(times.sort((a, b) => a - b)[Math.floor(times.length / 2)]);
        };
        requestAnimationFrame(frame);
      }),
  );
}

for (const deviceScaleFactor of [1, 2]) {
  test.describe(`at device scale factor ${deviceScaleFactor}`, () => {
    test.use({ deviceScaleFactor });

    test('scrolling stays close to the baseline', async ({ page }, info) => {
      await openPage(page, testPage());
      const kind = await engineKind(page);
      const measure = async (variant: Variant) => {
        await open(page, variant);
        return medianFrame(page);
      };

      const unfiltered = await measure('unfiltered');
      const builtIn1 = await measure('builtIn');
      const ours1 = await measure('ours');
      const ours2 = await measure('ours');
      const builtIn2 = await measure('builtIn');
      const builtIn = (builtIn1 + builtIn2) / 2;
      const ours = (ours1 + ours2) / 2;

      const ms = (...values: number[]) => values.map((v) => v.toFixed(2)).join(', ');
      console.log(
        `${info.project.name} @${deviceScaleFactor}x: unfiltered ${ms(unfiltered)}; ` +
          `built-in ${ms(builtIn)} (${ms(builtIn1, builtIn2)}); ours ${ms(ours)} (${ms(ours1, ours2)}) ms`,
      );
      // A covered or throttled window makes every number meaningless.
      expect(unfiltered, 'invalid run: unfiltered scrolling is slower than a 60 Hz frame').toBeLessThan(20);
      // In Firefox ours is the built-in filter, so it is held to the unfiltered page.
      expect(ours).toBeLessThanOrEqual((kind === 'svg' ? builtIn : unfiltered) * 1.5);
    });
  });
}
