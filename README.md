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

Perfect Dark isn't on npm. For now, build the script yourself. You need Node.js. In a copy of this repository, run:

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

Printed pages always use the original colors.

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

If you mark an element around a photo, give that element `display: block` or `display: inline-block`. A `<div>` already has it. A `<span>`, `<a>`, `<picture>` or custom element doesn't by default, and Safari then shows only a strip of the photo, about as high as a line of text. Don't use `display: contents`, because "keep" has no effect with it. A photo that you mark itself needs none of this.

## Use it as an ES module

The build also writes `dist/perfect-dark.mjs` and its TypeScript types, `dist/index.d.ts`. The module doesn't start by itself. Call `install`:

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

**Colors**

- Strong colors shift, as the table shows. The red `#dc3545` becomes `#ff7e94`, and the yellow `#ffc107` becomes `#743c00`.
- Black text on bright cyan (`#0dcaf0`) drops from a contrast of 10.7:1 to 4.5:1. That is the lowest of the twelve common pairs.
- Firefox shows slightly different colors than other browsers.
- Strong colors in photos and "keep" elements come back duller. Pure red (`#ff0000`) becomes about `#8f3434`, and `#ffc107` becomes about `#eda865`. In Firefox they become `#ac3f3f` and `#eeb072`. Everyday photo colors barely change.
- Dark shadows turn into light ones. On a dark page, a dialog with a soft shadow gets a glow.

**Pictures and embedded content**

- Photos set as CSS backgrounds turn with the page. Mark the element "keep" to prevent that. Text inside it then keeps its colors too.
- Embedded pages (`<iframe>`) and `<canvas>` elements turn with the page, and so do the photos in them. Mark them "keep" to prevent that.
- Photos and videos in the shadow root of a web component turn with the page, because Perfect Dark's styles don't reach into it. Marking the photo itself does nothing there. Mark the component's own element "keep", as in `<my-gallery data-perfect-dark="keep" style="display: block">`. That covers everything in the component, not only its photos. Without the `display` value, Safari can cut the photos off, as described [above](#photos-videos-and-logos).
- While Perfect Dark converts the page, a photo, video or "keep" element loses any CSS `filter` you gave it.

**Dialogs and backgrounds**

- Dialog backdrops aren't converted in Chrome and Safari. A dark backdrop still darkens the page. In Firefox the backdrop turns with the page, so a dark one becomes a light veil.
- Some pages have no background color when they load and get one later. Perfect Dark notices a background that comes with a new `<style>` or `<link>`. It doesn't notice one that comes from a class change, `insertRule`, a constructed stylesheet or a stylesheet in a shadow root. Until the next switch, or until you call `set()` again, part or all of the new color is missing. On the `<body>`, it covers only the `<body>` and not the rest of the window. On `<html>`, it usually doesn't show at all, because Perfect Dark's own background wins.

**Speed**

- The filter gives the browser more work than an unfiltered page. Speed was measured on one Mac only, and scrolling smoothness couldn't be measured. Try your longest page before you rely on it.

## Run the tests

```sh
npm install
npx playwright install chromium webkit firefox
npm test
```

`npm run test:speed` measures how long filtered pages take to draw. It opens browser windows, which have to stay visible while it runs.

The tests use Playwright's versions of Chromium, WebKit (Safari's engine) and Firefox. The regular Chrome, Safari and Firefox apps haven't been tested yet, and neither have iPhone and iPad.

## What comes next

A browser extension is planned. The [design document](docs/superpowers/specs/2026-12-26-perfect-dark-design.md) explains how Perfect Dark works and why.
