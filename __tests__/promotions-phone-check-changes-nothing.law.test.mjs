/**
 * LAW: THE DAILY PHONE CHECK OF PROMOTIONS RUNS ONLY AS ITS ISOLATED PLAYER,
 * NEVER STARTS A PARTNER TASK, AND NEVER CALLS "COULD NOT TELL" A PASS
 * ═══════════════════════════════════════════════════════════════════════════
 * 2026-12-25. Players met raw server codes, undecoded characters and counts
 * that never loaded on the Promotions page before anyone here did, because
 * nothing opened that page signed in on a phone. The promotions job of
 * vip-menu-nightly-live-check.yml now does, every day. A started task is a real
 * click at a partner and a real row for the player, so the check may look at
 * tasks and may never start one.
 *
 * IF THIS FILE GOES RED, YOUR CHANGE IS THE BUG.
 * ═══════════════════════════════════════════════════════════════════════════
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import yaml from 'js-yaml';
import {
  FEED_LIMIT_MS, PHONE_WIDTHS, PROMOTIONS_OUTCOMES, diamondsIn, isCount, isPageOwnError, launchProblem, launchVerdict, overallOutcome, publicText,
  requestVerdict, textProblems,
} from '../scripts/qualification/promotionsLiveExpectations.mjs';
import { checkAnonymousFeed, guardRequests } from '../scripts/qualification/promotionsLive.mjs';
import { launchAnswers } from '../scripts/qualification/promotionsLaunchLive.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const SITE = 'https://smarter.poker';
const DB = 'https://kuklfnapbkmacvwxktbh.supabase.co';
const verdict = (method, url) => requestVerdict({ method, url }).verdict;

test('every task address but the feed is aborted, whatever the method or spelling', () => {
  for (const door of ['launch', 'start', 'activity', 'rate', 'missing-claim', 'help', 'saved', 'out', 'mylead', 'a-door-added-later']) {
    for (const method of ['GET', 'POST', 'DELETE']) {
      for (const url of [`${SITE}/api/offerwall/${door}`, `${SITE}/api/offerwall/${door}?u=x&mode=json`, `https://www.smarter.poker/api/offerwall/${door}/`,
        `${SITE}/API/Offerwall/${door}`, `${SITE}/api//offerwall/${door}`, `${SITE}/api/%6Ffferwall/${door}`]) {
        assert.equal(verdict(method, url), 'abort', `${method} ${url}`);
      }
    }
  }
  assert.equal(verdict('GET', `${SITE}/api/offerwall/feed?sort=for_you`), 'allow');
  assert.equal(verdict('POST', `${SITE}/api/offerwall/feed`), 'abort');
  assert.equal(verdict('GET', `${SITE}/api/offerwall/feed/launch`), 'abort');
});

test('every host that is not ours is aborted, so a new partner is refused the day it is added', () => {
  for (const url of ['https://wall.offerwall.gg/x', 'https://admantum.com/click', 'https://offers.cpx-research.com/', 'https://play.google.com/store/apps/details?id=x',
    'https://apps.apple.com/app/id1', 'https://smarter.poker.partner.example/', 'https://partner.example/?u=smarter.poker', 'http://smarter.poker/', 'market://details?id=x', 'not a url']) {
    assert.equal(verdict('GET', url), 'abort', url);
  }
  assert.equal(verdict('GET', `${SITE}/hub/club-arena/clubs/x/promotions`), 'allow');
  assert.equal(verdict('GET', 'https://ca-static.smarter.poker/assets/a.js'), 'allow');
});

test('nothing the visit does is counted, remembered, claimed or paid', () => {
  for (const rpc of ['fn_club_promo_offer_tap', 'fn_club_promo_opened', 'fn_club_promo_claim', 'fn_club_promo_deposit_request', 'fn_ca_promo_referral',
    'fn_club_referral_check_unverified', 'fn_save_page_preferences', 'fn_club_invite_link', 'fn_report_client_errors']) {
    assert.equal(verdict('POST', `${DB}/rest/v1/rpc/${rpc}`), 'quiet', rpc);
  }
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) assert.equal(verdict(method, `${DB}/rest/v1/profiles?id=eq.1`), 'quiet');
  assert.equal(verdict('POST', `${DB}/functions/v1/anything`), 'abort');
  assert.equal(verdict('POST', `${SITE}/api/store/create-checkout-session`), 'abort');
  // What the page reads still arrives, or the check would judge an empty page.
  assert.equal(verdict('POST', `${DB}/rest/v1/rpc/fn_club_promo_ready`), 'allow');
  assert.equal(verdict('GET', `${DB}/rest/v1/promotions?select=id`), 'allow');
  assert.equal(verdict('POST', `${DB}/auth/v1/token?grant_type=refresh_token`), 'allow');
});

test('the guard that is installed carries out those decisions', async () => {
  let handler;
  const blocked = [];
  await guardRequests({ route: async (pattern, fn) => { assert.equal(pattern, '**/*'); handler = fn; } }, blocked);
  const send = async (method, url) => {
    const done = [];
    await handler({
      request: () => ({ method: () => method, url: () => url }),
      continue: () => done.push('continue'), abort: (why) => done.push(`abort ${why}`), fulfill: (answer) => done.push(`answered ${answer.body}`),
    });
    return done;
  };
  assert.deepEqual(await send('GET', `${SITE}/api/offerwall/launch?u=secret`), ['abort blockedbyclient']);
  assert.deepEqual(await send('POST', `${DB}/rest/v1/rpc/fn_club_promo_offer_tap`), ['answered null']);
  assert.deepEqual(await send('GET', `${SITE}/api/offerwall/feed`), ['continue']);
  assert.deepEqual(blocked.map((b) => b.verdict), ['abort', 'quiet']);
  assert.ok(!JSON.stringify(blocked).includes('secret'), 'the evidence keeps no address query');
});

