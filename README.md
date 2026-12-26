<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg" />
    <img src="assets/banner-light.svg" alt="Perfect Dark: light and dark mode for any site, with nothing but a filter" width="100%" />
  </picture>
</h1>

Perfect Dark turns a light page dark, or a dark page light, with one filter. You don't write a second theme or change your styles: the filter converts the page as the browser draws it. Colors keep their hue, and common text and button colors stay readable.

> [!NOTE]
> Perfect Dark is still being built. The color filter works; the script that adds it to a page doesn't exist yet, so there is nothing to install.

## How it works

The filter changes every pixel in two steps:

1. **Flip the brightness.** White becomes black and black becomes white. A plain invert changes the contrast between grays, so some text gets harder to read. Perfect Dark follows a curve that keeps that contrast the same.
2. **Turn the hue back.** Flipping also turns blue into orange. Rotating the hue by 180° makes it blue again.

The same filter converts dark pages to light ones.

Firefox ignores SVG filters on a whole page. There, Perfect Dark uses the browser's own `invert(1) hue-rotate(180deg)`, which looks similar but doesn't keep the exact contrast between grays.

## What happens to colors

| | Before | After (Chrome, Safari) | After (Firefox) |
|---|---|---|---|
| White | `#ffffff` | `#000000` | `#000000` |
| Gray | `#6b7280` | `#727a87` | `#868c9b` |
| Blue | `#0d6efd` | `#259eff` | `#44a5ff` |
| Green | `#198754` | `#1fa56e` | `#3dac78` |
| Red | `#dc3545` | `#ff7e94` | `#ff7f90` |
| Yellow | `#ffc107` | `#743c00` | `#7a3d00` |

Strong colors get lighter or darker: this red turns pink, and this yellow turns brown.

Twelve common text and button color pairs were tested. All of them start at a contrast of 4.5:1 or better, and all of them stay there. Unusual pairs can do worse: of random color pairs that start at 4.5:1, about 31% fall below it.

## What comes next

- A script that sets everything up with one line in your page's `<head>`
- Photos and videos that keep their real colors
- Automatic switching with the visitor's system setting, or by a button on your site
- A browser extension

The full plan is in the [design document](docs/superpowers/specs/2026-12-26-perfect-dark-design.md).

## Run the tests

```sh
npm install
npx playwright install chromium webkit firefox
npm run test:unit
npm run test:browser
```

`npm run test:speed` measures how fast filtered pages scroll and redraw. It opens browser windows, which have to stay visible while it runs.

The tests use Playwright's versions of Chromium, WebKit (Safari's engine) and Firefox. The regular Chrome, Safari and Firefox apps haven't been tested yet, and neither have iPhone and iPad.
