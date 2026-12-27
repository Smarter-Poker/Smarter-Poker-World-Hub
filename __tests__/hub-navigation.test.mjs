import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  HUB_DESTINATIONS, getHubDestination, matchHubDestination, searchHubDestinations,
} from '../src/lib/hub/navigation.mjs';

const file = path => new URL('../' + path, import.meta.url);
const read = path => readFileSync(file(path), 'utf8');

test('the directory covers every selectable Hub card and all ten player goals', () => {
  const registry = read('src/orbs/manifest/registry.ts');
  const ids = [...registry.matchAll(/\bid: '([^']+)'/g)].map(m => m[1]);
  // Work Schedule was merged into Toke Tracker and is no longer a separate card.
  assert.ok(ids.includes('club-arena') && ids.includes('club-commander'));
  for (const id of ids.filter(id => id !== 'employee-portal')) {
    assert.equal(getHubDestination(id)?.id, id, 'Missing destination for ' + id);
  }
  assert.equal(searchHubDestinations('work schedule')[0].id, 'toke-tracker');
  assert.deepEqual([...new Set(HUB_DESTINATIONS.map(d => d.category))], [
    'Play Poker', 'Learn Poker', 'Games & Challenges', 'Poker Tools', 'Find Live Poker',
    'Social & Friends', 'News & Videos', 'Rewards & Store', 'Manage A Club', 'My Account',
  ]);
});

test('unique destinations use a real page, an approved Arena entrance or a named Hub action', () => {
  const ids = new Set();
  const hrefs = new Set();
  const actions = {};
  const footer = JSON.parse(read('src/config/world-footer-navigation.json'));
  const footerLinks = new Set(footer.worlds.flatMap(world => world.items.map(item => item.href)));
  // Arena is a separate app. Pin its reviewed, public entry routes, never a club,
  // account, purchase, direct registration or API address.
  const arena = new Set([
    '', '/clubs-list?join=true', '/clubs-list', '/tournaments', '/tournament-results',
    '/hand-history', '/stats', '/wallet', '/cashier', '/transactions', '?create=club',
    '/players', '/data', '/agent-management', '/invite',
  ]);
  for (const entry of HUB_DESTINATIONS) {
    const { id, label, category, description, href, action, keywords } = entry;
    assert.ok(label && category && description && keywords.length && (href || action), id);
    assert.ok(!ids.has(id), id);
    ids.add(id);
    assert.equal(getHubDestination(id), entry);
    for (const name of [id, label, ...keywords]) {
      assert.equal(matchHubDestination(name), entry, 'Conflicting alias ' + name);
      assert.equal(searchHubDestinations(name, 1)[0], entry, 'Not first result for ' + name);
    }
    if (action) actions[id] = action;
    if (!href) continue;
    assert.ok(!hrefs.has(href), href);
    hrefs.add(href);
    const url = new URL(href, 'https://smarter.poker');
    assert.equal(url.origin, 'https://smarter.poker');
    assert.equal(url.pathname + url.search, href);
    if (href.startsWith('/hub/club-arena')) {
      assert.ok(arena.has(href.slice('/hub/club-arena'.length)), href);
    } else if (href.startsWith('/hub/poker-near-me/') && !href.endsWith('/lobby')) {
      assert.ok(footerLinks.has(href) && existsSync(file('pages/hub/poker-near-me/[pnmTab].js')), href);
    } else if (href.startsWith('/guides/')) {
      assert.ok(JSON.parse(read('src/content/field-guides/routes.json')).some(guide => guide.route === href), href);
    } else if (href === '/guides') {
      assert.ok(existsSync(file('pages/guides/[[...slug]].js')));
    } else {
      const route = 'pages' + url.pathname;
      assert.ok(existsSync(file(route + '.js')) || existsSync(file(route + '/index.js')), href);
      if (url.search) {
        if (url.pathname === '/hub/settings') {
          assert.deepEqual([...url.searchParams.keys()], ['section']);
          assert.match(read(route + '.js'), new RegExp("validSections = \\[.*'" + url.searchParams.get('section') + "'"));
        } else if (url.pathname === '/hub') {
          assert.match(read('src/world/WorldHub.tsx'), new RegExp("requestedPanel === '" + url.searchParams.get('panel') + "'"));
        } else {
          assert.ok(footerLinks.has(href), href);
        }
      }
    }
  }
  assert.deepEqual(actions, { wallet: 'wallet', 'club-commander': 'commander', notifications: 'notifications', customize: 'customize' });
});

