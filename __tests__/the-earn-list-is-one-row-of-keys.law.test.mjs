/**
 * LAW: THE EARN DIAMONDS LIST IS ONE ROW OF KEYS, AND A TASK OPENS ONLY ONCE ITS
 * START IS ON RECORD (Dan, 2026-12-25: "AS EASY AND SIMPLE TO USE AS POSSIBLE").
 *
 * What broke: the page marked a task as started, asked for the record without
 * waiting for it, and on any launch error opened the partner's page anyway. A
 * partner's payment is matched to that record. The page also asked the feed for
 * its "for you" order and sorted again in the browser, so the server's
 * easy-first order never reached a player who had picked any sort. A link that
 * named a task opened the Overview tab, where the list is not.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as feedClient from '../src/lib/offerwall/unifiedEarnFeed.mjs';
import * as art from '../src/lib/offerwall/microTaskArt.mjs';
import { mountEarnFeed } from './helpers/earn-feed-page.mjs';
import { EARN_WORDS } from '../e2e/fixtures/earnDiamondsWords.mjs';
import { NOT_HERE, NOT_OPENED, OPENS_IN_TAB, TASK_ENDED, openTask, sendTaskToPhone } from '../src/lib/offerwall/openTask.mjs';

const { becausePicks, isTaskListLink, listTasks, needsPhone, nextEasyTask, payLine, readFeedPayload, shownTaskKeys } = feedClient;
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const PAGE = read('src/components/diamond-store/UnifiedEarnFeed.jsx');
const LAUNCH = read('src/components/diamond-store/useTaskLaunch.js');
const SHEET = read('src/components/diamond-store/TaskSheet.jsx');

const row = (id, more = {}) => ({ id: `p:${id}`, provider: 'p', title: `Task ${id}`, category: 'signups', payoutDiamonds: 50, clickUrl: 'https://p.test/c', effort: 'easy', deviceMatch: true, ...more });
const FEED = readFeedPayload({
  offers: [
    row('a', { toDo: ['Open It'] }), row('b', { payoutDiamonds: 20, category: 'surveys' }),
    row('c', { payoutDiamonds: 900, category: 'games', effort: 'long' }), row('d', { payoutDiamonds: 30, category: 'games', deviceMatch: false }),
  ],
  starters: ['p:gone', 'p:b'],
});
const ids = (options) => listTasks(FEED, options).tasks.map((offer) => offer.id);

test('each key shows its own tasks, in the order the feed sent', () => {
  assert.deepEqual(ids({ key: 'easy' }), ['p:a', 'p:b']);
  assert.deepEqual(ids({ key: 'top' }), ['p:c', 'p:a', 'p:b']);
  assert.deepEqual(ids({ key: 'games' }), ['p:c']);
  assert.equal(listTasks(FEED, { key: 'games' }).elsewhere, 1, 'a task for another device is offered, not hidden');
  assert.deepEqual(ids({ key: 'games', allDevices: true }), ['p:c', 'p:d']);
  assert.deepEqual(ids({ key: 'saved', savedIds: ['p:b'] }), ['p:b']);
  assert.match(PAGE, /fetch\(FEED_PATH, \{/, 'the feed is asked for its own order');
});

test('Saved appears only once something listed is saved, and Easy only when the feed weighs effort', () => {
  const keys = (offers, saved) => shownTaskKeys(offers, saved).map((key) => key.id);
  assert.deepEqual(keys(FEED.offers), ['easy', 'top', 'games', 'surveys']);
  assert.deepEqual(keys(FEED.offers, ['p:not-listed']), ['easy', 'top', 'games', 'surveys']);
  assert.deepEqual(keys(FEED.offers, ['p:c']), ['easy', 'top', 'games', 'surveys', 'saved']);
  assert.deepEqual(keys([{ id: 'x' }]), ['top', 'games', 'surveys']);
  assert.match(PAGE, /const hasStarted = inProgressItems\.length \+ completedRows\.length \+ holdRows\.length > 0;/);
  assert.match(PAGE, /\{hasStarted \? \(\s*<div className=\{styles\.keys\} role="group" aria-label="Your Tasks">/);
});

/** Runs openTask against scripted answers and says which addresses were asked, in order. */
async function open(answers, offer = row('a')) {
  const asked = [];
  const answer = await openTask(offer, {
    token: 't',
    outboundPath: (url) => (String(url).startsWith('https://apps.apple.com/') ? `/out?u=${url}` : null),
    fetchImpl: async (path, init) => {
      const name = path.split('?')[0].split('/').pop();
      asked.push(name);
      const reply = answers[name];
      if (reply instanceof Error) throw reply;
      if (name === 'activity') assert.equal(JSON.parse(init.body).offerId, 'a');
      return { ok: (reply.status || 200) < 400, status: reply.status || 200, json: async () => reply.body };
    },
  });
  return { ...answer, asked: asked.join() };
}
const FRAME = { body: { ok: true, mode: 'frame' } };
const RECORDED = { body: { ok: true } };