test('the browser step holds no password or service credential, guards before it opens, and never presses Launch', () => {
  const proof = read('scripts/qualification/promotionsLive.mjs');
  for (const token of ['signInWithPassword', 'TEST_USER_EMAIL', 'TEST_USER_PASSWORD', 'SUPABASE_SERVICE_ROLE_KEY', 'daniel@smarter.poker']) {
    assert.ok(!proof.includes(token), `promotionsLive.mjs must not reference ${token}`);
  }
  const main = proof.slice(proof.indexOf('async function main()'));
  const order = ['assertVipMenuQaUser(who.data.user)', 'chromium.launch()', 'await guardRequests(context, blocked)', 'await checkPromotionsPage(context'];
  const at = order.map((step) => main.indexOf(step));
  assert.ok(at.every((n) => n > 0) && at.every((n, i) => i === 0 || n > at[i - 1]), 'identity, then guard, then page');
  assert.equal(proof.match(/Launch Task' \}/g).length, 1, 'Launch Task is only ever looked for');
  assert.match(proof, /const sheet = page\.getByRole\('dialog'\)\.filter\(\{ has: page\.getByRole\('button', \{ name: 'Launch Task' \}\) \}\)/);
  assert.match(main, /signOut\(\{ scope: 'local' \}\)/);
  assert.match(proof, /location\.origin !== origin \|\| window\.top !== window/, 'no other site is handed the session');
  assert.match(main, /games\?\.club\?\.id/, 'the club is the server\'s answer');
  assert.match(main, /\/hub\/club-arena\/promotions`/, 'a player with no club still gets Micro Tasks');
  assert.deepEqual([...PHONE_WIDTHS], [393, 375]);
  assert.equal(FEED_LIMIT_MS, 10_000);
});

test('it names what a player should never read, and leaves ordinary words alone', () => {
  for (const bad of ['Error SESSION_CHECK_UNAVAILABLE', 'Salt &amp; Sand', 'It&#39;s Here', 'undefined Diamonds', 'NaN Diamonds', '[object Object]']) {
    assert.equal(textProblems(`Promotions ${bad} Today`).length, 1, bad);
  }
  assert.deepEqual(textProblems('MICRO TASKS & Surveys: 1,000 Diamonds. VIP. Nan\'s Kitchen. IOS AND ANDROID'), []);
  for (const good of ['0', '12', '1,204']) assert.ok(isCount(good));
  for (const loading of ['-', '', null, 'NaN']) assert.ok(!isCount(loading));
  assert.equal(diamondsIn('1,250 Diamonds · Games'), 1250);
  assert.equal(diamondsIn('0 Diamonds'), 0);
  assert.equal(diamondsIn('Games'), null);
});

test('a page error counts; a line caused by the check, or by another host, does not', () => {
  const own = `${SITE}/hub/club-arena/assets/app.js`;
  assert.ok(isPageOwnError({ text: 'uncaught: boom', location: '' }));
  assert.ok(isPageOwnError({ text: '[Promotions] broke', location: own }, ['x']));
  assert.ok(isPageOwnError({ text: 'Failed to fetch', location: own }, []), 'with nothing stopped it is the page\'s');
  assert.ok(isPageOwnError({ text: 'Failed to load resource: 500', location: `${SITE}/api/hub/x` }));
  assert.ok(!isPageOwnError({ text: 'Failed to load resource: net::ERR_BLOCKED_BY_CLIENT', location: own }));
  assert.ok(!isPageOwnError({ text: 'TypeError: Failed to fetch', location: own }, ['x']));
  assert.ok(!isPageOwnError({ text: 'Failed to load resource: 404', location: 'https://partner.example/a.png' }));
});

test('the issue is public: no token, no address query, nobody is notified', () => {
  const out = publicText('hi @someone eyJabc.def.ghi https://smarter.poker/x?token=1 wss://a.co/r?apikey=2');
  assert.equal(out, 'hi (at)someone [token] https://smarter.poker/x wss://a.co/r');
});

test('the feed must refuse a signed-out caller with a JSON 401', async () => {
  const reply = (status, body, type = 'application/json') => async (url, options) => {
    assert.equal(url, `${SITE}/api/offerwall/feed`);
    assert.equal(options.headers, undefined, 'no credential of any kind');
    return new Response(body, { status, headers: { 'content-type': type } });
  };
  assert.equal((await checkAnonymousFeed(reply(401, '{"error":"Invalid token"}'))).outcome, 'pass');
  assert.equal((await checkAnonymousFeed(reply(401, '<html>', 'text/html'))).outcome, 'feed-failed');
  assert.equal((await checkAnonymousFeed(reply(200, '{"offers":[]}'))).outcome, 'feed-failed');
  assert.equal((await checkAnonymousFeed(reply(429, '{}'))).outcome, 'could-not-tell');
  assert.equal((await checkAnonymousFeed(async () => { throw new Error('down'); })).outcome, 'site-down');
});

test('one named outcome per run, and "could not tell" is never a pass', () => {
  assert.equal(overallOutcome([]), 'could-not-tell');
  assert.equal(overallOutcome(null), 'could-not-tell');
  assert.equal(overallOutcome([{ outcome: 'pass' }, { outcome: 'pass' }]), 'pass');
  assert.equal(overallOutcome([{ outcome: 'pass' }, { outcome: 'bad-text' }]), 'bad-text');
  assert.equal(overallOutcome([{ outcome: 'pass' }, { outcome: 'maybe' }]), 'could-not-tell');
  assert.equal(overallOutcome([{ outcome: 'pass' }, null]), 'could-not-tell');
  // Every name the mint step can write is one of ours.
  for (const name of ['secret-missing', 'sign-in-refused', 'could-not-tell']) assert.ok(PROMOTIONS_OUTCOMES.includes(name));
  const proof = read('scripts/qualification/promotionsLive.mjs');
  assert.match(proof, /outcome: 'could-not-tell', surfaces: \[\]/, 'the report starts as could-not-tell');
  assert.match(proof, /if \(report\.outcome !== 'pass'\) process\.exitCode = 1;/);
});

test('it is a second job of the menu check: no new schedule, one credential step, one issue that closes itself', () => {
  const text = read('.github/workflows/vip-menu-nightly-live-check.yml');
  const flow = yaml.load(text);
  assert.deepEqual((flow.on ?? flow[true]).schedule, [{ cron: '23 14 * * *' }], 'the one daily time');
  const job = flow.jobs.promotions;
  assert.equal(job.needs, 'live', 'never beside the menu job: a second sign-in link cancels the first');
  assert.match(String(job.if), /!cancelled\(\)/, 'a red menu job never hides this page');
  assert.equal(job.steps[0].run, 'test "$GITHUB_REF" = refs/heads/main');
  assert.deepEqual(flow.permissions, { contents: 'read', issues: 'write' });
  const holders = job.steps.filter((step) => JSON.stringify(step).includes('SERVICE_ROLE'));
  assert.deepEqual(holders.map((step) => step.name), ['Mint a session for the isolated fixture']);
  assert.match(holders[0].run, /^node scripts\/ci\/vip-menu-qa-identity\.mjs mint-session "\$RUNNER_TEMP\//);
  assert.ok(!JSON.stringify(job.env).includes('secrets.'), 'no credential for the whole job');
  const step = (name) => job.steps.find((s) => s.name?.startsWith(name));
  assert.equal(step('Check Promotions').run, 'node scripts/qualification/promotionsLive.mjs');
  assert.equal(step('Raise or update').if, 'failure()');
  assert.match(step('Raise or update').run, /--label promotions-phone-check/);
  assert.equal(step('Close the Promotions').if, 'success()');
  assert.match(step('Close the Promotions').run, /gh issue close/);
  assert.equal(step('Keep the evidence').with.path, 'promotions-phone-check', 'the session is never in the evidence folder');
  assert.doesNotMatch(JSON.stringify(job), /identity_setup|hub-vanguard|deploy|gh workflow|gh run rerun/i, 'it never sets up, releases or repairs');
  const claude = read('CLAUDE.md');
  const entry = claude.slice(claude.indexOf('- `vip-menu-nightly-live-check.yml`'), claude.indexOf('These are the ONLY permitted GitHub Actions'));
  assert.match(entry, /second job,\s+`promotions`/, 'recorded in CLAUDE.md 11.4 with the schedule it shares');
  assert.match(entry, /promotions-phone-check/);
});

test('a list with only our survey always fails, and the words say whether the feed or the page hid the rest', async () => {
  const { onlyTheSurvey, partnerTasksIn } = await import('../scripts/qualification/promotionsLiveExpectations.mjs');
  const survey = { id: 'smarterpoker:player-survey', provider: 'smarterpoker' };
  assert.equal(partnerTasksIn([survey, { provider: 'torox' }, null]), 1);
  for (const none of [[survey], [], undefined]) assert.equal(partnerTasksIn(none), 0);
  assert.match(onlyTheSurvey({ partnerTasks: 28, key: 'Easy' }), /holds 28 partner tasks .* opened on "Easy" lists only the player survey/);
  assert.match(onlyTheSurvey({ partnerTasks: 0, key: 'Highest Pay' }), /no partner task for this phone/);
  const script = read('scripts/qualification/promotionsLive.mjs');
  assert.match(script, /if \(!\(await task\.count\(\)\)\) \{[\s\S]{0,300}throw new Named\('tasks-missing', onlyTheSurvey\(/, 'no partner card on the page is never a pass');
});

test('the check never agrees to the terms, and new terms never hide the page from it', async () => {
  const { pastTheTerms, readsTheTerms } = await import('../scripts/qualification/promotionsLiveExpectations.mjs');
  const db = 'https://kuklfnapbkmacvwxktbh.supabase.co/rest/v1/';
  assert.ok(readsTheTerms(`${db}rpc/get_my_full_profile?id=eq.1`) && readsTheTerms(`${db}profiles?select=id`));
  assert.ok(!readsTheTerms(`${db}notifications`) && !readsTheTerms('https://example.com/rest/v1/profiles'));
  const row = { id: 'a', club_arena_tos_accepted_at: null, club_arena_tos_revision: '2026-12-01-0000000000000000' };
  assert.equal(pastTheTerms([row])[0].id, 'a');
  assert.match(pastTheTerms(row).club_arena_tos_revision, /^9999-12-31-[0-9a-f]{16}$/);
  assert.equal(row.club_arena_tos_accepted_at, null);
  assert.deepEqual(pastTheTerms({ id: 'b' }), { id: 'b' }, 'a read without the terms is left as it is');
  const script = readFileSync(new URL('../scripts/qualification/promotionsLive.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(script, /accept-tos|accept_terms/);
});

// Why: Club Arena refused the "own tab" answer for five days while both repositories'
// tests passed. This check presses Launch Task on the published page for each answer.
test('the launch check presses Launch Task for every way a task opens, and no launch, start or partner request leaves', () => {
  const { contract, answers } = launchAnswers();
  assert.deepEqual(answers.map((a) => a.way).sort(), [...new Set(contract.answers.map((a) => a.way))].sort());
  assert.deepEqual(answers.map((a) => a.way).sort(), ['frame', 'store', 'tab']);
  const listed = 'https://offerwall.gg/wall/p/click/605?userId=u';
  for (const answer of answers) {
    const heard = [];
    const decide = launchVerdict({ contract, answer, heard });
    const launch = decide({ method: 'GET', url: `${SITE}/api/offerwall/launch?provider=offerwallgg&offerId=605&u=${encodeURIComponent(listed)}&mode=json` });
    assert.equal(launch.verdict, 'quiet');
    assert.ok(!JSON.stringify(launch.answer).includes(contract.clickUrl), 'the answer names the task that was launched');
    for (const event of ['view', 'start']) assert.equal(decide({ method: 'POST', url: `${SITE}/api/offerwall/activity`, sent: JSON.stringify({ event }) }).verdict, 'quiet');
    assert.equal(decide({ method: 'GET', url: `${SITE}/api/offerwall/earn-consent` }).verdict, 'quiet');
    // Everything else is judged exactly as on the other visit.
    for (const [method, url] of [['POST', `${SITE}/api/offerwall/launch`], ['GET', `${SITE}/api/offerwall/out`], ['POST', `${SITE}/api/offerwall/earn-consent`],
      ['POST', `${SITE}/api/offerwall/missing-claim`], ['GET', listed], ['GET', 'https://play.google.com/store/apps/details?id=x'], ['POST', `${DB}/rest/v1/profiles`]]) {
      assert.deepEqual(decide({ method, url }), requestVerdict({ method, url }), `${method} ${url}`);
      assert.notEqual(decide({ method, url }).verdict, 'allow', `${method} ${url}`);
    }
    const good = { link: answer.way === 'store' ? answer.body.storeUrl : listed, ownTab: true, frame: answer.way === 'frame' ? listed : '', refusal: '' };
    assert.equal(launchProblem({ answer, heard, seen: good }), '');
    for (const seen of [{ ...good, refusal: 'This Task Cannot Open Inside Smarter.Poker.' }, { link: '', frame: '', refusal: '' }, { ...good, link: 'https://else.example/', frame: 'https://else.example/' }]) {
      assert.notEqual(launchProblem({ answer, heard, seen }), '', JSON.stringify(seen));
    }
    assert.match(launchProblem({ answer, heard: heard.filter((h) => h.what === 'launch'), seen: good }), /start was recorded 0 times/);
  }
  assert.ok(PROMOTIONS_OUTCOMES.includes('launch-broken'));
  const script = read('scripts/qualification/promotionsLaunchLive.mjs');
  assert.match(script, /guardRequests\(context, \[\], launchVerdict\([\s\S]+context\.newPage\(\)/, 'guarded before a page opens');
  assert.match(read('scripts/qualification/promotionsLive.mjs'), /report\.surfaces\.push\(\.\.\.await checkLaunches\(browser,/, 'the daily run includes it');
});
