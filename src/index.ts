import { filterKind } from './engine.ts';
import type { FilterKind } from './engine.ts';
import { filterElements } from './filter.ts';
import type { SvgElement } from './filter.ts';
import { BARE_ATTRIBUTE, buildRules, ON_ATTRIBUTE, SVG_ATTRIBUTE } from './rules.ts';

export type Scheme = 'light' | 'dark';
export type Mode = Scheme | 'auto';

export interface Options {
  /** How the page looks without the filter. */
  site?: Scheme;
  /** How it should look; `auto` follows the system setting. */
  mode?: Mode;
}

export interface PerfectDark {
  set(mode: Mode): void;
  /** How the page looks now. */
  readonly current: Scheme;
}

const SCHEMES: readonly Scheme[] = ['light', 'dark'];
const MODES: readonly Mode[] = [...SCHEMES, 'auto'];
/** Where the instance is kept on `document`, shared by every copy of the library on the page. */
const INSTANCE = Symbol.for('perfect-dark');

function check(name: keyof Options, value: string, allowed: readonly string[]): void {
  if (!allowed.includes(value)) {
    throw new TypeError(`perfect-dark: ${name} must be one of ${allowed.join(', ')}, not ${value}`);
  }
}

// Element by element: a security policy that requires trusted types refuses markup as a string.
function createSvg({ name, attributes, children = [] }: SvgElement): SVGElement {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name) as SVGElement;
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  element.append(...children.map(createSvg));
  return element;
}

/** Makes the filters and the page rules, without adding them to the page. */
function createParts(kind: FilterKind) {
  // A constructed sheet also works under a security policy that forbids <style>.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(buildRules(kind));
  const svg =
    kind === 'svg'
      ? createSvg({ name: 'svg', attributes: { [SVG_ATTRIBUTE]: '' }, children: filterElements() })
      : undefined;
  return { sheet, svg };
}

/** Adds what is not on the page, or not any more. It does nothing until the filter is on. */
function addParts({ sheet, svg }: ReturnType<typeof createParts>): void {
  const { documentElement: root, adoptedStyleSheets: sheets } = document;
  if (!sheets.includes(sheet)) document.adoptedStyleSheets = [...sheets, sheet];
  // On the root, not in the body: it may not exist yet, and pages replace it.
  if (svg && svg.parentNode !== root) root.append(svg);
}

/**
 * Computed colors that let something show through. An opaque color has no alpha part; the others
 * are written `rgba(r, g, b, a)` or, in the other color forms, with `/ a` at the end.
 */
const TRANSLUCENT = /^rgba\(|\//;
const TRANSPARENT = /(^rgba\(.*,|\/) (0|none)\)$/;

/**
 * The element that needs a background color, if any. The browser fills the window with the
 * background of `<html>` or, if that has none at all, with the one of `<body>`. The filter needs an
 * opaque color there, and the page's image has to stay where it is.
 */
function bareElement(root: Element, body: Element | null): 'html' | 'body' | undefined {
  const own = getComputedStyle(root);
  if (!TRANSLUCENT.test(own.backgroundColor)) return;
  if (!body || own.backgroundImage !== 'none' || !TRANSPARENT.test(own.backgroundColor)) return 'html';
  const { backgroundColor, backgroundImage } = getComputedStyle(body);
  if (!TRANSLUCENT.test(backgroundColor)) return;
  return backgroundImage === 'none' && TRANSPARENT.test(backgroundColor) ? 'html' : 'body';
}

/** Marks a page whose background is missing or see-through. */
function checkBackground(sheet: CSSStyleSheet): void {
  const { documentElement: root, body } = document;
  // A page that animates color changes would go on reporting the old color, and would fade ours in.
  const still = sheet.insertRule(':root, body { transition: none !important; }', sheet.cssRules.length);
  // Otherwise the library's own background would count as the page's.
  root.removeAttribute(BARE_ATTRIBUTE);
  const bare = bareElement(root, body);
  if (bare) root.setAttribute(BARE_ATTRIBUTE, bare);
  // Makes the browser apply the change before transitions are allowed again.
  for (const element of [root, body]) if (element) void getComputedStyle(element).backgroundColor;
  sheet.deleteRule(still);
}

/**
 * Turns the page dark, or light, whenever the wanted look differs from the site's own. It stays off
 * while the browser forces its own colors on pages, as for a high-contrast theme.
 * Later calls return the first instance and change nothing.
 */
export function install({ site = 'light', mode = 'auto' }: Options = {}): PerfectDark {
  // Before anything is touched, so that a bad option leaves the page as it was.
  check('site', site, SCHEMES);
  check('mode', mode, MODES);
  const host = document as unknown as Record<symbol, PerfectDark | undefined>;
  const installed = host[INSTANCE];
  if (installed) return installed;

  // An older browser that can't make the stylesheet throws here, with the page as it was.
  const parts = createParts(filterKind(navigator));
  const recheck = () => checkBackground(parts.sheet);
  const system = matchMedia('(prefers-color-scheme: dark)');
  // The visitor has picked every color, so there is nothing left to convert.
  const forced = matchMedia('(forced-colors: active)');
  let wanted = mode;
  let current: Scheme;

  const update = () => {
    current = wanted === 'auto' || forced.matches ? (system.matches ? 'dark' : 'light') : wanted;
    const on = current !== site && !forced.matches;
    // Each time, because a page can drop them, or replace the root element.
    addParts(parts);
    document.documentElement.toggleAttribute(ON_ATTRIBUTE, on);
    if (on) recheck();
  };
  // From a script in the head, the body arrives after this call, and long before DOMContentLoaded if
  // the page has scripts to wait for.
  if (!document.body) {
    new MutationObserver((_, observer) => {
      if (!document.body) return;
      observer.disconnect();
      recheck();
    }).observe(document.documentElement, { childList: true });
  }
  // Stylesheets can arrive later still.
  document.addEventListener('DOMContentLoaded', recheck);
  addEventListener('load', recheck);
  // So can CSS added later, as by an app that renders itself. A stylesheet's load event does not
  // bubble, so it is caught on the way down.
  document.addEventListener(
    'load',
    ({ target }) => {
      const sheetLoaded = target instanceof HTMLLinkElement || target instanceof HTMLStyleElement;
      if (sheetLoaded && document.documentElement.hasAttribute(ON_ATTRIBUTE)) recheck();
    },
    true,
  );
  system.addEventListener('change', update);
  forced.addEventListener('change', update);
  update();

  const instance: PerfectDark = {
    set(next) {
      check('mode', next, MODES);
      wanted = next;
      update();
    },
    get current() {
      return current;
    },
  };
  host[INSTANCE] = instance;
  return instance;
}
