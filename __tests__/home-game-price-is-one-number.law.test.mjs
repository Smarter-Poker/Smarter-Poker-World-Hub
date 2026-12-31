// Owner decision, 2026-12-30: listing a home game is the Home Game plan, $1 a
// month on a card for three months, then $29. Before it, about forty pages
// called hosting free while the Host button asked for a paid plan, and the
// create page let anyone who had its address list without one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { COMMANDER_PLANS, FIRST_MONTH_CENTS } from '../src/lib/commanderPlans.mjs';
import { checkCommanderAccess, homeGameSignupPath, HOME_GAME_OFFER, HOME_GAME_PRICE } from '../src/lib/home-games/signupIntent.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const pages = execFileSync('git', ['ls-files', 'pages', 'src', 'public/llms.txt', 'public/llms-full.txt'], { cwd: new URL('..', import.meta.url), encoding: 'utf8', maxBuffer: 1 << 26 })
  .split('\n').filter((file) => /\.(js|jsx|mjs|ts|tsx|txt)$/.test(file));
// What we record as having been wrong stays quoted where it is recorded.
const history = new Set(['src/content/corrections/PF1.mjs']);

test('no page quotes an old home game price or calls listing a game free', () => {
  const wrong = [];
  for (const file of pages) {
    if (history.has(file)) continue;
    read(file).split('\n').forEach((line, i) => {
      if (/\$49 (A Month|USD A Month|Monthly|Al Mes|Por Mes)[^'"`]{0,20}\$1|Home Game \$49|From \$49 To \$299|Free For Hosts And Players(?!\. Recurring)|(Listing|Hosting)( A| Your)?( Single)?( Live)?( Home)?( Game)?[^.'"`]{0,45} (Is|Are|Stays) (Separate And )?Free\b(?! (To Browse|For Players))|List Your (Home )?Game (100% )?Free|Home Games Listing Is Free|Directory Listings Are Free/i.test(line)
        && /home.?game|commander|directory|host/i.test(line) && !/PokerNow Is Free|Venue Listing|Claiming A Listing|Printable Poster/i.test(line)) wrong.push(`${file}:${i + 1} ${line.trim().slice(0, 140)}`);
    });
  }
  assert.deepEqual(wrong, []);
});

test('every sentence about the price is the price that is charged', () => {
  const { cents, introMonths } = COMMANDER_PLANS.home_game;
  const now = `$${FIRST_MONTH_CENTS / 100}`, later = `$${cents / 100}`;
  assert.deepEqual([now, introMonths, later], ['$1', 3, '$29']);
  for (const text of [HOME_GAME_OFFER, HOME_GAME_PRICE, read('src/lib/seo/guestOffers.mjs'), read('public/llms.txt'), read('public/llms-full.txt')]) {
    assert.ok(text.includes(now) && text.includes(`${introMonths} Months`) && text.includes(later), text.slice(0, 120));
  }
});

test('the create page asks for the plan, keeps the way back, and never turns away on a failed check', async () => {
  const page = read('pages/hub/commander/home-games/create.js');
  assert.match(page, /if \(!count\) \{[\s\S]{0,700}const allowed = token \? await checkCommanderAccess\(token\) : null;[\s\S]{0,60}allowed === false\)\s+window\.location\.replace\(resolveCommanderHref\(homeGameSignupPath\(window\.location\.pathname \+ window\.location\.search\)\)\)/);
  const back = new URLSearchParams(homeGameSignupPath('/hub/commander/home-games/create?from=my_games&stakes=1/2').split('?')[1]);
  assert.equal(back.get('tier'), 'home_game');
  assert.equal(back.get('return'), '/hub/commander/home-games/create?from=my_games&stakes=1/2');
  const answer = (body, ok = true) => async () => ({ ok, json: async () => body });
  assert.equal(await checkCommanderAccess('t', answer({ confirmed: true, hasAccess: false })), false);
  assert.equal(await checkCommanderAccess('t', answer({ confirmed: false, hasAccess: false })), null);
  assert.equal(await checkCommanderAccess('t', answer({}, false)), null);
});
