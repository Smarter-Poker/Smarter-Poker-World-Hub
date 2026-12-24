/**
 * LAW: a page that writes the calculator classes loads the calculator styles (2026-12-23).
 *
 * What broke: the PLO5 and PLO6 data page and the Spanish pages used
 * sd-tool-table-frame and sd-tool-links, whose rules hang off the .page class
 * in ToolPageShell.module.css. They never loaded that file, so tables had no
 * padding, columns ran together and buttons touched. Every text and markup
 * test passed, because the words were all there.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('shell-only classes are used only where the shell or its styles are loaded', () => {
  const files = ['pages', 'src/components'].flatMap((dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true })
    .map((f) => path.join(dir, String(f))).filter((f) => /\.jsx?$/.test(f)));
  const users = files.filter((f) => /sd-tool-(table-frame|links|related)\b/.test(read(f)));
  assert.ok(users.length >= 20, `found ${users.length} pages using the classes`);
  assert.deepEqual(users.filter((f) => !/ToolPageShell/.test(read(f))), []);
});

test('a page that borrows the styles puts the scope class on its wrapper', () => {
  for (const f of ['pages/research/plo5-plo6-starting-hand-equity.js', 'src/components/es/SpanishLanding.jsx']) {
    assert.match(read(f), /sd-tool-page \$\{shell\.page\}/, f);
    assert.match(read(f), /sd-tool-main \$\{shell\.main\}/, f);
  }
});
