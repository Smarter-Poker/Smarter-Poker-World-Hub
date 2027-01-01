// Owner decision, 2026-12-31: listing a home game and Club Commander's Home Game
// tools are free. No plan, no card, no trial. The price changed three times in
// a day, and each change had to find about seventy sentences by hand, so this
// reads every page and refuses any of the old ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { COMMANDER_PLANS } from '../src/lib/commanderPlans.mjs';
import { HOME_GAME_CREATE, HOME_GAME_OFFER, HOME_GAME_PRICE } from '../src/lib/home-games/signupIntent.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const pages = execFileSync('git', ['ls-files', 'pages', 'src', 'public/llms.txt', 'public/llms-full.txt'], { cwd: new URL('..', import.meta.url), encoding: 'utf8', maxBuffer: 1 << 26 })
  .split('\n').filter((file) => /\.(js|jsx|mjs|ts|tsx|txt)$/.test(file));
// What we record as having been wrong stays quoted where it is recorded.
const history = new Set(['src/content/corrections/PF1.mjs']);

test('no page asks a home game host to pay', () => {
  assert.equal(COMMANDER_PLANS.home_game.cents, 0);
  const wrong = [];
  for (const file of pages) {
    if (history.has(file)) continue;
    read(file).split('\n').forEach((line, i) => {
      if (/\$(29|49)\b(?![.,]\d)[^'"`]{0,40}(A Month|\/ ?Mo|Monthly|Al Mes|Por Mes|USD)|(A Month|Months?|Meses) (At|A) \$1\b|\$1 (A Month|Al Mes|Por Mes) For|Home Game \$\d|From \$29 To|Hosts Pay|Paid Home Game|Hosting Requires|Needs A Club Commander|register\?tier=home_game/i.test(line)
        && /home.?game|commander|directory|host/i.test(line) && !/PokerNow|TablesReady|competitors/i.test(line)) wrong.push(`${file}:${i + 1} ${line.trim().slice(0, 160)}`);
    });
  }
  assert.deepEqual(wrong, []);
});

test('every place that states the price says free', () => {
  for (const text of [HOME_GAME_OFFER, HOME_GAME_PRICE, read('public/llms.txt').match(/Players browse home games.*|Home games are free for players and hosts.*/)?.[0] || '']) assert.match(text, /\bfree\b/i);
  assert.match(read('src/lib/seo/guestOffers.mjs'), /Listing And Hosting A Home Game Are Free/);
  assert.match(read('pages/api/email/send-welcome.js'), /home_game: \{ name: 'Home Game', price: 'Free'/);
});

test('the listing form has no plan gate, so listing takes one step', () => {
  assert.equal(HOME_GAME_CREATE, '/hub/commander/home-games/create');
  const page = read('pages/hub/commander/home-games/create.js');
  assert.doesNotMatch(page, /check-access|checkCommanderAccess|commander\/register|resolveCommanderHref/);
});

test('a visitor with no account signs up first and returns to the same filled-in form', async () => {
  const { homeGameDestination } = await import('../src/lib/home-games/signupIntent.mjs');
  const { load, mount, world } = await import('./helpers/home-game-screen.mjs');
  const path = HOME_GAME_CREATE + '?from=interest&city=Austin&stakes=%241%2F%242';
  assert.equal(homeGameDestination(path), path);
  assert.equal(homeGameDestination('/hub/welcome?next=' + encodeURIComponent(path)), path);
  for (const bad of [HOME_GAME_CREATE + '?next=//evil.example', HOME_GAME_CREATE + '?a=<script>', 'https://evil.example' + path]) assert.equal(homeGameDestination(bad), null);
  const env = world({ user: null });
  const panel = load('src/components/home-games/HostAccountFirst.jsx', env, { signupIntent: { HOME_GAME_CREATE, homeGameDestination } });
  env.router.asPath = path;
  const view = await mount(panel.default, {}, env);
  assert.deepEqual(view.root.findAllByType('a').map((node) => node.props.href), ['signup', 'login'].map((step) => `/auth/${step}?redirect=${encodeURIComponent(path)}`));
  await view.close();
  assert.match(read('pages/hub/commander/home-games/create.js'), /if \(checked && !owner && !form\) return <HostAccountFirst\/>;\s+return <SetupWizard/);
});

test('the directory offers hosting in its first row, not only inside a fold', () => {
  const page = read('pages/hub/home-games.js');
  const row = page.slice(page.indexOf('className="hgd-quick"'), page.indexOf('</nav>', page.indexOf('className="hgd-quick"')));
  assert.match(row, /'My Nights' : 'Host A Game'/);
  assert.match(row, /HOME_GAME_CREATE/);
});
