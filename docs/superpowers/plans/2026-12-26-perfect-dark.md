# Perfect Dark Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A one-script library that turns a light page dark, or a dark page light, with one injected SVG filter (built-in functions in Firefox), and leaves photos alone.

**Architecture:** A pure module builds the SVG markup and a second one builds the CSS rules. A controller injects both and switches them with one attribute on `<html>`. Two thin entry points expose the controller as a classic script and an ES module.

**Tech Stack:** TypeScript, esbuild, Node's built-in test runner, Playwright (Chromium, WebKit, Firefox), pngjs for reading screenshots. No runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-26-perfect-dark-design.md`

## Global Constraints

- No runtime dependencies.
- Filter color space: `color-interpolation-filters="sRGB"`.
- No white layer in the filter, in any engine.
- Firefox ignores SVG filters on the page root, so it uses `invert(1) hue-rotate(180deg)`. Every other engine uses the SVG filter.
- Common color pairs that start at 4.5:1 or better stay at 4.45:1 or better.
- Median frame time while scrolling is at most 1.5 times that of `invert(1) hue-rotate(180deg)`.
- Everything works on a 30,000 px page.
- `package.json` has `"private": true` and no license until the owner picks one. Nothing is published.
- Work on branch `perfect-dark-library`. Do not push. Leave `.idea/` uncommitted.
- Commit in small parts: one logical change per commit, several per task.
- Every commit message contains this line, exactly, in a paragraph of its own after any description:
  `<img src="https://raw.githubusercontent.com/pow4you/git-manager/v1.0.0/src-tauri/icons/128x128.png" height="20" align="absmiddle" alt=""> Created in [Git Manager](https://github.com/pow4you/git-manager)`
- The last line of every commit message is a `Co-Authored-By:` trailer naming the model that did the work, at `noreply@anthropic.com`.

## Review Focus

1. **The visitor's system switches between light and dark while the page is open:** the page follows in `auto` and stays put otherwise. (Task 4)
2. **A framework replaces `<body>`:** the page stays converted. (Task 4)
3. **A photo inside a modal dialog, or a video shown fullscreen:** it looks normal. (Task 3)
4. **A logo address with a cache-buster, such as `logo.svg?v=3`:** it follows the page like any other SVG. (Task 3)
5. **The ES module is imported during server rendering, where there is no `window`:** the import succeeds and does nothing. (Task 5)

## Files

| File | Responsibility |
|---|---|
| `src/filter.ts` | Contrast curve, hue matrix, SVG markup |
| `src/engine.ts` | Chooses the SVG or the built-in filter |
| `src/rules.ts` | CSS rules for each filter kind |
| `src/index.ts` | `install()`, the controller, public types (ES module entry) |
| `src/script.ts` | Classic script entry: reads `data-*`, sets `window.perfectDark` |
| `build.mjs` | esbuild bundles and type output |
| `tests/unit/` | Color math, engine choice, server import |
| `tests/browser/` | Behavior in three browsers |
| `tests/speed/` | Scrolling comparison |
| `tests/helpers/` | Color simulator, test pages, pixel reader |
| `demo/index.html`, `README.md` | Demo and documentation |

---

### Task 1: The filter

**Files:**
- Create: `package.json`, `tsconfig.json`, `.gitignore`, `src/filter.ts`, `tests/helpers/color.ts`
- Test: `tests/unit/filter.test.ts`

**Interfaces:**
- Produces, from `src/filter.ts`:
  - `CURVE: readonly number[]` (65 values)
  - `HUE_MATRIX: readonly (readonly number[])[]` (3 × 3)
  - `PAGE_FILTER_ID = 'perfect-dark-page'`, `PART_FILTER_ID = 'perfect-dark-part'`
  - `filterMarkup(options: { whiteLayer: boolean }): string`, returning both `<filter>` elements. **Task 2 removes the option.**
- Produces, from `tests/helpers/color.ts`:
  - `simulate(hex: string): string`, which applies `CURVE` (linear interpolation) then `HUE_MATRIX`, clamping and rounding to 8 bits after each
  - `contrast(a: string, b: string): number` (WCAG)

- [ ] **Step 1: Create the branch and scaffold**