test('a task opens only after its start is recorded', async () => {
  const good = await open({ launch: FRAME, activity: RECORDED });
  assert.deepEqual([good.mode, good.url, good.asked], ['frame', 'https://p.test/c', 'launch,activity']);
  const store = await open({ activity: RECORDED }, row('a', { clickUrl: 'https://apps.apple.com/x' }));
  assert.deepEqual([store.mode, store.path, store.asked], ['store', '/out?u=https://apps.apple.com/x', 'activity']);

  const wordless = { status: 500, body: { ok: false } };
  for (const answers of [
    { launch: FRAME, activity: wordless }, { launch: FRAME, activity: { body: { ok: false } } }, { launch: FRAME, activity: new Error('offline') },
    { launch: new Error('offline') }, { launch: { body: {} } }, { launch: { status: 500, body: null } },
    { launch: { body: { mode: 'store', storeUrl: 'https://elsewhere.test/' } } },
  ]) {
    const answer = await open(answers);
    assert.deepEqual([answer.mode, answer.error, answer.retry, answer.url, answer.path], ['refused', NOT_OPENED, true, undefined, undefined], JSON.stringify(answers));
  }
  const blocked = await open({ launch: { body: { mode: 'frame', frameBlocked: true } } });
  assert.deepEqual([blocked.error, blocked.retry, blocked.asked], [NOT_HERE, false, 'launch'], 'nothing is recorded for a page that cannot open');
  assert.equal((await openTask(row('a'), { token: null, outboundPath: () => null, fetchImpl: () => assert.fail('asked') })).mode, 'refused');
});

