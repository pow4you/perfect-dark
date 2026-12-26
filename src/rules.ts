import { BUILT_IN_FILTER } from './engine.ts';
import type { FilterKind } from './engine.ts';
import { PAGE_FILTER_ID, PHOTO_FILTER_ID } from './filter.ts';

/** On `<html>`: the filter is on. */
export const ON_ATTRIBUTE = 'data-perfect-dark-on';
/**
 * On `<html>`: the page has no opaque background color, so it needs one for the filter to turn dark.
 * The value, `html` or `body`, names the element that gets it.
 */
export const BARE_ATTRIBUTE = 'data-perfect-dark-bare';
/** On the `<svg>` that holds the filters. */
export const SVG_ATTRIBUTE = 'data-perfect-dark-svg';

const SVG_ADDRESS = '[src$=".svg" i], [src*=".svg?" i], [src*=".svg#" i], [src^="data:image/svg" i]';

/** Any SVG element, but not HTML inside one. The page CSS declares the prefix. */
const DRAWING = 'svg|*';

/**
 * Elements drawn outside the filters of the elements around them. Chromium and WebKit draw them
 * outside the page filter too; Firefox's page filter covers them.
 */
const OUTSIDE_PAGE = [':modal', ':popover-open', ':fullscreen'];

/** The page CSS. It does nothing until `ON_ATTRIBUTE` is set. */
export function buildRules(kind: FilterKind): string {
  const svg = kind === 'svg';
  const filter = (id: string) => (svg ? `url(#${id})` : BUILT_IN_FILTER);
  const on = `html[${ON_ATTRIBUTE}]`;

  // Photos, videos and "keep" elements get the filter a second time, which cancels the page's.
  // SVG images are taken for logos and drawings, which should turn with the page, as "flip" does.
  const keep = '[data-perfect-dark="keep"]';
  const photo = `:is(img:not(${SVG_ADDRESS}), video, :is(img, video, ${DRAWING})${keep}):not([data-perfect-dark="flip"])`;
  const keptBlock = `${keep}:not(img, video, ${DRAWING})`;
  // Inside a "keep" element, that element has already done it.
  const inKeep = `${keep} *`;
  // :is() skips a name the browser does not know. Listed directly in :not(), that one name would
  // make the browser drop the whole rule, and every photo would come out inverted.
  const outside = `:is(${OUTSIDE_PAGE.join(', ')})`;
  // Outside the page filter there is nothing to cancel.
  const exempt = svg ? `${inKeep}, ${outside}` : inKeep;
  // WebKit draws almost nothing of an SVG element with the page filter's large area.
  const inBox = [`${on} ${photo}:not(${exempt})`];
  if (svg) inBox.push(`${on} ${DRAWING}${outside}:not(${keep}, ${inKeep})`);
  const blocks = [
    on,
    `${on} ${keptBlock}:not(${exempt})`,
    svg
      ? // Everything else out there gets its one pass here, unless a "keep" element contains it.
        `${on} ${outside}:not(${photo}, ${DRAWING}, ${keep}, ${inKeep})`
      : // Firefox draws these outside their "keep" element's filter but inside the page's.
        `${on} ${keep} ${outside}`,
  ];

  return `@namespace svg url(http://www.w3.org/2000/svg);
svg[${SVG_ATTRIBUTE}] { position: absolute; width: 0; height: 0; }
@media not print {
  ${on} { min-height: 100vh !important; }
  ${on}[${BARE_ATTRIBUTE}="html"], ${on}[${BARE_ATTRIBUTE}="body"] > body { background-color: Canvas !important; }
  ${inBox.join(',\n  ')} { filter: ${filter(PHOTO_FILTER_ID)} !important; }
  ${blocks.join(',\n  ')} { filter: ${filter(PAGE_FILTER_ID)} !important; }
}`;
}
