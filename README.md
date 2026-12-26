<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg" />
    <img src="assets/banner-light.svg" alt="Perfect Dark: light and dark mode for any site, with nothing but a filter" width="100%" />
  </picture>
</h1>

Perfect Dark turns a light page dark, or a dark page light, with one filter. You don't write a second theme or change your styles: the filter converts the page as the browser draws it. Colors keep their hue, and common text and button colors stay readable.

You add one script to your page. Photos and videos keep their own colors, and the page follows the visitor's system setting or a button on your site.

## Set it up

Perfect Dark is for sites with one look, light or dark. If your site already has its own dark version, remove that version first or don't use Perfect Dark. Otherwise, for visitors whose system is set to dark, the filter turns your dark version light again. They see that right away if your version follows the system, or when they press the button if your site has one for it. To find a version that follows the system, look for `@media (prefers-color-scheme: dark)` and `color-scheme: light dark` in your CSS, and for `<meta name="color-scheme" content="light dark">` in your HTML.

Perfect Dark isn't on npm. For now, build the script yourself. You need Node.js 18 or later. In a copy of this repository, run:

```sh
npm install
npm run build
```

Copy `dist/perfect-dark.js` to your site and load it in the `<head>` of your page:

```html
<script src="perfect-dark.js"></script>
```

That is the whole setup. A visitor whose system is set to dark now sees a dark page. Keep the tag in the `<head>`, without `defer` or `async`. Otherwise the page can show its original colors for a moment.

To see it on a finished page, build the script and open [`demo/index.html`](demo/index.html) in your browser. It needs no server.

## Settings

You can set two things on the script tag:

| Attribute | Values | Meaning |
|---|---|---|
| `data-site` | `light` (default), `dark` | How your site looks without Perfect Dark |
| `data-mode` | `auto` (default), `light`, `dark` | How visitors see it. `auto` follows their system setting |

If your site is already dark, say so. Visitors who prefer light then get a light page:

```html
<script src="perfect-dark.js" data-site="dark"></script>
```

Use this only if your site is always dark. It doesn't help a site that has both a light and a dark version.

The script also adds `perfectDark` to the page, so your own code can switch:

| Code | What it does |
|---|---|
| `perfectDark.set(mode)` | Switches to `'auto'`, `'light'` or `'dark'`. Any other value throws a `TypeError` |
| `perfectDark.current` | Tells you what is showing: `'light'` or `'dark'` |

This button switches between light and dark:

```html
<button type="button" onclick="perfectDark.set(perfectDark.current === 'dark' ? 'light' : 'dark')">
  Light or dark
</button>
```

Perfect Dark doesn't remember what a visitor chose. If the choice should last, save it on your site and call `set()` on the next page.

Printed pages always use the original colors. Perfect Dark also stays off while the visitor's browser forces its own colors on every page, as with a high-contrast theme. `current` then tells you the system setting.

If a framework replaces the whole document, call `set()` afterwards. It puts back whatever Perfect Dark had added to the page.

## Photos, videos and logos

