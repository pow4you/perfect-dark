import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterMarkup } from '../../src/filter.ts';
import { contrast, converted, restored, simulate } from '../helpers/color.ts';

const COMMON = [['#1f2328','#ffffff'],['#6b7280','#ffffff'],['#0000ee','#ffffff'],['#0969da','#ffffff'],
  ['#dc3545','#ffffff'],['#6f42c1','#ffffff'],['#198754','#ffffff'],['#000000','#ffc107'],
  ['#78350f','#fef3c7'],['#166534','#dcfce7'],['#991b1b','#fee2e2'],['#000000','#0dcaf0']] as const;

test('common pairs stay readable', () => {
  for (const [a, b] of COMMON) {
    assert.ok(contrast(a, b) >= 4.5);
    assert.ok(contrast(simulate(a), simulate(b)) >= 4.45, `${a} on ${b}`);
  }
});

test('common pairs stay readable with the built-in filter', () => {
  for (const [a, b] of COMMON) {
    assert.ok(contrast(converted(a, 'built-in'), converted(b, 'built-in')) >= 4.45, `${a} on ${b}`);
  }
});

test('the built-in math inverts where the SVG math curves', () => {
  assert.equal(converted('#6b7280', 'svg'), simulate('#6b7280'));
  assert.equal(restored('#8a5a3c', 'svg'), simulate(simulate('#8a5a3c')));
  assert.equal(converted('#f3f4f6', 'built-in'), '#0a0b0d');
  assert.equal(restored('#f3f4f6', 'built-in'), '#f3f4f6');
});

test('every gray keeps its contrast and survives two passes', () => {
  for (let i = 0; i < 256; i++) {
    const gray = '#' + i.toString(16).padStart(2, '0').repeat(3);
    const kept = contrast(simulate(gray), '#000000') / contrast(gray, '#ffffff');
    assert.ok(Math.abs(kept - 1) < 0.01, gray);
    assert.ok(Math.abs(parseInt(simulate(simulate(gray)).slice(1, 3), 16) - i) <= 1, gray);
  }
});

test('known colors', () => {
  assert.equal(simulate('#ffffff'), '#000000');
  assert.equal(simulate('#0969da'), '#31a8ff');
  assert.equal(simulate('#ffc107'), '#743c00');
});

test('neither filter composites anything behind its source', () => {
  assert.doesNotMatch(filterMarkup(), /feFlood|feMerge/);
});

test('the page filter area reaches far past the page on every side', () => {
  assert.match(filterMarkup(), /id="perfect-dark-page"[^>]* filterUnits="userSpaceOnUse" x="-500000" y="-500000" width="1000000" height="10500000"/);
});
