// LAW: A TASK CARD SAYS WHAT TO DO WITHOUT BEING OPENED (Dan, 2026-12-25).
//
// Why it broke: partners write for each other. 249 Offerwall.GG tasks said only
// "Complete all steps listed" with no steps, and AdMantum and OGAds tasks said
// "Install & follow instructions" or "to unlock this content". The feed passed
// those words on. Every example here is a real row of the live catalog.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanMicroTaskTitle } from '../src/lib/offerwall/ratings.mjs';
import { instructionOf, whatToDo } from '../src/lib/offerwall/whatToDo.mjs';
import { fillMissingSteps, resetMissingSteps, STEPS_PER_READ, tasksMissingSteps } from '../src/lib/offerwall/engine/missingSteps.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const ALONG = 'Complete all steps listed. Earn rewards along the way.';
const rows = [
  [{ provider: 'admantum', category: 'app-installs', devices: ['ios'], description: 'Download and install this app then run it for 30 seconds to unlock this content.', requirements: 'Install & follow instructions' },
    ['Install The App On Your iPhone Or iPad', 'Run It For 30 Seconds']],
  [{ provider: 'admantum', category: 'games', devices: [], description: 'Download and install this app, then play it and complete Level 11 to unlock this content.' },
    ['Install The Game', 'Complete Level 11']],
  [{ provider: 'offerwallgg', category: 'games', devices: ['ios'], description: `${ALONG} Embark on a thrilling ninja quest to rescue Hana from fearsome foes!`, requirements: 'Embark on a thrilling ninja quest to rescue Hana from fearsome foes!' },
    ['Install The Game On Your iPhone Or iPad', 'Play And Reach Its Goals: Each One Pays Diamonds']],
  [{ provider: 'offerwallgg', category: 'signups', devices: ['desktop'], description: 'Install Kitchen Table Solitaire Install Kitchen Table Solitaire and open once.', requirements: 'Install Kitchen Table Solitaire and open once.' },
    ['Install The App On Your Computer', 'Open It Once']],
  [{ provider: 'admantum', category: 'surveys', devices: ['android'], description: 'Open the app, complete the registration process and complete 2 surveys successfully.' },
    ['Open The App', 'Complete The Registration Process', 'Complete 2 Surveys']],
  [{ provider: 'offery', category: 'surveys', devices: [], description: '<p>Create a quick profile and complete 1&nbsp;short survey!&nbsp;</p>', requirements: 'Complete a survey' },
    ['Create A Quick Profile', 'Complete 1 Short Survey']],
  [{ provider: 'offery', category: 'other', devices: ['android', 'ios'], description: '<p>Create and validate your Current account.</p>' },
    ['Create And Validate Your Current Account']],
  [{ provider: 'offerwallgg', category: 'signups', devices: ['ios'], description: 'Redeem a reward (Min. $5)' },
    ['Sign Up With Your Real Details', 'Redeem A Reward (Min $5)']],
];

test('real partner words become one to three plain steps', () => {
  for (const [offer, steps] of rows) assert.deepEqual(whatToDo(offer), steps, offer.description);
});

test('no task is left without steps, and no partner jargon reaches a card', () => {
  for (const category of ['games', 'app-installs', 'signups', 'surveys', 'videos', 'quizzes', 'shopping', 'other', '']) {
    for (const description of ['', 'Install and Complete', 'Follow the EASY instructions on the next page to unlock this content', ALONG]) {
      const steps = whatToDo({ category, description });
      assert.ok(steps.length >= 1 && steps.length <= 3, `${category}: ${description}`);
      assert.doesNotMatch(steps.join(' '), /unlock this|next page|follow instructions|steps listed|[\u2013\u2014]/i);
    }
  }
});

test('the store advert is never an instruction', () => {
  const offer = rows[2][0];
  assert.equal(instructionOf(offer), ALONG);
  assert.doesNotMatch(whatToDo(offer).join(' '), /ninja|Hana/i);
});

