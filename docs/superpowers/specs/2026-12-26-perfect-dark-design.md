# Perfect Dark: design

Status: approved 2026-12-26. Revised the same day after the browser check: no white layer, and a
built-in filter for Firefox (the owner chose this).

## What it is

A small library that turns a light page dark, or a dark page light, with one SVG filter
(Firefox uses a built-in equivalent). The site's
author adds one script. Colors keep their hue, text stays readable, and photos keep looking like
photos. Nobody writes a second theme.

## Goals

- One script tag is the whole setup.
- Gray text and surfaces keep their exact contrast ratio (in Firefox: a similar one).
- Common colored text and buttons stay at 4.5:1 or better when they started there.
- Photos and video look normal without any markup.
- Pages of any length work in current Chromium, Safari and Firefox.

## Non-goals for the first version

- Restyling individual sites, or reading and rewriting their CSS.
- A browser extension.
- Remembering the visitor's choice. The site stores it if it wants to.
- A softer "dark gray" background option. White becomes pure black.
- Publishing to npm. That is a separate step with its own go-ahead.

## What would make it a failure

- Scrolling that feels slow in any supported browser.
- Text that was readable becoming unreadable on an ordinary site.
- Blank or half-converted pages.

## Decided by the project owner

- It is a library for other people's sites.
- The filter does the color work. Sites don't have to change their styles.
- Setup is a script that injects the SVG.
- Photos are exempt from the filter.
- Firefox uses the built-in filter. Chromium and Safari use the SVG.

## Approaches

