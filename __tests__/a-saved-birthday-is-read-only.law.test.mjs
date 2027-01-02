/**
 * A birthday is set once (2027-01-02).
 *
 * Edit Profile offered all three lists on a birthday already on file and sent it with every save.
 * The age gate lets a stated birthday stand, so a player who touched a list would have lost the
 * whole save, and a cleared list was sent as no birthday at all.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadJsx } from './helpers/render-jsx.mjs';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(`../src/components/profile-edit/${path}`, import.meta.url));
const pass = ({ children }) => createElement('div', null, children);

test('a birthday on file is words, and an empty one is three lists from 18 up', async () => {
  const { default: Section } = await loadJsx(at('PokerInfoSection.js'), {
    dynamic: { default: () => pass }, HomeCasinoSelector: { default: () => null }, FavoriteHandPicker: { default: () => null },
  });
  const draw = (profile, savedBirthday) => renderToStaticMarkup(createElement(Section, { profile, savedBirthday, updateField: () => () => {} }));
  const saved = draw({ birthday: '1984-03-09' }, '1984-03-09');
  assert.match(saved, /March 9, 1984/);
  assert.doesNotMatch(saved, /<select|Set Once/);
  // While it is being chosen it stays a choice, however complete it looks.
  const choosing = draw({ birthday: '1984-03-09' }, null);
  assert.equal(choosing.match(/<select/g).length, 3);
  assert.match(choosing, /A Birthday Can Be Set Once/);
  const years = [...choosing.matchAll(/<option value="(\d{4})"/g)].map((m) => Number(m[1]));
  assert.equal(Math.max(...years), new Date().getFullYear() - 18);
});

test('a save carries a birthday only the first time, and only from 18 up', async () => {
  const { isUnder18, isWholeBirthday } = await loadJsx(at('utils.js'));
  assert.equal(isWholeBirthday('1984-03-'), false);
  assert.equal(isWholeBirthday('1984-03-09'), true);
  assert.equal(isUnder18('2009-01-03', new Date(2027, 0, 2, 12)), true);
  assert.equal(isUnder18('2009-01-02', new Date(2027, 0, 2, 12)), false);
  const save = readFileSync(at('profileHandlers.js'), 'utf8');
  assert.match(save, /\.\.\.\(isWholeBirthday\(originalProfile\?\.birthday\) \|\| !isWholeBirthday\(profile\.birthday\)\s*\? \{\}\s*: \{ birthday: profile\.birthday \}\)/);
  assert.equal(save.match(/birthday: profile\.birthday/g).length, 1);
  assert.match(save, /isUnder18\(profile\.birthday\)\) \{\s*setMessage\('Error: Players Must Be 18 Or Older/);
  assert.match(readFileSync(new URL('../pages/hub/profile-edit.js', import.meta.url), 'utf8'), /savedBirthday=\{originalProfile\?\.birthday\}/);
});
