import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILT_IN_FILTER, filterKind } from '../../src/engine.ts';

const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';

test('desktop Firefox gets the built-in filter', () => {
  const firefox = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:162.0) Gecko/20100101 Firefox/162.0';
  assert.equal(filterKind({ userAgent: firefox }), 'built-in');
});

test('every other browser gets the SVG filter', () => {
  const others = {
    chrome: `${mac} AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36`,
    safari: `${mac} AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15`,
    iPhoneChrome: `${iPhone} CriOS/156.0.0.0 Mobile/15E148 Safari/604.1`,
    iPhoneFirefox: `${iPhone} FxiOS/162.0 Mobile/15E148 Safari/605.1.15`,
    empty: '',
  };
  for (const [name, userAgent] of Object.entries(others)) {
    assert.equal(filterKind({ userAgent }), 'svg', name);
  }
});

test('the built-in filter inverts and rotates the hue', () => {
  assert.equal(BUILT_IN_FILTER, 'invert(1) hue-rotate(180deg)');
});