test('common searches that failed in the Hub or menu lead to the intended screen', () => {
  for (const [query, target] of [
    ['trivia', '/hub/trivia'], ['bankroll', '/hub/bankroll-manager'], ['academy', '/hub/poker-academy'],
    ['home games', '/hub/home-games'], ['near me', '/hub/poker-near-me/lobby'], ['freeroll', '/freerolls'],
    ['cashier', '/hub/club-arena/cashier'], ['join a club', '/hub/club-arena/clubs-list?join=true'],
    ['marketplace', '/hub/merch-store'], ['create club', '/hub/club-arena?create=club'],
    ['messages', '/hub/messenger'], ['wallet', 'wallet'], ['my chips', '/hub/club-arena/wallet'],
    ['profile picture', '/hub/profile-edit'], ['settings', '/hub/settings?section=account'],
    ['Club Commander', 'commander'], ['alerts', 'notifications'], ['customize my hub', 'customize'],
  ]) {
    const [entry] = searchHubDestinations(query);
    assert.equal(entry.action || entry.href, target, query);
  }
});

test('questions, casual wording, punctuation and accents work in search and guided directions', () => {
  for (const [question, id] of [
    ['Where are my messages?', 'messenger'], ['How do I join a club?', 'join-club'],
    ['  Where can I find the CASHIER? ', 'cashier'], ['How do I get back to the Hub?', 'hub'],
    ['Take me to Poker Académy', 'poker-academy'], ['Where’s my wallet?', 'wallet'],
    ['Please show me home-games', 'home-games'], ['How do I change my picture?', 'profile-edit'],
    ['I want to play poker', 'club-arena'], ['Play With Friends', 'home-games'],
    ['How do I learn to play poker?', 'poker-academy'], ['How do I message someone?', 'messenger'],
    ['Show me where to play', 'club-arena'], ['Where can I find a poker room near me?', 'poker-near-me'],
    ['track my winnings', 'bankroll-manager'], ['where are my chips?', 'player-wallet'],
  ]) {
    assert.equal(matchHubDestination(question)?.id, id, question);
    assert.equal(searchHubDestinations(question)[0]?.id, id, question);
  }
});

test('suggestions tolerate a mistyped letter or a transposition without guessing Geeves actions', () => {
  for (const [query, id] of [['bankrol', 'bankroll-manager'], ['tournamnet', 'tournaments'],
    ['triva', 'trivia'], ['cashieer', 'cashier'], ['mesxages', 'messenger']]) {
    assert.equal(searchHubDestinations(query, 1)[0]?.id, id, query);
    assert.equal(matchHubDestination(query), undefined, query);
  }
  assert.deepEqual(searchHubDestinations('my chips').map(item => item.id), ['player-wallet', 'cashier']);
  assert.equal(searchHubDestinations('triv')[0]?.id, 'trivia');
  assert.equal(searchHubDestinations('poker', 3).length, 3);
  assert.equal(searchHubDestinations('poker').length, 12);
});

test('invalid or unknown input cannot turn into a destination or an unbounded lookup', () => {
  for (const query of [null, '', '    ', {}, 0, '???', 'https://example.com/', 'x'.repeat(10000), 'delete all wallets']) {
    assert.deepEqual(searchHubDestinations(query), []);
    assert.equal(matchHubDestination(query), undefined);
  }
  for (const limit of [0, -1, 1.5, Infinity, NaN]) assert.deepEqual(searchHubDestinations('poker', limit), []);
  assert.equal(getHubDestination('__proto__'), undefined);
});
