// EVERY REWARD POP-UP IS THE ONE CARD (Dan, 2026-12-31).
//
// "This pop up is trash, and I'm sure all the other ones that would pop up on other
// days are trash as well." The daily reward notice was a flat box around a small
// picture, and the missed-day, stamp, diamond and celebration pop-ups each drew their
// own. They all use RewardPop now: the reward lit on the table, inside the steel rim.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const at = (file) => new URL('../' + file, import.meta.url);
const read = (file) => readFileSync(at(file), 'utf8');
const css = read('src/components/rewards/RewardPop.module.css');

test('no reward pop-up draws a card of its own', () => {
  const uses = {
    'src/components/rewards/ClubCheckIn.jsx': /<RewardPop\b/,
    'src/components/rewards/PassportVisit.jsx': /<RewardPop\b/,
    'src/components/diamonds/CelebrationManager.tsx': /<RewardPop\b/,
    'src/components/diamonds/DiamondToast.jsx': /className=\{pop\.strip\}[\s\S]*<RewardRow/,
    'src/components/hub/WelcomePackageNudge.jsx': /className=\{pop\.strip\}[\s\S]*<RewardRow/,
    'pages/hub/daily-rewards/index.js': /<dialog[\s\S]*className=\{pop\.pop\}[\s\S]*<RewardStage/,
    'pages/hub/daily-rewards/collection.js': /<dialog[\s\S]*className=\{pop\.pop\}[\s\S]*<RewardStage/,
  };
  for (const [file, card] of Object.entries(uses)) {
    assert.match(read(file), card, file);
    assert.doesNotMatch(read(file), /visitNotice|linear-gradient/, file + ' paints its own surface');
  }
});

test('every reward any day can offer has its large picture', () => {
  const { index } = JSON.parse(read('public/rewards/daily-v2/catalog.json'));
  assert.ok(index.length > 100);
  const drawn = ['diamonds', 'medal', 'profilepin', 'stamp2', 'stamp3', 'stamp4', 'stamp6', 'stamp16', 'stamp19'];
  for (const art of new Set([...index.map((row) => row.art), ...drawn])) {
    const file = `public/rewards/daily-v2/${art}.webp`;
    assert.ok(existsSync(at(file)), file + ' is missing');
    const bytes = readFileSync(at(file));
    assert.equal(bytes.toString('latin1', 12, 16), 'VP8X', file + ' has no transparent canvas');
    const side = Math.max(bytes.readUIntLE(24, 3), bytes.readUIntLE(27, 3)) + 1;
    assert.ok(side >= 500, `${file} is ${side}px: a pop-up shows it large, so it needs 500px or more`);
  }
  for (const [, url] of css.matchAll(/url\("([^"]+)"\)/g)) assert.ok(existsSync(at('public' + url)), url);
  assert.ok(existsSync(at('public/rewards/pop/gift-v1.webp')));
});

test('the card moves only for players who allow motion, and keeps the house colors', () => {
  const still = css.slice(0, css.indexOf('@media (prefers-reduced-motion: no-preference)'));
  assert.doesNotMatch(still, /animation:/);
  assert.match(css, /chrome-readout\.webp/);
  for (const file of ['src/components/rewards/RewardPop.module.css', 'src/components/diamonds/CelebrationManager.tsx'])
    assert.doesNotMatch(read(file), /#ffd700|#8a2be2|#ff6b9d|gold|purple/i, file);
});

test('the reward keeps the height the stage gives it, whatever the page says about pictures', () => {
  for (const picture of ['.object img,\n.mirror img', '.plinth img']) {
    const rule = css.slice(css.indexOf(picture + ' {')).split('}')[0];
    assert.match(rule, /height: 100% !important/, picture + ' would overflow on a phone and lose its reflection');
  }
});
