import assert from 'node:assert/strict';
import { test } from 'node:test';

test('the built module can be imported where there is no page', async () => {
  // Not a literal path, so that the type check does not depend on a build.
  const path = '../../dist/perfect-dark.mjs';
  const { install } = await import(path);
  assert.equal(typeof install, 'function');
});
