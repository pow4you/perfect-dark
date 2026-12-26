import type { FilterKind } from '../../src/engine.ts';
import { CURVE, HUE_MATRIX } from '../../src/filter.ts';

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

const quantize = (c: number) => Math.round(Math.min(1, Math.max(0, c)) * 255) / 255;

function curve(c: number): number {
  const at = c * (CURVE.length - 1);
  const low = Math.min(Math.floor(at), CURVE.length - 2);
  return CURVE[low] + (CURVE[low + 1] - CURVE[low]) * (at - low);
}

/**
 * What one pass of the filter does to an opaque color, one 8-bit step per primitive.
 * The built-in filter has a plain invert where the SVG filter has its curve.
 */
export function converted(hex: string, kind: FilterKind): string {
  const transfer = kind === 'svg' ? curve : (c: number) => 1 - c;
  const curved = channels(hex).map((c) => quantize(transfer(c)));
  const rotated = HUE_MATRIX.map((row) => quantize(row.reduce((sum, k, i) => sum + k * curved[i], 0)));
  return '#' + rotated.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('');
}

/** A color after two passes, which is how a photo inside a filtered page is drawn. */
export function restored(hex: string, kind: FilterKind): string {
  return converted(converted(hex, kind), kind);
}

/** One pass of the SVG filter. */
export function simulate(hex: string): string {
  return converted(hex, 'svg');
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}
