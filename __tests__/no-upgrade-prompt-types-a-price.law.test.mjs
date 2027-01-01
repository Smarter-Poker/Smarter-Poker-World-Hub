/**
 * AN UPGRADE PROMPT NEVER PRINTS A PRICE SOMEBODY TYPED (2026-12-23).
 *
 * VIPGateModal offered every feature as "Day Pass: 25 Diamonds", from
 * `featureConfig?.cost || 25`: no feature ever carried a cost, so the 25 was all
 * it could print, and the Personal Assistant is 100. Its button led to a page
 * that sells no pass. It is gone; FeatureGatePopup, which shows and charges the
 * server's own price, opens everywhere it did.
 *
 * This fails when any file that shows a VIP or pass prompt writes a price as a
 * number, when the old modal comes back, or when a screen asks the gate for a
 * pass nobody sells.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { DAY_PASS_DIAMONDS } from '../src/content/product/passes.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');

function walk(dir, out = []) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) { if (rel !== 'pages/api' && entry.name !== '__tests__') walk(rel, out); }
    else if (/\.(?:js|jsx|ts|tsx)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

const PROMPT = /<(?:FeatureGate|FeatureGatePopup|VipDialog|VipUpgradePrompt|VipMonthlyCta|VipIntroPrice|OutOfDiamondsModal|GameCostPopup)\b|useFeatureGate\(|useVIPGate\(/;
const prompts = [...walk('src'), ...walk('pages')].filter((path) => path.startsWith('src/components/gates/') || PROMPT.test(read(path)));

/** What something costs, written as a number. A grant ("500 Diamonds And 25 Chips") is not a cost. */
const TYPED_PRICE = [
  /\bcost=\{?["']?\d/i,
  /[cC]ost\b\s*(?:\|\||\?\?|=(?!=))\s*[1-9]/,
  /\b(?:Costs?|Pass:|Unlock(?:ed)? For|Rent(?: It)? For|Pay)\s+\d[\d,]*\s+Diamonds?/i,
  /['"`>]\s*\d[\d,]*\s+Diamonds?(?:\s+(?:Each|A Day|A Game|Per \w+|For \d+ \w+))?\s*['"`<]/i,
];
/** Prints the 500 Diamonds a verified phone is GIVEN, never a charge. */
const GRANTS_ONLY = new Set(['src/components/gates/VerificationConsole.jsx']);
const typed = (src) => TYPED_PRICE.flatMap((re) => strip(src).match(new RegExp(re.source, `${re.flags}g`)) || []);

test('the check sees every way a price was typed, and leaves the server\'s price and a grant alone', () => {
  for (const old of [
    'const dayPassCost = featureConfig?.cost || 25;', '<FeatureGate featureKey="bankroll_pro" cost={25}>',
    "const label = isVip ? 'VIP Free' : '10 Diamonds';", '<p>Each Game Costs 10 Diamonds. Get More</p>',
    'function Popup({ gameCost = 5 })', '<VipGhost>Day Pass: 25 Diamonds</VipGhost>', '<span>150 Diamonds</span>',
  ]) assert.notDeepEqual(typed(old), [], old);
  for (const fine of [
    'const cost = passes?.feature?.cost ?? null;', "<><span>{cost ?? '--'}</span> Diamonds</>", '`${cost} Diamonds`',
    "'Includes 500 Diamonds + 25 Chips. Then $20/Month'", "'500 Free Diamonds On Phone Verify, Or $1 VIP With 500 Diamonds + 25 Chips'",
    '// it used to say cost || 25',
  ]) assert.deepEqual(typed(fine), [], fine);
});

test('no upgrade prompt types a price', () => {
  assert.ok(prompts.length >= 25, `only ${prompts.length} prompts were found`);
  for (const known of ['src/components/gates/FeatureGatePopup.jsx', 'src/components/vip/VipKit.jsx', 'pages/hub/hand-history.js']) {
    assert.ok(prompts.includes(known), known);
  }
  const offenders = prompts.filter((path) => !GRANTS_ONLY.has(path)).map((path) => [path, typed(read(path))]).filter(([, hits]) => hits.length);
  assert.deepEqual(offenders, [], 'read the price from the server (`passes`), or from src/content/product/passes.mjs');
});

test('the old modal is gone and every gate opens the popup that sells at the server\'s price', () => {
  assert.equal(existsSync(join(root, 'src/components/ui/VIPGateModal.js')), false);
  const gated = [...walk('src'), ...walk('pages')].filter((path) => /\buseVIPGate\('/.test(read(path)));
  // A player's own notes are never behind a gate: only a 26th new note is refused, by the database.
  assert.ok(!gated.some((path) => path.endsWith('PlayerNotes.js')), 'player notes are gated again');
  assert.equal(gated.length, 5, gated.join(', '));
  for (const path of gated) {
    assert.doesNotMatch(read(path), /VIPGateModal/, path);
    assert.match(read(path), /\{upgradePopup && <FeatureGatePopup \{\.\.\.upgradePopup\}/, path);
  }
  const hook = strip(read('src/hooks/useVIPGate.js'));
  assert.match(hook, /upgradePopup: upgradeModalVisible && !allowed\s+\? \{ userId, featureKey: dayPassKey, diamonds, passes, onClose: hideUpgradeModal, onAccessGranted \}/);
  // Buying is a reason to ask again, never the answer.
  assert.match(hook, /const onAccessGranted = useCallback\(\(\) => \{\s*setUpgradeModalVisible\(false\);\s*recheck\(\);\s*\}, \[recheck\]\);/);
});

test('each screen asks for the pass that is sold, so buying it opens the screen', () => {
  const hook = read('src/hooks/useVIPGate.js');
  const passKey = new Function(`${hook.match(/const PASS_KEY = Object\.freeze\([\s\S]*?\);/)[0]} return PASS_KEY;`)();
  const asked = new Set([...walk('src'), ...walk('pages')].flatMap((path) => [...read(path).matchAll(/\buseVIPGate\('([\w-]+)'\)/g)].map((m) => m[1])));
  const keys = Object.fromEntries([...asked].map((key) => [key, passKey[key] || key.replace(/-/g, '_')]));
  assert.deepEqual(keys, {
    'gto-training': 'gto_training', 'poker-near-me': 'poker_near_me', 'bankroll-manager': 'bankroll_pro', 'hand-history': 'hand_history',
  });
  for (const [screen, key] of Object.entries(keys)) {
    // Hand history has no pass of its own: VIP or All-Access opens it, and the popup offers only those.
    if (screen === 'hand-history') assert.equal(DAY_PASS_DIAMONDS[key], undefined);
    else assert.ok(DAY_PASS_DIAMONDS[key] > 0, `${screen} asks for ${key}, which is not sold`);
  }
  const popup = strip(read('src/components/gates/FeatureGatePopup.jsx'));
  assert.match(popup, /const noOwnPass = notSold \|\| \(passes \? passes\.feature === null : !FEATURE_CONFIG\[featureKey\]\);/);
  // All-Access is sold on every one of these screens, so the server's grant opens
  // every one of them, whether or not the screen sells a pass of its own.
  assert.match(strip(hook), /const hasDayPass = !isFree && !isVip && access\.isTrial !== true && access\.status === GATE_STATUS\.GRANTED;/);
  assert.match(popup, /\{!noOwnPass && <VipGhost onClick=\{handleUnlockSingle\}/);
});
