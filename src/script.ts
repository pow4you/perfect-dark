/** The entry for `<script src="perfect-dark.js">`: installs the library with the tag's `data-` options. */
import { install } from './index.ts';
import type { PerfectDark, Scheme } from './index.ts';

declare global {
  interface Window {
    perfectDark: PerfectDark;
  }
}

// A mistyped attribute must not stop the script, so unknown values fall back to the defaults.
const scheme = (value: string | undefined): Scheme | undefined =>
  value === 'light' || value === 'dark' ? value : undefined;

// A file loaded as a module has no current script.
const { site, mode } = (document.currentScript as HTMLScriptElement | null)?.dataset ?? {};

window.perfectDark = install({ site: scheme(site), mode: mode === 'auto' ? mode : scheme(mode) });
