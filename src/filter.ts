export const PAGE_FILTER_ID = 'perfect-dark-page';
export const PART_FILTER_ID = 'perfect-dark-part';

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (y: number) => (y <= 0.0031308 ? y * 12.92 : 1.055 * y ** (1 / 2.4) - 0.055);

/**
 * Transfer table applied to each channel. For grays, the WCAG contrast against
 * black after the curve equals the contrast against white before it, up to 20:1.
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

// Composites the page over white, so that unpainted areas invert to black.
const WHITE_LAYER =
  '<feFlood flood-color="white" result="white"/>' +
  '<feMerge><feMergeNode in="white"/><feMergeNode in="SourceGraphic"/></feMerge>';

function colorSteps(): string {
  const table = CURVE.join(' ');
  const channels = ['R', 'G', 'B']
    .map((channel) => `<feFunc${channel} type="table" tableValues="${table}"/>`)
    .join('');
  const matrix = [...HUE_MATRIX.map((row) => [...row, 0, 0].join(' ')), '0 0 0 1 0'].join(' ');
  return `<feComponentTransfer>${channels}</feComponentTransfer><feColorMatrix type="matrix" values="${matrix}"/>`;
}

function filter(id: string, area: string, steps: string): string {
  return `<filter id="${id}" color-interpolation-filters="sRGB" ${area}>${steps}</filter>`;
}

/** Both `<filter>` elements. `whiteLayer` applies to the page filter only. */
export function filterMarkup({ whiteLayer }: { whiteLayer: boolean }): string {
  const steps = colorSteps();
  return (
    filter(
      PAGE_FILTER_ID,
      'filterUnits="userSpaceOnUse" x="0" y="0" width="20000" height="100000"',
      (whiteLayer ? WHITE_LAYER : '') + steps,
    ) +
    // The margin keeps shadows from being cut off.
    filter(PART_FILTER_ID, 'x="-50%" y="-50%" width="200%" height="200%"', steps)
  );
}