test('known goals are named with what they pay', () => {
  // Word Tower and AppKarma, as the partner sent them on 2026-12-25.
  const goals = (...rows) => rows.map(([title, payoutDiamonds, paid]) => ({ title, payoutDiamonds, ...(paid ? { paid } : {}) }));
  const game = { category: 'games', devices: ['android'], milestones: goals(['Complete Level 500.', 198], ['Install and open.', 1], ['Complete Level 50.', 29], ['Complete Level 100.', 40]) };
  assert.deepEqual(whatToDo(game), ['Install The Game On Your Android Phone', 'Complete Level 50 For 29 Diamonds', '2 More Goals Pay Up To 198 Diamonds Each']);
  assert.deepEqual(whatToDo({ category: 'signups', milestones: goals(['Install and open.', 1], ['Register.', 11], ['Download 3 games (Play 10 minutes each).', 336]) }),
    ['Install The App', 'Register For 11 Diamonds', '1 More Goal Pays 336 Diamonds']);
  assert.deepEqual(whatToDo({ ...game, milestones: goals(['Install and open.', 1, true], ['Complete Level 50.', 29, true], ['Complete Level 100.', 40]) }),
    ['Install The Game On Your Android Phone', 'Complete Level 100 For 40 Diamonds'], 'a goal already paid is behind the player');
});

test('missing goals arrive while players read the list, a few at a time, and are kept', async () => {
  resetMissingSteps();
  const catalog = Array.from({ length: 30 }, (_, n) => ({ id: `offerwallgg:${n}`, provider: 'offerwallgg', offer_id: String(n), description: ALONG, milestones: [] }));
  catalog.push({ id: 'offery:1', provider: 'offery', offer_id: '1', description: ALONG, milestones: [] });
  assert.equal(tasksMissingSteps(catalog).length, 30);
  const saved = [];
  const supabase = { from: () => ({ update: (row) => ({ eq: async (_column, id) => { saved.push([id, row]); return { error: null }; } }) }) };
  let calls = 0;
  const fetchSteps = async (ids) => { calls += 1; return new Map(ids.map((id) => [id, [{ title: 'Reach Level 5', payoutDiamonds: 40 }]])); };
  assert.equal(await fillMissingSteps(supabase, catalog, { now: 1_000_000, fetchSteps }), STEPS_PER_READ);
  assert.equal(await fillMissingSteps(supabase, catalog, { now: 1_010_000, fetchSteps }), 0, 'one batch a minute');
  assert.equal(await fillMissingSteps(supabase, catalog, { now: 1_061_000, fetchSteps }), 10);
  assert.equal(calls, 2);
  assert.deepEqual(Object.keys(saved[0][1]), ['milestones'], 'nothing else on the task is touched');
  assert.equal(await fillMissingSteps(supabase, [{ ...catalog[0], id: 'offerwallgg:x', milestones: [] }], { now: 2_000_000, fetchSteps: async () => { throw new Error('down'); } }), 0);
  resetMissingSteps();
});

test('the feed sends the steps, fills missing goals after it answers, and both cards print them whole', () => {
  assert.match(read('src/lib/offerwall/feed/aggregate.mjs'), /toDo: whatToDo\(/);
  assert.match(read('pages/api/offerwall/feed.js'), /fillMissingStepsLater\(supabase, catalogRows\)/);
  assert.match(read('src/components/diamond-store/TournamentStyleOfferCard.jsx'), /offer\.toDo\.map/);
  const css = read('src/components/diamond-store/TournamentStyleOfferCard.module.css');
  assert.doesNotMatch(css.slice(css.indexOf('.toDo {'), css.indexOf('}', css.indexOf('.toDo {'))), /line-clamp|ellipsis|max-height/);
});

test('a title carries the name of the task and none of the partner codes', () => {
  for (const [raw, name] of [['Rextrix - iPhone/iPad - CPE - US,BR,MX', 'Rextrix'], ['DoxWave - Desktop/Windows/Mac OS - CPI - US', 'DoxWave'],
    ['Gravy Pass - SOI', 'Gravy Pass'], ['TikTok - Videos, Shop & LIVE', 'TikTok - Videos, Shop & LIVE'], ['Backgammon - Board Game', 'Backgammon - Board Game']]) {
    assert.equal(cleanMicroTaskTitle(raw), name);
  }
});
