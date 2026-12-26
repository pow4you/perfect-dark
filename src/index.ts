import { filterKind } from './engine.ts';
import type { FilterKind } from './engine.ts';
import { filterMarkup } from './filter.ts';
import { buildRules, ON_ATTRIBUTE, SVG_ATTRIBUTE } from './rules.ts';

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

/** Adds the filters and the page rules. They do nothing until the filter is on. */
function addFilter(kind: FilterKind): void {
  if (kind === 'svg') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute(SVG_ATTRIBUTE, '');
    svg.innerHTML = filterMarkup();
    // On the root, not in the body: it may not exist yet, and pages replace it.
    document.documentElement.append(svg);
  }
  // A constructed sheet also works under a security policy that forbids <style>.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(buildRules(kind));
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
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

  addFilter(filterKind(navigator));
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  let wanted = mode;
  let current: Scheme;

  const update = () => {
    current = wanted === 'auto' ? (system.matches ? 'dark' : 'light') : wanted;
    root.toggleAttribute(ON_ATTRIBUTE, current !== site);
  };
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
