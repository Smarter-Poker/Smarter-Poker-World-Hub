// The store header art is derived, never hand-placed: scripts/art/derive-store-headers.py
// cuts every seal and scene from the masters in .agent/art/store-headers and
// writes scripts/art/store-headers.manifest.json with the hashes of the script,
// the masters and each output. #3285 once shipped an older Diamonds seal than
// the script produced; this test makes that impossible to merge again.
//
// Changed the script, a master or an output? Re-run
//   python3 scripts/art/derive-store-headers.py .
// and commit the outputs together with the regenerated manifest.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MANIFEST = JSON.parse(readFileSync(join(ROOT, 'scripts/art/store-headers.manifest.json'), 'utf8'));
const sha256 = (rel) => createHash('sha256').update(readFileSync(join(ROOT, rel))).digest('hex');
const RERUN = 're-run `python3 scripts/art/derive-store-headers.py .` and commit its outputs with the manifest';

test('the derive script is the one that produced the committed store header art', () => {
  for (const [rel, hash] of Object.entries(MANIFEST.script)) {
    assert.equal(sha256(rel), hash, `${rel} changed since the art was derived: ${RERUN}`);
  }
});

test('every committed store header image is exactly what the derive script wrote', () => {
  const files = Object.entries(MANIFEST.files);
  assert.equal(files.length, 24, 'eight headers x seal, scene and phone scene');
  for (const [rel, hash] of files) {
    assert.ok(existsSync(join(ROOT, rel)), `${rel} is missing`);
    assert.equal(sha256(rel), hash, `${rel} differs from the derived output: ${RERUN}`);
  }
  // No store-* header image exists outside the manifest.
  const onDisk = readdirSync(join(ROOT, 'public/images/smarterdesign/headers'))
    .filter((f) => /^store-.*\.webp$/.test(f))
    .map((f) => `public/images/smarterdesign/headers/${f}`)
    .sort();
  assert.deepEqual(onDisk, Object.keys(MANIFEST.files).sort());
});

test('the masters the art was cut from are the committed masters', () => {
  const masters = Object.entries(MANIFEST.masters);
  assert.equal(masters.length, 16, 'a seal and a scene master per header');
  for (const [rel, hash] of masters) {
    assert.equal(sha256(rel), hash, `${rel} changed since the art was derived: ${RERUN}`);
  }
});