test('a task that needs its own tab is a link the player presses, and its start is recorded first', async () => {
  const tab = (tabUrl) => ({ body: { ok: true, mode: 'frame', openIn: 'tab', frameBlocked: true, tabUrl } });
  const answer = await open({ launch: tab('https://p.test/tab'), activity: RECORDED });
  assert.deepEqual([answer.mode, answer.url, answer.asked], ['tab', 'https://p.test/tab', 'launch,activity'], 'openIn is read before frameBlocked');
  for (const bad of ['http://p.test/tab', 'javascript:alert(1)', undefined]) {
    const refusal = await open({ launch: tab(bad), activity: RECORDED });
    assert.deepEqual([refusal.mode, refusal.asked], ['refused', 'launch'], String(bad));
  }
  assert.equal(OPENS_IN_TAB, 'This Task Opens In Its Own Tab. Your Diamonds Come Back Here.');
  assert.match(SHEET, /notice\?\.mode === 'tab' \? \(\s*<a className=\{primary\} href=\{notice\.url\} target="_blank" rel="noopener noreferrer">Open Task<\/a>/);
  for (const file of ['UnifiedEarnFeed.jsx', 'TaskSheet.jsx', 'useTaskLaunch.js']) assert.doesNotMatch(read(`src/components/diamond-store/${file}`), /window\.open/, file);
  assert.match(read('src/components/player-survey/NextEasyTask.jsx'), /<TaskSheet offer=\{task\} launch=\{launch\}/, 'the survey page opens it the same way');
});

test('a phone task on a computer goes to the phone, and there is always a code to scan', async () => {
  const game = { ...row('g'), deviceMatch: false, devices: ['ios'] };
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
  assert.equal(needsPhone(game, MAC), true);
  for (const [offer, agent] of [[game, 'iPhone'], [{ ...game, deviceMatch: true }, MAC], [{ ...game, devices: ['desktop'] }, MAC]]) assert.equal(needsPhone(offer, agent), false);
  const send = (status, body) => sendTaskToPhone(game, {
    token: 't', origin: 'https://smarter.poker',
    fetchImpl: async (path, init) => {
      assert.deepEqual([path, JSON.parse(init.body)], ['/api/offerwall/send-to-phone', { offerId: 'p:g' }]);
      if (!status) throw new Error('offline');
      return { status, json: async () => body };
    },
  });
  const link = '/hub/club-arena/promotions?view=micro&task=p%3Ag';
  assert.deepEqual(await send(200, { ok: true, sent: true, link }), { sent: true, words: 'Sent To Your Phone. Open The Notification There.', link: `https://smarter.poker${link}` });
  assert.deepEqual(await send(200, { ok: true, sent: false, link }), { sent: false, words: 'Scan This With Your Phone To Open The Task.', link: `https://smarter.poker${link}` });
  for (const failed of [await send(0), await send(429, null), await send(200, { ok: true, link: 'https://elsewhere.test/' })]) {
    assert.deepEqual([failed.sent, failed.link], [false, 'https://smarter.poker/hub/smarter-rewards?offer=p%3Ag']);
  }
});

test('tasks like the one that just paid lead the easy list, and slow surveys are read once more', () => {
  const feed = readFeedPayload({ offers: [row('a'), row('b', { deviceMatch: false }), row('c', { inProgress: true })], because: { title: 'Because You Finished Quiz', offerIds: ['p:gone', 'p:b', 'p:c', 'p:a'] }, surveysPending: true });
  assert.deepEqual(becausePicks(feed).map((offer) => offer.id), ['p:a']);
  assert.deepEqual([feed.because.title, feed.surveysPending], ['Because You Finished Quiz', true]);
  assert.deepEqual([readFeedPayload({}).because, readFeedPayload({}).surveysPending, becausePicks(readFeedPayload({}))], [null, false, []]);
  assert.match(PAGE, /\(lit\.id === 'easy' \|\| opening\) && !searching \? becausePicks\(feed\) : \[\]/);
  assert.match(PAGE, /if \(!surveysPending \|\| surveysReadAgainRef\.current\) return undefined;/);
});

test('an ended task says so and leaves the list, from the launch or from the start', async () => {
  const gone = { status: 410, body: { ok: false, code: 'task_ended', error: TASK_ENDED } };
  for (const answers of [{ launch: gone }, { launch: FRAME, activity: gone }, { launch: { status: 410, body: null } }]) {
    const answer = await open(answers);
    assert.deepEqual([answer.mode, answer.ended, answer.retry, answer.error], ['refused', true, false, TASK_ENDED]);
  }
  const abroad = await open({ launch: { status: 403, body: { code: 'not_in_your_country', error: 'This Task Is Not Open In Your Country.' } } });
  assert.deepEqual([abroad.ended, abroad.error], [true, 'This Task Is Not Open In Your Country.']);
  const quiet = await open({ launch: { status: 503, body: { code: 'partner_not_answering', error: 'This Partner Is Not Answering Right Now.' } } });
  assert.deepEqual([quiet.ended, quiet.retry, quiet.error], [false, true, 'This Partner Is Not Answering Right Now.'], 'the card stays');
  const barred = await open({ launch: { status: 403, body: { code: 'chargeback_restricted', error: 'Restricted.' } } });
  assert.deepEqual([barred.ended, barred.retry, barred.error], [false, false, 'Restricted.']);
  assert.match(LAUNCH, /answer\.mode === 'refused' && answer\.ended\) \{\s*setState\(IDLE\);\s*onEnded\(offer, answer\.error\);/);
  assert.match(PAGE, /onEnded\(offer, words\) \{\s*setEndedIds\([^;]*;\s*setSelected\(null\);\s*setEndedNotice\(words\);\s*setReloadKey\(/);
  assert.match(PAGE, /offers\.filter\(\(offer\) => !endedIds\.includes\(offer\.id\)\)/);
});

const require = createRequire(import.meta.url);
function renderCard(offer) {
  const { outputText } = ts.transpileModule(read('src/components/diamond-store/TournamentStyleOfferCard.jsx'), {
    fileName: 'card.jsx',
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = { exports: {} };
  const css = { __esModule: true, default: new Proxy({}, { get: (_t, name) => String(name) }) };
  const load = (id) => (id.endsWith('unifiedEarnFeed.mjs') ? feedClient : id.endsWith('microTaskArt.mjs') ? art : id.endsWith('.css') ? css : require(id));
  new Function('require', 'module', 'exports', outputText)(load, mod, mod.exports);
  return require('react-dom/server').renderToStaticMarkup(require('react').createElement(mod.exports.default, { offer }));
}

test('a card says the whole job: title, reward, effort, steps, when it pays, cautions, one Start', () => {
  const offer = (more) => readFeedPayload({ offers: [row('z', { title: 'A Long Name '.repeat(6).trim(), payoutDiamonds: 5200, ...more })] }).offers[0];
  const html = renderCard(offer({
    toDo: ['Install It', 'Play It'], effort: 'long', holdDays: 7, warnings: ['New Users Only'], paidBefore: true,
    firstPayout: { title: 'Reach Level 5', diamonds: 40 }, appImage: '/api/offerwall/art?id=p%3Az', buys: 'Enough For 2 Diamond Spins',
  }));
  for (const words of ['<h3', '>A Long Name A Long', '5,200 Diamonds', 'data-effort="long"', 'What You Do', '<li>Install It</li><li>Play It</li>',
    'First Payout: 40 Diamonds At Level 5', 'Large Reward: Arrives After A 7 Day Check', '<li>New Users Only</li>', 'Players Have Been Paid For This',
    '/api/offerwall/art?id=p%3Az', 'Enough For 2 Diamond Spins', '>Start</button>']) assert.ok(html.includes(words), words);
  assert.equal(html.match(/<button/g).length, 1, 'no save key was asked for, so Start is the only one');
  const bare = renderCard(offer({ appImage: 'https://partner.test/track.png' }));
  assert.doesNotMatch(bare, /partner\.test\/track|buys|warnings|null|undefined/, 'a partner picture host never sees a player');
  assert.equal(payLine(offer({ payoutDiamonds: 38 })), 'Get Paid: 38 Diamonds When The Partner Confirms');
});

test('after the survey one easy task is offered with a way out, and nothing when the feed names none', () => {
  assert.equal(nextEasyTask(FEED).id, 'p:b', 'the first starter still listed');
  for (const none of [null, readFeedPayload({}), readFeedPayload({ offers: [row('a')], starters: [] })]) assert.equal(nextEasyTask(none), null);
  const card = read('src/components/player-survey/NextEasyTask.jsx');
  assert.match(card, /if \(!task && !ended\) return null;/);
  assert.match(card, /href="\/hub">\{task \? 'No Thanks, Back To The Hub'/);
  assert.match(read('src/components/player-survey/PlayerSurveyApp.jsx'), /\{result\?\.rewardPending \? null : <NextEasyTask \/>\}/);
});

test('a link to a task opens the tab the list is in', () => {
  for (const query of [{ offer: 'p:1' }, { category: 'games' }, { sort: 'easy' }, { quick: 'saved' }]) assert.equal(isTaskListLink(query), true);
  for (const query of [undefined, {}, { tab: 'rewards' }]) assert.equal(isTaskListLink(query), false);
  assert.match(read('pages/hub/diamond-store.js'), /activeTab === 'rewards' && isTaskListLink\(router\.query\)\) setFilter\('rewardsSubTab', 'earn'\)/);
});

test('every size on the list follows the text size of the player, and nothing is cut', () => {
  for (const file of ['UnifiedEarnFeed', 'TournamentStyleOfferCard']) {
    const css = read(`src/components/diamond-store/${file}.module.css`);
    assert.doesNotMatch(css, /font(?:-size)?:[^;]*\b\d+px(?![^;]*rem)/, file);
    assert.doesNotMatch(css, /nowrap|ellipsis|line-clamp/, file);
  }
});

test('the live check looks for words this page still draws', () => {
  // The redesign (#4808) took the Resume banner away and moved Start behind Save.
  // The live check runs after a release, so it failed on production for a page
  // that was right, and a real fault would have looked the same.
  const spec = read('e2e/earn-diamonds-live.spec.ts');
  for (const [name, word] of Object.entries(EARN_WORDS)) {
    assert.ok(read(word.drawnBy).includes(word.as), `${word.drawnBy} no longer draws ${word.as}: change e2e/earn-diamonds-live.spec.ts and its words with it`);
    assert.ok(spec.includes(`WORDS.${name}.says`), `${name} is checked by the live check`);
  }
  assert.doesNotMatch(spec, /getBy(?:Text|Label|Placeholder)\(|name: ['"/]/, 'every word the live check looks for is in the shared list');
});

test('what a browser remembers belongs to one player', async () => {
  const offers = [row('a'), row('b')];
  const page = await mountEarnFeed({
    feed: { userId: 'second', offers, saved: [], savedKnown: true },
    storage: {
      'smarter-earn-feed-started': JSON.stringify(['p:a']),
      'smarter-earn-feed-started:first': JSON.stringify(['p:a']),
      'smarter-earn-feed-favorites:first': JSON.stringify(['p:b']),
    },
  });
  try {
    assert.doesNotMatch(page.text(), /In Progress \(/, "another player's started task is not this one's");
    assert.deepEqual(page.posts, [], "another player's saves are not sent to this account");
  } finally {
    page.close();
  }
  const mine = await mountEarnFeed({
    saved: ['p:b'],
    feed: { userId: 'first', offers, saved: [], savedKnown: true },
    storage: { 'smarter-earn-feed-started:first': JSON.stringify(['p:a']), 'smarter-earn-feed-favorites': JSON.stringify(['p:b']) },
  });
  try {
    await mine.press('In Progress (1)');
    assert.match(mine.text(), /Continue/);
    assert.doesNotMatch(mine.text(), /0h 0m|You Can Report It In/, 'no countdown for a start the server has not confirmed');
    // Saves from before they were kept per player go up once, then the old list is gone.
    assert.deepEqual(mine.posts.map((post) => [post.name, post.body]), [['saved', { offerId: 'p:b', saved: true }]]);
    assert.equal(mine.store.has('smarter-earn-feed-favorites'), false);
    assert.equal(mine.store.has('smarter-earn-feed-favorites-to-send:first'), false);
  } finally {
    mine.close();
  }
});

// 2026-12-27: no reviewed partner task was easy, so a phone opened on our own survey
// alone while seventeen other tasks stood under the next key.
test('the list never opens on Easy when it holds nothing but our own survey', async () => {
  const survey = row('player-survey', { id: 'smarterpoker:player-survey', provider: 'smarterpoker', category: 'surveys', payoutDiamonds: 1000, featured: true });
  const offers = [survey, row('m', { effort: 'medium' }), row('l', { effort: 'long', payoutDiamonds: 9000 }), row('away', { deviceMatch: false })];
  const feed = readFeedPayload({ offers });
  assert.equal(feedClient.openingTaskKey(feed), 'top');
  assert.equal(feedClient.openingTaskKey(readFeedPayload({ offers: [...offers, row('near')] })), 'easy');
  const top = (surveyFirst) => listTasks(feed, { key: 'top', surveyFirst }).tasks.map((offer) => offer.id);
  assert.deepEqual(top(true), ['smarterpoker:player-survey', 'p:l', 'p:m'], 'our survey leads the list that opens');
  assert.deepEqual(top(false), ['p:l', 'smarterpoker:player-survey', 'p:m'], 'a pressed key is by pay alone');
  const page = await mountEarnFeed({ feed: { userId: 'u', offers } });
  try {
    assert.match(page.text(), /Task l/, 'a partner task is on the page that opens');
    assert.match(page.text(), /Task m/);
  } finally {
    page.close();
  }
});

test('a history that could not be read keeps the one on screen, and says so when there is none', async () => {
  const done = { id: 'p:a', provider: 'p', title: 'Task a', status: 'credited', stage: 'paid', diamonds: 50, completedAt: '2026-12-25T00:00:00Z' };
  const unread = { userId: 'u', offers: [row('a'), row('b')], historyKnown: false };
  const page = await mountEarnFeed({ feed: unread });
  try {
    assert.match(page.text(), /Your Started And Finished Tasks Could Not Be Read/);
    page.feed({ userId: 'u', offers: [row('b')], completed: [done] });
    await page.press('Try Again');
    assert.doesNotMatch(page.text(), /Could Not Be Read/);
    assert.match(page.text(), /Completed \(1\)/);
  } finally {
    page.close();
  }
  const held = readFeedPayload({ userId: 'u', offers: [row('b')], completed: [done] });
  const next = feedClient.newerFeed(held, readFeedPayload(unread));
  assert.deepEqual([next.completed, next.offers.map((offer) => offer.id), next.historyUnread], [held.completed, ['p:b'], false]);
  assert.equal(feedClient.newerFeed(held, readFeedPayload({ ...unread, userId: 'other' })).completed.length, 0);
});

test('the Earn Diamonds list uses no green, as the Marketplace asks', () => {
  for (const name of ['TournamentStyleOfferCard', 'UnifiedEarnFeed']) {
    const css = read(`src/components/diamond-store/${name}.module.css`);
    const green = [...css.matchAll(/#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})\b/gi)]
      .filter(([, r, g, b]) => parseInt(g, 16) > 1.12 * Math.max(parseInt(r, 16), parseInt(b, 16)));
    assert.deepEqual(green.map(([hex]) => hex), [], name);
  }
});