- **Photos and videos keep their colors.** This covers every `<img>` and `<video>` in the page, also those you add later, but not those in the shadow root of a web component (see [Known limits](#known-limits)). They sit inside the filtered page, so they get the filter a second time, which cancels the first.
- **SVG images turn with the page,** because most of them are logos and icons. Perfect Dark recognizes them by an address that ends in `.svg` or starts with `data:image/svg`.

If that is wrong for an element, mark it:

```html
<!-- Keeps its colors, along with everything inside it. -->
<div data-perfect-dark="keep" style="background: #ffffff; color: #000000">
  Black on white, also on a dark page.
</div>

<!-- Turns with the page. A black logo on a transparent background becomes white. -->
<img src="logo.png" alt="Our logo" data-perfect-dark="flip" />
```

Give a "keep" element that contains text its own background, as above. Without one, its dark text ends up on the dark page and can't be read.

Don't give a "keep" element `display: contents`, because "keep" has no effect with it.

## Use it as an ES module

The build also writes `dist/perfect-dark.mjs` and its TypeScript types, `dist/perfect-dark.d.mts`. Copy both files to the same folder. The module doesn't start by itself. Call `install`:

```js
import { install } from './perfect-dark.mjs';

const perfectDark = install({ site: 'light', mode: 'auto' });

perfectDark.set('dark');
console.log(perfectDark.current); // 'dark'
```

The two options take the same values as the attributes on the script tag, and you can leave out both. The values shown are the defaults.

You can import the module on a server. Call `install` only in the browser. Browsers run modules after they have read the page, so the original colors can show for a moment. The script tag avoids that.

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

## Known limits

The most common cases come first. Unless a limit says otherwise, it applies only while Perfect Dark converts the page.

**Colors**

- Strong colors shift, as the table shows. The red `#dc3545` becomes `#ff7e94`, and the yellow `#ffc107` becomes `#743c00`.
- Black text on bright cyan (`#0dcaf0`) drops from a contrast of 10.7:1 to 4.5:1. That is the lowest of the twelve common pairs.
- Dark shadows turn into light ones. On a dark page, a dialog with a soft shadow gets a glow.
- Strong colors in photos and "keep" elements come back duller. Pure red (`#ff0000`) becomes about `#8f3434`, and `#ffc107` becomes about `#eda865`. In Firefox they become `#ac3f3f` and `#eeb072`. Everyday photo colors barely change.
- Firefox shows slightly different colors than other browsers.

**Photos and pictures**

- A photo covers a badge or overlay that comes before it in the HTML and has no `z-index`. Give the badge `z-index: 1`.
- Black diagrams, formulas and logos in transparent PNGs end up black on black, because Perfect Dark takes them for photos. Mark them "flip".
- In Chrome and Firefox, the `alt` text of an image that doesn't load ends up black on black too. "flip" also makes it readable, but then the image turns with the page if it does load.
- Photos set as CSS backgrounds turn with the page. Mark the element "keep" to prevent that. Text inside it then keeps its colors too.
- A photo, video or "keep" element loses any CSS `filter` you gave it.
- If a `<picture>` has a photo in its `<source>` and an SVG placeholder in its `<img>`, the photo turns with the page. Mark the `<img>` "keep".

**Page background**

- A translucent background color on the page, such as `rgba(0, 0, 0, 0.05)`, loses its tint.
- On a page shorter than the window, a centered background image moves to the middle of the window.
- In Safari, a fixed bar in the space that `margin-top` on `<html>` leaves free is missing at the top of the page. Use `padding-top` instead.
- Perfect Dark notices a background that comes with a new `<style>` or `<link>` after the page has loaded. It doesn't notice one that comes from a class change, `insertRule`, a constructed stylesheet, a stylesheet in a shadow root or a script that replaces the `<body>`. Until the next switch, or until you call `set()` again, part or all of the new color is missing. If the page had no background before, a color on the `<body>` covers only the `<body>` and not the rest of the window. A color on `<html>`, or on a `<body>` that already had an image or a translucent color or replaces one that did, doesn't show at all.
- If a script replaces the `<body>` and the new one has no background color of its own, the page can turn white in Chrome until you call `set()`.

**Dialogs and "keep" elements**

- Dialog backdrops aren't converted in Chrome and Safari. A dark backdrop still darkens the page. In Firefox the backdrop turns with the page, so a dark one becomes a light veil.
- An element with `position: fixed` inside a "keep" element is placed relative to that element, not to the window.
- In Chrome and Safari, elements with their own `view-transition-name` show their original colors for a moment during a view transition.

**Embedded content and web components**

- Embedded pages (`<iframe>`) and `<canvas>` elements turn with the page, and so do the photos in them. Mark them "keep" to prevent that.
- An embedded page that also uses Perfect Dark is converted twice, so on a dark page it turns light again. Mark the `<iframe>` "keep".
- Photos and videos in the shadow root of a web component turn with the page, because Perfect Dark's styles don't reach into it. Marking the photo itself does nothing there. Mark the component's own element "keep", as in `<my-gallery data-perfect-dark="keep">`. That covers everything in the component, not only its photos.
- A modal dialog that opens inside a shadow root isn't converted in Chrome and Safari.

**Speed**

- The filter gives the browser more work than an unfiltered page. Speed was measured on one Mac only, and scrolling smoothness couldn't be measured. Try your longest page before you rely on it.
- In Chrome, images with `loading="lazy"` all load at once while Perfect Dark converts the page, so visitors download every picture on it.

## Browsers

Perfect Dark needs Chrome or Edge 88, Safari 16.4 or Firefox 101, or a later version. These numbers come from compatibility tables. The oldest versions weren't tested.

The tests use Playwright's versions of Chromium, WebKit (Safari's engine) and Firefox. The regular Chrome, Safari and Firefox apps haven't been tested yet, and neither have iPhone and iPad.

## Run the tests

The tests need Node.js 22.18 or later. If you use version 23, they need 23.6 or later.

```sh
npm install
npx playwright install chromium webkit firefox
npm test
```

`npm run test:speed` measures how long filtered pages take to draw. It opens browser windows, which have to stay visible while it runs.

On one Mac, tests that click failed in WebKit while the display was off, and passed with the display on.

## What comes next

A browser extension is planned. The [design document](docs/superpowers/specs/2026-12-26-perfect-dark-design.md) explains how Perfect Dark works and why.
