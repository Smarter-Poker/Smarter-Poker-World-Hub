import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

const catalog = read('src/data/diamondStoreData.js');
const store = read('pages/hub/diamond-store.js');
const compare = read('pages/hub/vip-membership/compare.js');
// Since 2026-12-23 every VIP row, Lifetime's included, is in the wall's one list.
// Read as text: this runs in the build, whose Node cannot import a .js module.
const wall = read('src/data/vipWall.js');
const row = (id) => {
  const start = wall.indexOf(`{ id: '${id}'`);
  assert.ok(start > 0, `${id} must remain on the wall`);
  return wall.slice(start, wall.indexOf('},', start) + 2);
};

test('Lifetime VIP receives its own defined digital benefit set', () => {
  assert.match(row('lifetime-diamonds'), /live: true, lifetimeOnly: true/);
  assert.match(wall, /LIFETIME_MONTHLY_DIAMONDS = 2000;/);
  assert.match(row('lifetime-diamonds'), /Issued On The First Of Each Month\. Unused Ones Expire After 90 Days/);
  for (const id of ['rabbit-hunt', 'time-bank', 'throwables']) {
    assert.match(row(id), /lifetime: 'Unlimited'/, id);
  }
  assert.match(row('table-designs'), /lifetime: 'Every Design, Current And Future'/);
  assert.match(wall, /!\(lifetime \? row\.card : row\.lifetimeOnly\)/);
});

test('the paid month rewards stay with the paid plans', () => {
  for (const id of ['promo-chips', 'monthly-diamonds']) assert.match(row(id), /live: true, card: true/, id);
});

test('Lifetime does not claim emoji packs or player tags, which no screen delivers', () => {
  assert.match(row('emojis-and-tags'), /live: false/);
  assert.doesNotMatch(catalog, /Emoji Packs|Player Tags/);
});

test('the store has no benefit list of its own', () => {
  assert.match(catalog, /export function getVipBenefitsForPlan\(interval\) \{\s+return visibleVipWallRows\(\{ lifetime: interval === 'lifetime' \}\);/);
  assert.doesNotMatch(catalog, /VIP_BENEFITS|VIP_LIFETIME_BENEFITS/);
  assert.match(store, /<VipWallList lifetime=\{lifetimeSelected\} \/>/);
  // The caps answer is built beside the allowances it prints; the page renders it.
  const allowances = read('src/data/vipMonthlyAllowances.js');
  assert.match(store, /a: VIP_MONTHLY_CEILINGS_ANSWER,/);
  assert.match(allowances, /Monthly And Yearly VIP Carry Three Honest Monthly Ceilings/);
  assert.match(allowances, /Lifetime VIP Makes Those Three Digital Gameplay Benefits Unlimited/);
  assert.match(allowances, /No More Than Two Per Street/);
});

test('the comparison subpage uses plan-specific counts and names Lifetime extras', () => {
  assert.match(compare, /const benefits = getVipBenefitsForPlan\(plan\.interval\)/);
  assert.match(compare, /\? 'Permanent Full VIP Access'/);
  assert.doesNotMatch(compare, /Permanent Of Full VIP Access/);
  assert.match(compare, /Includes All \$?\{benefits\.length\} Included Benefits For This Plan/);
  assert.match(compare, /Unlimited Throwables, Rabbit Hunts, And Standard Time Banks/);
  assert.match(
    compare,
    /Every Cataloged Digital Table Skin, Background, Card Back, And Dealer Button\s+Included/
  );
  assert.match(compare, /Every VIP Avatar, Frame, Aura, And Safe Digital Feature Pack Included/);
});

test('the Vercel build upload retains the imported Lifetime contract', () => {
  const ignore = read('.vercelignore');
  assert.match(ignore, /!\/__tests__\/marketplace-phase-8-lifetime-entitlements\.test\.mjs/);
});