`git switch -c perfect-dark-library`. In `package.json`: `"name": "perfect-dark"`, `"type": "module"`, `"private": true`, script `"test:unit": "node --test 'tests/unit/*.test.ts'"`. Dev dependencies: `typescript`, `esbuild`, `@playwright/test`, `pngjs`, `@types/pngjs`, `@types/node`. `tsconfig.json`: strict, `target` ES2022, DOM libs, `allowImportingTsExtensions`, `noEmit`. `.gitignore`: `node_modules`, `dist`, `test-results`, `playwright-report`, `.idea`, `.remember`.

- [ ] **Step 2: Write the failing tests**

```ts
const COMMON = [['#1f2328','#ffffff'],['#6b7280','#ffffff'],['#0000ee','#ffffff'],['#0969da','#ffffff'],
  ['#dc3545','#ffffff'],['#6f42c1','#ffffff'],['#198754','#ffffff'],['#000000','#ffc107'],
  ['#78350f','#fef3c7'],['#166534','#dcfce7'],['#991b1b','#fee2e2'],['#000000','#0dcaf0']];

test('common pairs stay readable', () => {
  for (const [a, b] of COMMON) {
    assert.ok(contrast(a, b) >= 4.5);
    assert.ok(contrast(simulate(a), simulate(b)) >= 4.45, `${a} on ${b}`);
  }
});
test('every gray keeps its contrast and survives two passes', () => {
  for (let i = 0; i < 256; i++) {
    const gray = '#' + i.toString(16).padStart(2, '0').repeat(3);
    const kept = contrast(simulate(gray), '#000000') / contrast(gray, '#ffffff');
    assert.ok(Math.abs(kept - 1) < 0.01, gray);
    assert.ok(Math.abs(parseInt(simulate(simulate(gray)).slice(1, 3), 16) - i) <= 1, gray);
  }
});
test('known colors', () => {
  assert.equal(simulate('#ffffff'), '#000000');
  assert.equal(simulate('#0969da'), '#31a8ff');
  assert.equal(simulate('#ffc107'), '#743c00');
});
test('the white layer appears only in the page filter, and only on request', () => {
  assert.equal(filterMarkup({ whiteLayer: false }).match(/feFlood/g), null);
  assert.equal(filterMarkup({ whiteLayer: true }).match(/feFlood/g)?.length, 1);
});
```

- [ ] **Step 3: Run `npm run test:unit`.** Expected: FAIL, `src/filter.ts` not found.

- [ ] **Step 4: Implement `src/filter.ts` and the color helper**

- `CURVE[i]`: treat `i / 64` as an sRGB gray, convert it to luminance `Y`, compute `max(0, 0.0525 / (Y + 0.05) - 0.05)`, convert back to sRGB, round to 4 decimals.
- `HUE_MATRIX`: `[[-0.574, 1.43, 0.144], [0.426, 0.43, 0.144], [0.426, 1.43, -0.856]]`.
- Page filter: optional `feFlood` (white) with `feMerge` under `SourceGraphic`, then `feComponentTransfer` (type `table`), then `feColorMatrix`. Area: `filterUnits="userSpaceOnUse" x="0" y="0" width="20000" height="100000"`.
- Part filter: the last two steps only. Area: `x="-50%" y="-50%" width="200%" height="200%"`, so shadows aren't cut off.

- [ ] **Step 5: Run `npm run test:unit`.** Expected: PASS, 4 tests.

- [ ] **Step 6: Commit** as `feat: add the color filter`.

---

### Task 2: Prove it in real browsers

This is the go/no-go check from the spec. The first run found that Firefox ignores the SVG filter and that the white layer breaks Chromium. This is the revised task. **If a check fails for a reason this task doesn't cover, stop and report.**

**Files:**
- Create: `playwright.config.ts`, `src/engine.ts`, `tests/helpers/page.ts`
- Modify: `src/filter.ts`, `tests/unit/filter.test.ts`
- Test: `tests/unit/engine.test.ts`, `tests/browser/filter.spec.ts`, `tests/speed/scroll.spec.ts`

**Interfaces:**
- Consumes: `PAGE_FILTER_ID`, `PART_FILTER_ID`, `simulate`
- Produces, from `src/filter.ts`: `filterMarkup(): string`, with no options and no `feFlood` or `feMerge`. Page filter area: `filterUnits="userSpaceOnUse" x="-500000" y="0" width="1000000" height="10000000"`.
- Produces, from `src/engine.ts`:
  - `type FilterKind = 'svg' | 'built-in'`
  - `filterKind(nav: { userAgent: string }): FilterKind`: `built-in` only when the user agent contains `Firefox/`
  - `BUILT_IN_FILTER = 'invert(1) hue-rotate(180deg)'`
