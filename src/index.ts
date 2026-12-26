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

/** Adds the filters and the page rules. They do nothing until the filter is on. */
function addFilter(kind: FilterKind): CSSStyleSheet {
  if (kind === 'svg') {
    const svg = createSvg({ name: 'svg', attributes: { [SVG_ATTRIBUTE]: '' }, children: filterElements() });
    // On the root, not in the body: it may not exist yet, and pages replace it.
    document.documentElement.append(svg);
  }
  // A constructed sheet also works under a security policy that forbids <style>.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(buildRules(kind));
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  return sheet;
}

/**
 * A computed color with no alpha, written `rgba(r, g, b, 0)` or, in the other color forms,
 * with `/ 0` or `/ none` at the end.
 */
const TRANSPARENT = /(^rgba\(.*,|\/) (0|none)\)$/;

function hasBackground(element: Element): boolean {
  const { backgroundColor, backgroundImage } = getComputedStyle(element);
  return !TRANSPARENT.test(backgroundColor) || backgroundImage !== 'none';
}

/** Marks a page that has no background of its own, also one whose body is not there yet. */
function checkBackground(sheet: CSSStyleSheet): void {
  const root = document.documentElement;
  // A page that animates color changes would go on reporting the old color, and would fade ours in.
  const still = sheet.insertRule(':root { transition: none !important; }', sheet.cssRules.length);
  // Otherwise the library's own background would count as the page's.
  root.removeAttribute(BARE_ATTRIBUTE);
  const { body } = document;
  root.toggleAttribute(BARE_ATTRIBUTE, !body || (!hasBackground(root) && !hasBackground(body)));
  // Makes the browser apply the change before transitions are allowed again.
  void getComputedStyle(root).backgroundColor;
  sheet.deleteRule(still);
}

/**
 * Turns the page dark, or light, whenever the wanted look differs from the site's own.
 * Later calls return the first instance and change nothing.
 */
export function install({ site = 'light', mode = 'auto' }: Options = {}): PerfectDark {
  // Before anything is touched, so that a bad option leaves the page as it was.
  check('site', site, SCHEMES);
  check('mode', mode, MODES);
  const host = document as unknown as Record<symbol, PerfectDark | undefined>;
  const installed = host[INSTANCE];
  if (installed) return installed;

  const sheet = addFilter(filterKind(navigator));
  const recheck = () => checkBackground(sheet);
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  let wanted = mode;
  let current: Scheme;

  const update = () => {
    current = wanted === 'auto' ? (system.matches ? 'dark' : 'light') : wanted;
    const on = current !== site;
    root.toggleAttribute(ON_ATTRIBUTE, on);
    if (on) recheck();
  };
  // Stylesheets and the body can arrive after this call.
  document.addEventListener('DOMContentLoaded', recheck);
  addEventListener('load', recheck);
  // So can CSS added later, as by an app that renders itself. A stylesheet's load event does not
  // bubble, so it is caught on the way down.
  document.addEventListener(
    'load',
    ({ target }) => {
      const sheetLoaded = target instanceof HTMLLinkElement || target instanceof HTMLStyleElement;
      if (sheetLoaded && root.hasAttribute(ON_ATTRIBUTE)) recheck();
    },
    true,
  );
  system.addEventListener('change', update);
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
