export const PAGE_FILTER_ID = 'perfect-dark-page';
export const PART_FILTER_ID = 'perfect-dark-part';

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

/** Both `<filter>` elements. */
export function filterMarkup(): string {
  const steps = colorSteps();
  return (
    filter(
      PAGE_FILTER_ID,
      // Far larger than any page, because whatever falls outside is not drawn.
      // The negative start covers right-to-left pages that scroll sideways.
      'filterUnits="userSpaceOnUse" x="-500000" y="0" width="1000000" height="10000000"',
      steps,
    ) +
    // The margin keeps shadows from being cut off.
    filter(PART_FILTER_ID, 'x="-50%" y="-50%" width="200%" height="200%"', steps)
  );
}