| | Original recipe, tuned (chosen) | Exact contrast | Vivid color |
|---|---|---|---|
| How | Contrast curve instead of a plain invert, then a 180° hue rotation | Computes each pixel's brightness and solves for the exact flipped contrast | Lightness flip, then fixes unreadable colors |
| Contrast | Exact for grays. About 31% of random readable color pairs fall below 4.5:1, but none of the 12 common ones tested | About 3% fall below | About 87% fall below |
| Color | Strong colors get lighter or darker: red buttons turn pink, yellow turns brown | Closest to the original | Strongest |
| Repaint in WebKit | About 23 ms (the browser's own invert and hue-rotate: about 36 ms) | About 1,900 ms | Not timed. It has more steps than exact |

The owner was shown exact contrast as the recommendation and did not object. Later tests ruled it
out: it is too slow in Safari and goes blank on pages longer than roughly 8,000 to 12,000 px. The
tuned original recipe is the replacement, and the owner approved that change with this document.

Mixing the two (exact in Chromium, tuned in Safari) was rejected. The same site would look different
in each browser, and in one of two Chromium runs the exact filter took over 600 ms per draw.

## How it works

### The filter

In order, all in the sRGB color space (`color-interpolation-filters="sRGB"`):

1. **Contrast curve.** `feComponentTransfer` with a 65-point table per channel. For a gray with
   relative luminance `Y`, the output luminance is `0.0525 / (Y + 0.05) - 0.05`. This keeps WCAG
   contrast ratios between grays, and applying it twice returns the original.
2. **Hue rotation.** `feColorMatrix` with the 180° matrix. Its rows sum to 1, so grays pass through
   unchanged:

   ```
   -0.574  1.43   0.144
    0.426  0.43   0.144
    0.426  1.43  -0.856
   ```

The page also needs three things while the filter is on:

- **A large filter area:** `filterUnits="userSpaceOnUse" x="-500000" y="0" width="1000000"
  height="10000000"`. The negative start covers right-to-left pages that scroll sideways.
- **`min-height: 100vh` on `<html>`.** Otherwise Chromium converts only the content of a short page.
- **A background, if the page has none.** When neither `<html>` nor `<body>` sets one, `<html>` gets
  the browser's default page color (`Canvas`). Without it, Chromium leaves the page light while its
  text turns white. A page's own background is never touched.

An earlier version put a white layer inside the filter instead. It is gone: it blanked long pages in
WebKit, lost elements on very long pages in Chromium, and switched the whole filter off in Chromium
without a graphics card.

**Firefox** ignores SVG filters on the page root. There the page and the photos use
`invert(1) hue-rotate(180deg)`. All 12 common color pairs stay at 4.5:1 or better, but grays don't
keep their exact contrast: `#6b7280` on white goes from 4.8:1 to 6.4:1.

The same filter handles dark to light.

### Photos

Photos sit inside the filtered page, so they can't be skipped. Instead they get the same filter
again, which cancels the first pass. Transparency survives.

- **Exempt by default:** `img` and `video`.
- **Not exempt by default:** images whose address ends in `.svg` or starts with `data:image/svg`.
  These are mostly logos and icons.
- **Overrides:** `data-perfect-dark="keep"` exempts any element. `data-perfect-dark="flip"` makes an
  image follow the page, which is what a black logo in a transparent PNG needs.
- **Nesting:** an image inside a "keep" element gets no filter of its own. Otherwise it would be
  flipped a third time.

These are plain CSS rules, so images added later are covered without watching the page.

On six landscape and nature photos, the average color error after restoring was 0.2 to 3.6 (OKLab
distance × 100). Five were between 0.2 and 1.2. The worst, a very saturated plant close-up, kept 69%
of its saturation.

### Dialogs, popovers and fullscreen

Chromium and WebKit draw these above the page, outside the page filter: a modal dialog stayed white on
a dark page. So there each one gets the filter directly, and photos inside are exempt as usual. A photo,
video or "keep" element shown fullscreen gets no filter at all, because there is no page filter to
cancel. Firefox's page filter does cover dialogs and popovers, so they need nothing extra there. Dialog
backdrops are left alone.

### Setup and API

```html
<script src="perfect-dark.js"></script>
```

It goes in the `<head>` so the page never flashes. The script:

1. Appends one hidden `<svg>` to the `<html>` element, not `<body>`, so frameworks that replace the
   body don't remove it.
2. Adds its rules as a constructed stylesheet, which works on sites that block inline styles.
3. Turns the filter on when the scheme the visitor wants differs from the site's own.

| Setting | Values | Default |
|---|---|---|
| `data-site` on the script tag | `light`, `dark` (the site's own look) | `light` |
| `data-mode` on the script tag | `auto`, `light`, `dark` | `auto` (follows the visitor's system) |
| `perfectDark.set(mode)` | `auto`, `light`, `dark` | |
| `perfectDark.current` | `light` or `dark` (what is showing) | |

Loading the script twice does nothing the second time. Printing always uses the original colors.

### What ships

- `perfect-dark.js`, a classic script with no dependencies, plus an ES module and TypeScript types.
- A demo page with common UI, photos, a logo and a switch.
- A README with setup, the photo rules and the known limits.

## Known limits to document

- Strong colors shift. `#dc3545` becomes `#ff7e94`, and `#ffc107` becomes `#743c00`.
- Black text on bright cyan (`#0dcaf0`) drops from 10.7:1 to 4.5:1, the lowest of the common pairs.
- Photos set as CSS backgrounds flip unless marked "keep", and "keep" also exempts text inside.
- Colors differ slightly between Firefox and other browsers.
- An exempt image loses any CSS filter the site gave it while Perfect Dark is on.

## Testing

- **Color math:** gray contrast within rounding, and the common color pairs from the prototype tests
  at 4.45:1 or better when they started at 4.5:1. The tolerance covers 8-bit rounding.
- **Browsers:** Chromium, WebKit and Firefox, each with a short page, a 30,000 px page, a page with no
  background, a fixed header, photos, a transparent logo, a "keep" element containing an image, and
  switching modes.
- **Speed:** scroll the long page at 1280 × 800. Median frame time must be no worse than 1.5 times the
  browser's built-in `invert(1) hue-rotate(180deg)`.

**First task:** run the browser and speed checks on a bare version of the filter before building the
rest. If Firefox or real scrolling fails, stop and revisit this design.

## Not yet verified

Scrolling speed, measured 2026-12-26 in visible windows on a 60 Hz display, on a 30,000 px page with
12 photos, at device scale factors 1 and 2. A deliberately slow filter (a doubled 100 px blur) was
measured alongside, to show what each measure can see.

**Animation frame intervals cannot see filter cost.** In Chromium, WebKit and Firefox the slow filter
also stayed at the display's frame time (16.7 or 17 ms). The page scrolled as far as it was told to,
but these figures say nothing about how expensive any filter is.

**Screenshot time after a text change does see it.** Median milliseconds, scale factor 1 / 2, from one
run. It includes capturing and encoding the picture, so it is not a frame time.

| Browser | Unfiltered | Built-in filter | Perfect Dark | Slow filter |
|---|---|---|---|---|
| Chromium with a graphics card | 46 / 47 | 39 / 48 | 34 / 56 | 81 / 161 |
| WebKit | 11 / 29 | 21 / 99 | 16 / 85 | 230 / 244 |
| Firefox | 9 / 51 | 21 / 85 | 20 / 79 (the built-in filter) | 101 / 188 |

What this supports:

- **WebKit:** Perfect Dark draws no slower than the built-in filter.
- **Chromium:** within 1.5 times the built-in filter. Times move in steps of about one frame, so
  smaller differences are invisible.
- **Firefox:** the limit is the built-in filter, as for every browser, and Perfect Dark is the built-in
  filter there, so it cannot miss it. That filter does cost more than no filter (20 against 9 ms, and 79
  against 51 ms, in this run).

Times vary widely between runs (unfiltered Chromium at scale factor 1 was 31 ms in one and 46 ms in
another), so treat single figures as rough.

Still open:

- Real scrolling smoothness, which neither measure shows directly. Scrolling was also timed with the
  frame-rate cap off, in Firefox (`layout.frame_rate` 0) and Chromium (`--disable-frame-rate-limit`),
  and that was blind to the slow filter too. So smoothness has to be judged by eye.
- The regular Firefox, Chrome and Safari apps. Tests ran in Playwright's builds.
- Speed in Chromium without a graphics card.
- iPhone and iPad.

## Left to the builder

- Build tooling, file layout and test runner.
- How native scrollbars and form controls should look.
- The license is the owner's choice and is needed before publishing.