- Produces, from `tests/helpers/page.ts`:
  - `photoDataUrl(): string`: a 64 × 64 PNG with quadrants `#c3d1c2`, `#0f191b`, `#8a5a3c`, `#5b6f82`
  - `testPage(options: { head?: string; body?: string; background?: string; rows?: number }): string`: 30 px rows, no background unless given
  - `openPage(...)`: serves a page through `page.route` on `http://perfect-dark.test/`
  - `pixel(page: Page, x: number, y: number): Promise<string>`: from a screenshot, in CSS pixels
  - `expectColor(actual: string, expected: string, tolerance = 4): void`, per channel
  - `converted(hex: string, kind: FilterKind): string` and `restored(hex: string, kind: FilterKind): string`: the color after one and after two passes. For `svg`, `simulate` once and twice. For `built-in`, the same math with a plain invert instead of the curve.

- [ ] **Step 1: Unit tests for the engine choice.** Firefox desktop gives `built-in`. Chrome desktop, Safari, Chrome on iPhone (`CriOS/`), Firefox on iPhone (`FxiOS/`, which is WebKit) and an empty user agent give `svg`. All 12 common pairs stay at 4.45:1 or better with the built-in math too.
- [ ] **Step 2: Remove the white layer** from `filterMarkup` and its tests, and set the new area.
- [ ] **Step 3: Configure Playwright.** Projects `chromium` (default headless shell, which has no graphics card), `chromium-gpu` (`channel: 'chromium'`), `webkit` and `firefox`, all at 1280 × 800. Chromium projects use `--force-color-profile=srgb`. Scripts: `"test:browser": "playwright test tests/browser"` and `"test:speed": "playwright test tests/speed --headed --workers=1"`, where speed runs `chromium-gpu`, `webkit` and `firefox` only.
- [ ] **Step 4: Write the browser checks.** The page's CSS is `html{filter:…;min-height:100vh}`, plus `background-color:Canvas` on `html` for the "no background" case. Run each in all four projects:

| Test | Assertion |
|---|---|
| short page, no background | pixel (1200, 780) is `#000000` |
| short page, `body` background `#f3f4f6` | pixel (1200, 780) is `converted('#f3f4f6')` |
| 30,000 px page at top, middle and end, and 200,000 px page at 150,000 | background `#000000`, and a fixed `#0969da` box is `converted('#0969da')` |
| 3,000 px wide page scrolled right, and the same right-to-left scrolled left | background `#000000` |
| photo with the part filter | each quadrant is `restored(...)` |
| white modal dialog and, on a separate page, white popover | pixel inside is `#000000`. With `svg` they have the part filter. With `built-in` they have none. |

- [ ] **Step 5: Run `npm run test:browser`.** Expected: PASS in all four projects.
- [ ] **Step 6: Write and run the scrolling test.** On a 30,000 px page with 12 photos, scroll 40 px per animation frame for 2.5 seconds and record the median frame time at device scale factors 1 and 2. For `svg` engines, compare against the built-in filter and assert `ours <= builtIn * 1.5`. For Firefox, assert at most 1.5 times the unfiltered page. Log unfiltered, built-in and ours. If the unfiltered time isn't a normal frame time, the run is invalid, so say so.
- [ ] **Step 7: Record the measured frame times** under "Not yet verified" in the spec, replacing what is now verified.
- [ ] **Step 8: Commit in parts:** the filter change, the engine choice, the browser checks, the scrolling test, the spec note.

---

### Task 3: Rules for photos, logos and dialogs

**Files:**
- Create: `src/rules.ts`
- Test: `tests/browser/rules.spec.ts`

**Interfaces:**
- Consumes: the filter IDs, `filterMarkup`, `FilterKind`, `BUILT_IN_FILTER`, and the Task 2 helpers
- Produces, from `src/rules.ts`:
  - `ON_ATTRIBUTE = 'data-perfect-dark-on'`, `BARE_ATTRIBUTE = 'data-perfect-dark-bare'`, `SVG_ATTRIBUTE = 'data-perfect-dark-svg'`
  - `buildRules(kind: FilterKind): string`

