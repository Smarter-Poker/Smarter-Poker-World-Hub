// PASTE AN AD, GET A LISTING (2026-12-31).
//
// A host pastes their own ad and the setup form is filled with what it says.
// Two ways this can hurt somebody, and both are pinned here: filling in
// something the ad did not say, and carrying an address, a phone number, an
// email, a link or payment wording into a public listing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adPrefill } from '../src/lib/home-games/adPrefill.mjs';
import { INVITE_LIMIT } from '../src/lib/home-games/hostAdImport.mjs';
import { listingFieldsProblem } from '../src/lib/home-games/listingText.mjs';
import { locationProblem } from '../src/lib/home-games/memberPrivacy.mjs';
import { paymentWordingWarning } from '../src/lib/home-games/paymentSafety.mjs';
import { setupScheduleProblem } from '../src/lib/home-games/hostSchedule.mjs';
import { sourceOf } from './helpers/home-game-screen.mjs';

const wizard = sourceOf('pages/hub/commander/home-games/create.js');
const STAKES = eval(wizard.match(/const STAKES_OPTIONS = (\[[^\]]+\])/)[1]);
const GAMES = [...wizard.match(/const GAME_TYPES = \[([\s\S]*?)\];/)[1].matchAll(/value: '(\w+)'/g)].map(([, value]) => value);
const read = ad => adPrefill(ad, STAKES);
const fields = ad => Object.assign({}, ...read(ad).choices.map(choice => choice.fields));
const only = (ad, ...keys) => { const all = fields(ad); return Object.fromEntries(keys.filter(key => key in all).map(key => [key, all[key]])); };

const AD = `Friday Night Poker Club
Weekly NLH cash game in Joliet, IL. $1/$2 blinds, $100-$300 buy-in, 9-max.
Every Friday at 7pm. Friendly group, beginners welcome.
123 Main St, Apt 4
Text Mike 708-555-1212 or mike@gmail.com
Venmo $20 to hold your seat`;

test('a whole ad fills the form, and what must not be public is left out and named', () => {
  const { left, problem } = read(AD);
  assert.equal(problem, null);
  assert.deepEqual(fields(AD), {
    game_type: 'nlhe', stakes: '$1/$2', custom_stakes: '', min_buyin: 100, max_buyin: 300, max_players: 9,
    recurring: true, schedule_days: ['friday'], start_time: '19:00',
    city: 'Joliet', state: 'IL', approximate_lat: null, approximate_lng: null, neighborhood: '', zip_code: '',
    name: 'Friday Night Poker Club',
    description: 'Weekly NLH cash game in Joliet, IL. $1/$2 blinds, $100-$300 buy-in, 9-max.\nEvery Friday at 7pm. Friendly group, beginners welcome.',
  });
  assert.deepEqual(left, ['Address Wording', 'Email Address', 'Phone Number', 'Payment Wording']);
});

test('the ways hosts really write it', () => {
  const cases = [
    ['Home game - 1/3 No Limit Holdem, 7-11pm, every Tues and Thurs. Max 9 players. Buy in 100-500', { stakes: '$1/$3', schedule_days: ['tuesday', 'thursday'], start_time: '19:00', max_players: 9, min_buyin: 100, max_buyin: 500 }],
    ['nlh .25/.50 mondays and wednesdays 7:30 p.m., $20 min $100 max', { stakes: '$0.25/$0.50', schedule_days: ['monday', 'wednesday'], start_time: '19:30', min_buyin: 20, max_buyin: 100 }],
    ['1-2 NL holdem every night, 6 PM To Midnight', { stakes: '$1/$2', game_type: 'nlhe', start_time: '18:00', recurring: true }],
    ['$2/$4 PLO5, Sundays @7pm', { game_type: 'plo5', stakes: 'Custom', custom_stakes: '$2/$4', schedule_days: ['sunday'], start_time: '19:00' }],
    ["Free Texas Hold'em tournaments", { game_type: 'tournament' }],
  ];
  for (const [ad, want] of cases) assert.deepEqual(only(ad, ...Object.keys(want)), want, ad);
});

