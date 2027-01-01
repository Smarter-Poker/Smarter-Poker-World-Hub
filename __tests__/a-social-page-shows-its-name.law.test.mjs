// LAW (2027-01-01): the name on a social page starts below its cover picture.
// On a phone "The Felt Society" was painted behind the cover and nobody could read whose page it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the words beside the page picture start below the cover, however many lines they take', () => {
  const source = readFileSync(new URL('../pages/hub/social-pages/[pageId].js', import.meta.url), 'utf8');
  const row = source.slice(source.indexOf('{/* Avatar and name */}'), source.indexOf('{page.name}\n', source.indexOf('{/* Avatar and name */}')));
  const over = Number(/marginTop: -(\d+)/.exec(row)?.[1]);
  const words = row.slice(row.lastIndexOf('<div style='));
  assert.ok(over > 0, 'the row reaches over the cover');
  assert.match(words, /alignSelf: 'flex-start'/, 'measured from the top of the row, not its bottom');
  assert.ok(Number(/paddingTop: (\d+)/.exec(words)?.[1]) >= over, 'the words start below the cover');
});