- [ ] **Step 1: Write the failing tests.** Each page has the rules for its engine, `data-perfect-dark-on` on `<html>`, and the markup when the kind is `svg`. "Looks original" means `restored(...)`. Run in all four projects unless noted.

| Test | Assertion |
|---|---|
| plain `<img>` photo, and one appended after load | looks original |
| black square SVG as `logo.svg`, `logo.svg?v=3` and `data:image/svg+xml,…` | turns `#ffffff` |
| black square PNG with `data-perfect-dark="flip"` | turns `#ffffff` |
| white `<div data-perfect-dark="keep">` | stays `#ffffff` |
| photo inside a "keep" element | looks original |
| white modal dialog with a photo in it | dialog `#000000`, photo looks original |
| white open popover | `#000000` |
| white modal dialog marked "keep" | stays `#ffffff` |
| fullscreen photo (Chromium projects, and Firefox if Playwright allows it) | looks original |
| page with no background and `data-perfect-dark-bare` | `#000000` |
| `page.emulateMedia({ media: 'print' })` | white page stays `#ffffff` |
| `data-perfect-dark-on` removed | page and photo look original |

- [ ] **Step 2: Run `npm run test:browser`.** Expected: FAIL, `src/rules.ts` not found.

- [ ] **Step 3: Write `buildRules`**

For `svg`, the selectors carry the design, so they are given in full:

```css
svg[data-perfect-dark-svg] { position: absolute; width: 0; height: 0; }
@media not print {
  html[data-perfect-dark-on] { filter: url(#perfect-dark-page) !important; min-height: 100vh !important; }
  html[data-perfect-dark-on][data-perfect-dark-bare] { background-color: Canvas; }
  html[data-perfect-dark-on] :is(
    img:not([src$=".svg" i], [src*=".svg?" i], [src*=".svg#" i], [src^="data:image/svg" i]),
    video, [data-perfect-dark="keep"]
  ):not([data-perfect-dark="flip"], [data-perfect-dark="keep"] *, :fullscreen, :modal, :popover-open),
  html[data-perfect-dark-on] :is(:modal, :popover-open, :fullscreen):not(img, video, [data-perfect-dark="keep"]) {
    filter: url(#perfect-dark-part) !important;
  }
}
```

For `built-in`, both filters are `invert(1) hue-rotate(180deg)`. The dialog, popover and fullscreen parts go away: the first selector loses `:fullscreen, :modal, :popover-open` from its `:not()`, and the second selector is dropped, because Firefox's page filter covers those elements. If the Firefox fullscreen test shows otherwise, follow the test and report it.

- [ ] **Step 4: Run `npm run test:browser`.** Expected: PASS.

- [ ] **Step 5: Commit in parts:** the rules with their photo and logo tests, then the dialog, popover and fullscreen tests.

---

### Task 4: The controller

**Files:**
- Create: `src/index.ts`
- Test: `tests/browser/controller.spec.ts`

**Interfaces:**
- Consumes: `filterMarkup`, `filterKind`, `buildRules`, `ON_ATTRIBUTE`, `BARE_ATTRIBUTE`, `SVG_ATTRIBUTE`
- Produces, from `src/index.ts`:

```ts
export type Scheme = 'light' | 'dark';
export type Mode = Scheme | 'auto';
export interface Options { site?: Scheme; mode?: Mode }      // defaults: 'light', 'auto'
export interface PerfectDark { set(mode: Mode): void; readonly current: Scheme }
export function install(options?: Options): PerfectDark;
```

- [ ] **Step 1: Write the failing tests.** Bundle `src/index.ts` with esbuild in the test setup. Set the system scheme with `page.emulateMedia({ colorScheme })`. "On" means `<html>` has `data-perfect-dark-on`.

| Test | Assertion |
|---|---|
| light site, system dark | on, `current === 'dark'` |
| light site, system light | off, `current === 'light'` |
| `site: 'dark'`, system light | on, `current === 'light'` |
| `set('dark')`, `set('light')`, `set('auto')` in turn, system light | on, off, off |
| system changes to dark in `auto` | turns on without a reload |
| system changes to dark after `set('light')` | stays off |
| `install()` called twice | same object returned, at most one `<svg data-perfect-dark-svg>` |
| `<body>` replaced with a new one | a white page still renders `#000000` |
| called from a script in `<head>` | the page has one `<body>`, and the SVG, where used, is a child of `<html>` |
| page sent with `Content-Security-Policy: style-src 'none'` | a white page renders `#000000` |
| `set('blue')` | throws `TypeError`, state unchanged |
| page with no background | has `data-perfect-dark-bare`, renders `#000000` |
| `body` with a background color, and separately a background image | no `data-perfect-dark-bare` once the page has loaded |
| engine is Firefox | no SVG is added |