test('a city needs its state, and names that hold a state are still cities', () => {
  const at = ad => { const { city, state } = fields('NLH $1/$2. ' + ad); return city ? city + ', ' + state : null; };
  for (const [ad, want] of [
    ['Kansas City, MO', 'Kansas City, MO'], ['We play in New York, NY', 'New York, NY'], ['cash game St. Louis, MO every Friday', 'St. Louis, MO'],
    ['Port Washington, NY', 'Port Washington, NY'], ['come play in austin, tx', 'Austin, TX'], ['JOLIET, IL', 'Joliet, IL'],
    ['Joliet Illinois', 'Joliet, IL'], ['Naperville IL 60540', 'Naperville, IL'], ['Washington, DC', 'Washington, DC'],
    ['123 Main St Joliet, IL', 'Joliet, IL'], ['1/2 at my place in Houston Texas', 'Houston, TX'],
    // The words after a bare house number may be its street, so there is no city to read.
    ['123 Martin Luther Joliet, IL', null],
    ['Chicago area', null], ['Dallas, TX or Fort Worth, TX', null], ['Friday Texas Holdem', null],
    ['Friday, or Saturday', null], ['Cash, ok?', null], ['PLO OR NLH', null], ['come on down joliet il', null], ['Illinois', null],
  ]) assert.equal(at(ad), want, ad);
});

test('nothing is guessed: unclear, one-off and two-way facts stay blank', () => {
  const says = (ad, ...keys) => assert.deepEqual(only(ad, ...keys), {}, ad);
  for (const ad of ['NLH this Friday 7pm', 'NLH every other Friday', 'NLH first Friday of the month', 'NLH 1st and 3rd Fridays', 'NLH monthly on Fridays',
    'NLH no game Fridays', 'NLH daily specials except Mondays', 'NLH biweekly Tuesdays', 'NLH fun in the sun']) says(ad, 'recurring', 'schedule_days');
  for (const ad of ['NLH 7pm or 9pm', 'NLH doors 6pm, cards 7pm', 'NLH 6 to midnight', 'NLH 11-2am', 'NLH $7-10']) says(ad, 'start_time');
  for (const ad of ['PLO and NLHE', 'poker']) says(ad, 'game_type');
  for (const ad of ['NLH $1/$2 or $2/$5', 'NLH on 1/3 we play', 'NLH $1/$2/$5', 'NLH 7-10 players']) says(ad, 'stakes');
  for (const ad of ['NLH $300-$100 buy-in', 'NLH $200 max', 'NLH $20 rebuys']) says(ad, 'min_buyin', 'max_buyin');
  for (const ad of ['NLH 2 seats left', 'NLH 9 players usually']) says(ad, 'max_players');
  for (const ad of ['Looking for players for a home poker game. NLH', 'NLH $1/$2 cash game Friday', 'Weekly game. NLH', 'Anyone want to play poker? NLH', 'NLH']) says(ad, 'name');
  assert.deepEqual(only('Name: The River Rats\nNLH', 'name'), { name: 'The River Rats' });
  for (const ad of ['', 'I sold my car to a man in town last week', null, 'x'.repeat(INVITE_LIMIT + 1)]) {
    assert.deepEqual(read(ad).choices, []);
    assert.ok(read(ad).problem);
  }
});

