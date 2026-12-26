/** For the page, and for any element inside it whose content can hang out of it. */
export const PAGE_FILTER_ID = 'perfect-dark-page';
/**
 * For photos and videos, which stay in their box, and for SVG elements, of which WebKit draws almost
 * nothing with the large area.
 */
export const PHOTO_FILTER_ID = 'perfect-dark-photo';

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (y: number) => (y <= 0.0031308 ? y * 12.92 : 1.055 * y ** (1 / 2.4) - 0.055);

/**
 * Transfer table applied to each channel. For grays, the WCAG contrast against
 * black after the curve equals the contrast against white before it, up to 21:1.
 */
export const CURVE: readonly number[] = Array.from({ length: 65 }, (_, i) => {
  const y = toLinear(i / 64);
  const flipped = Math.max(0, 0.0525 / (y + 0.05) - 0.05);
  return Math.round(toSrgb(flipped) * 10000) / 10000;
});

/** 180-degree hue rotation. */
export const HUE_MATRIX: readonly (readonly number[])[] = [
  [-0.574, 1.43, 0.144],
  [0.426, 0.43, 0.144],
  [0.426, 1.43, -0.856],
];

/** A description of an SVG element, to build it from or to write it out. */
export interface SvgElement {
  name: string;
  attributes: Record<string, string>;
  children?: SvgElement[];
}

function svgElement(name: string, attributes: Record<string, string>, children?: SvgElement[]): SvgElement {
  return { name, attributes, children };
}

function colorSteps(): SvgElement[] {
  const tableValues = CURVE.join(' ');
  const channels = ['R', 'G', 'B'].map((channel) => svgElement(`feFunc${channel}`, { type: 'table', tableValues }));
  const values = [...HUE_MATRIX.map((row) => [...row, 0, 0].join(' ')), '0 0 0 1 0'].join(' ');
  return [svgElement('feComponentTransfer', {}, channels), svgElement('feColorMatrix', { type: 'matrix', values })];
}

function filter(id: string, area: Record<string, string>): SvgElement {
  return svgElement('filter', { id, 'color-interpolation-filters': 'sRGB', ...area }, colorSteps());
}

/** Both `<filter>` elements. They differ only in their area: what falls outside it is not drawn. */
export function filterElements(): SvgElement[] {
  return [
    // Far larger than any page. The negative start covers right-to-left pages that scroll sideways,
    // and a margin above the root.
    filter(PAGE_FILTER_ID, {
      filterUnits: 'userSpaceOnUse',
      x: '-500000',
      y: '-500000',
      width: '1000000',
      height: '10500000',
    }),
    // The margin keeps shadows from being cut off. With the large area, Chromium without a graphics
    // card takes almost three times as long to draw a page full of photos.
    filter(PHOTO_FILTER_ID, { x: '-50%', y: '-50%', width: '200%', height: '200%' }),
  ];
}

// No value needs escaping: they are numbers and names from this file.
function markup({ name, attributes, children }: SvgElement): string {
  const open = [name, ...Object.entries(attributes).map(([key, value]) => `${key}="${value}"`)].join(' ');
  return children ? `<${open}>${children.map(markup).join('')}</${name}>` : `<${open}/>`;
}

/** Both `<filter>` elements as markup, for a page written as text. */
export function filterMarkup(): string {
  return filterElements().map(markup).join('');
}
