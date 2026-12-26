export type FilterKind = 'svg' | 'built-in';

/** Used where the SVG filter can't be: a close equivalent without the contrast curve. */
export const BUILT_IN_FILTER = 'invert(1) hue-rotate(180deg)';

/** Firefox ignores SVG filters on the page root. Firefox on iPhone is WebKit and does not. */
export function filterKind({ userAgent }: { userAgent: string }): FilterKind {
  return userAgent.includes('Firefox/') ? 'built-in' : 'svg';
}