test('no private detail reaches any field, however it is written', () => {
  const secrets = {
    'Address Wording': ['123 Main St', '123 N. Main St.', '456 BROADWAY', '88 Oak Hill', 'Apt 4B', 'Unit 12', 'gate code 7788', '5th and Main', 'corner of Oak and Elm',
      'on Elm Street', '123\nMain Street', 'Address: the old firehouse', 'https://maps.app.goo.gl/abc', '41.52519, -88.08173'],
    'Phone Number': ['708-555-1212', '(708) 555-1212', '708.555.1212', '7085551212', '+1 708 555 1212', '555-1212', 'seven oh eight five five five one two one two', '7 0 8 5 5 5 1 2 1 2'],
    'Email Address': ['mike@gmail.com', 'mike [at] gmail.com', 'mike at gmail dot com'],
    'Link Or Account Name': ['https://facebook.com/groups/1', 'www.example.org/x', 'meetup.com/poker', 't.me/joliet', '@dealerdan'],
    'Payment Wording': ['Venmo $20', 'Zelle me first', 'Cash App works', '$dealerdan', 'deposit required', 'pay in advance', 'We never take Venmo'],
    'House Fee Wording': ['$5 rake', '10% of the pot', 'seat fee $10', 'time charge'],
  };
  for (const [label, samples] of Object.entries(secrets)) for (const secret of samples) {
    for (const ad of [`Friday Night Poker\nNLH $1/$2 in Joliet, IL every Friday at 7pm.\n${secret}\nSnacks and drinks for everyone.`,
      `Friday Night Poker. NLH $1/$2, Joliet, IL. ${secret}. Snacks and drinks for everyone.`,
      `${secret} is all you need. We play NLH every Friday, snacks and drinks for everyone.`]) {
      const { choices, left } = read(ad);
      const filled = Object.assign({}, ...choices.map(choice => choice.fields));
      assert.ok(left.includes(label), `${label}: ${secret} in ${ad}`);
      const words = JSON.stringify([filled.name, filled.description, filled.city, filled.custom_stakes]);
      for (const piece of secret.split(/\s+/).filter(word => /\d{2}|@|\.\w{2}|venmo|zelle|broadway|main|elm|oak|rake|deposit|firehouse/i.test(word))) {
        assert.ok(!words.toLowerCase().includes(piece.toLowerCase()), `${piece} reached ${words}`);
      }
      assert.equal(locationProblem(filled.name, filled.description), null);
      assert.equal(paymentWordingWarning(filled.name, filled.description), null);
      assert.equal(listingFieldsProblem(filled), null);
    }
  }
});

test('everything it fills in is something the form accepts', () => {
  for (const ad of [AD, 'PLO6 every day 8pm $0.25/$0.50 in Austin, TX 78701, 100-max', 'Mixed games, $5/$10, Reno NV, Every Sat & Sun 18:00']) {
    const filled = fields(ad);
    if (filled.game_type) assert.ok(GAMES.includes(filled.game_type));
    assert.ok(STAKES.includes(filled.stakes));
    assert.equal(filled.stakes === 'Custom', !!filled.custom_stakes);
    assert.ok(filled.description === undefined || filled.description.length <= 2000);
    assert.equal(setupScheduleProblem({ ...filled, timezone: '' }), null);
  }
  assert.equal(fields('$2/$4 PLO').custom_stakes, '$2/$4');
});

test('the ad is read in the browser: nothing here can send or store it', () => {
  for (const file of ['src/lib/home-games/adPrefill.mjs', 'src/components/home-games/HomeGameAdImport.jsx']) {
    assert.doesNotMatch(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), /fetch\(|supabase|localStorage|sessionStorage|sendBeacon|console\./, file);
  }
  assert.match(wizard, /<HomeGameAdImport /);
});

test('the host sees what was found and left out, and typed words are not replaced unasked', async () => {
  const { load, mount, world } = await import('./helpers/home-game-screen.mjs');
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  assert.ok(mount);
  const { default: HomeGameAdImport } = load('src/components/home-games/HomeGameAdImport.jsx', world());
  let applied;
  let tree;
  await act(async () => { tree = create(React.createElement(HomeGameAdImport, { stakesOptions: STAKES, values: { name: 'My Own Name', description: ' ' }, onApply: got => { applied = got; } }),
    { createNodeMock: () => ({ value: AD, focus() {} }) }); });
  const press = label => act(async () => { tree.root.findAll(node => node.type === 'button' && node.children.join('').includes(label))[0].props.onClick(); });
  await press('Paste Your Ad');
  await press('Review Details');
  assert.match(JSON.stringify(tree.toJSON()), /Address Wording, Email Address, Phone Number, Payment Wording/);
  await press('Use Selected Settings');
  assert.equal(applied.city, 'Joliet');
  assert.match(applied.description, /beginners welcome/);
  assert.equal('name' in applied, false, 'the name already typed stays');
  await act(async () => { tree.unmount(); });
});
