// The four tournament tabs on the player page pushed a 390px phone sideways
// (scroll width 428). They wrap instead. Found in the 2026-12-07 sweep.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('the tournament tab row wraps on a phone', () => {
  const src = fs.readFileSync(new URL('../pages/hub/commander/tournaments/index.js', import.meta.url), 'utf8');
  assert.match(src, /<div className="flex flex-wrap gap-2">\s*\{\[\s*\{ id: 'all', label: 'All' \}/);
});
