// LAW (2026-12-25): the concept-delivery suite runs as three files, and together
// they run every test exactly once. Why: see PARTS in the suite itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const NAME = 'training-standalone-concept-delivery';

test('every part is run by the authority suite, and each takes a different third', () => {
  const suite = read(`__tests__/${NAME}.test.mjs`);
  const parts = Number(suite.match(/const PARTS = (\d+);/)?.[1]);
  assert.equal(parts, 3);
  assert.match(suite, /if \(declared\+\+ % PARTS !== PART - 1\) return undefined;/);
  const command = JSON.parse(read('package.json')).scripts['test:training:phase6-authority'].split(/\s+/);
  assert.equal(command.filter((word) => word === `__tests__/${NAME}.test.mjs`).length, 1, 'part 1 is the suite itself');
  for (let part = 2; part <= parts; part += 1) {
    const file = `__tests__/${NAME}-part-${part}.test.mjs`;
    assert.equal(command.filter((word) => word === file).length, 1, `${file} must run, or a third of the suite does not`);
    const source = read(file);
    assert.match(source, new RegExp(`__conceptDeliveryPart = ${part};`));
    assert.ok(source.includes(`await import('./${NAME}.test.mjs')`));
  }
  assert.ok(!command.some((word) => word.includes(`${NAME}-part-${parts + 1}`)));
});