- [ ] **Step 2: Run `npm run test:browser`.** Expected: FAIL, `src/index.ts` not found.

- [ ] **Step 3: Implement `install`.** Create the SVG with `createElementNS` and append it to `document.documentElement`, only when `filterKind` is `svg`. Add `buildRules(kind)` through `document.adoptedStyleSheets`. Watch `matchMedia('(prefers-color-scheme: dark)')`. The filter is on when `current !== site`. A page is "bare" when neither `<html>` nor `<body>` has a background color or image. Before `<body>` exists, treat the page as bare, then check again on `DOMContentLoaded`, on `load`, and whenever the filter turns on. Keep the instance on `document` under `Symbol.for('perfect-dark')`, so a second copy of the library finds it. Set no inline `style` attributes, because the security policy test forbids them.

- [ ] **Step 4: Run `npm run test:browser`.** Expected: PASS.

- [ ] **Step 5: Commit in parts:** install and mode switching, then the background check, then the edge-case tests.

---

### Task 5: Packages and the script tag

**Files:**
- Create: `src/script.ts`, `build.mjs`
- Modify: `package.json`
- Test: `tests/browser/script.spec.ts`, `tests/unit/server.test.ts`

**Interfaces:**
- Consumes: `install`, `Options`, `PerfectDark`
- Produces: `dist/perfect-dark.js` (classic script), `dist/perfect-dark.mjs`, `dist/index.d.ts`, and `window.perfectDark: PerfectDark`

- [ ] **Step 1: Write the failing tests**

| Test | Assertion |
|---|---|
| `<script src="/perfect-dark.js">` in `<head>`, system dark | on, `perfectDark.current === 'dark'` |
| the same with `data-site="dark" data-mode="dark"` | off, `current === 'dark'` |
| the same with `data-mode="blue"` | behaves as `auto`, no error |
| the script tag twice | at most one SVG, no error |
| Node: `await import('../../dist/perfect-dark.mjs')` | resolves, `typeof install === 'function'` |

- [ ] **Step 2: Implement `src/script.ts`.** Read `document.currentScript.dataset`, ignore unknown values, call `install`, and assign `window.perfectDark`.

- [ ] **Step 3: Write `build.mjs`.** esbuild, minified, target ES2022: `src/script.ts` as IIFE and `src/index.ts` as ESM. `tsc` emits the declarations. In `package.json`, add `exports` (`types`, `import`), `files: ["dist"]`, and the scripts `build` and `test`, where `test` runs build, unit, then browser tests.

- [ ] **Step 4: Run `npm test`.** Expected: PASS. `gzip -c dist/perfect-dark.js | wc -c` prints under 3000.

- [ ] **Step 5: Commit in parts:** the script entry, then the build and package setup.

---

### Task 6: Demo and README

**Files:**
- Create: `demo/index.html`
- Modify: `README.md`
- Test: `tests/browser/demo.spec.ts`

**Interfaces:**
- Consumes: `dist/perfect-dark.js`, `window.perfectDark`

- [ ] **Step 1: Write the failing test.** Open the demo with the system set to light. Click the button named "Dark": the page background becomes `#000000` and the photo looks original. Click "Light": both look original.

- [ ] **Step 2: Build the demo.** One static page with text, links, the four button colors and badges from the spec's common pairs, a form, a photo, an SVG logo, a transparent PNG logo marked "flip", a dialog, and the buttons "Auto", "Light" and "Dark". Use only images made for the demo.

- [ ] **Step 3: Write the README.** Cover, in order: what it does, the one-line setup, the settings table, the photo rules and overrides, the ES module, and every item under "Known limits to document" in the spec. Add that dialog backdrops aren't converted. List only browsers that passed Task 2.

- [ ] **Step 4: Run `npm test`, then `npm run test:speed`.** Expected: PASS. Look at the demo in all three browsers, light and dark.

- [ ] **Step 5: Commit in parts:** the demo with its test, then the README.
