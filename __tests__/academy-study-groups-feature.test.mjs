/**
 * POKER ACADEMY: STUDY GROUPS (API, PAGE AND HOME CARD)
 * ═══════════════════════════════════════════════════════════════════════════
 * A learner starts a private study group, shares its code, joins a friend's
 * group and sees each member's lessons toward the goal.
 *   - who is asking comes from the verified session token, never from the
 *     request body or the query string;
 *   - every read and write goes through the installed service-role functions
 *     (no table is touched from the route), and bad input never reaches them;
 *   - the browser receives a display name and lesson counts for a member and
 *     nothing else, whatever the database function returns;
 *   - every answer the database can give has plain words and a status.
 * Nothing here talks to a database: a small in-memory stand-in plays the
 * five functions' answers.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { ROOT, loadApi, makeRes } from './helpers/academy-api-harness.mjs';
import {
  STUDY_GROUP_ENDPOINT, STUDY_GROUP_GOALS, STUDY_GROUP_LIMITS, STUDY_GROUP_MESSAGES, STUDY_GROUP_PAGE, STUDY_GROUP_STATUS,
  cleanGoal, cleanGroupName, goalProgress, groupSummary, inviteHref, isStudyGroupId, isValidGroupName, normalizeInviteCode,
  publicStudyGroups, studyGroupMessage,
} from '../src/lib/academy/studyGroups.mjs';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const ROUTE = 'pages/api/training/academy/study-groups.js';
const { createAcademyStudyGroupsHandler } = loadApi(ROUTE);

const ME = '00000000-0000-4000-8000-0000000000a1';
const FRIEND = '00000000-0000-4000-8000-0000000000b2';
const GROUP = '11111111-1111-4111-8111-111111111111';
const CODE = 'HKZENZ9U';

/** The five functions' answers, enough to drive the route. */
function createFunctions({ joinAnswer = null, fail = null } = {}) {
  const calls = [];
  const groups = [];
  const board = (user) => groups.filter((g) => g.members.includes(user)).map((g) => ({
    id: g.id, name: g.name, goal_lessons: g.goal, invite_code: g.code, is_owner: g.owner === user, created_at: '2026-12-11T18:00:00Z',
    // Columns a later function version might add must never reach a browser.
    owner_id: g.owner, email: 'leak@example.com',
    members: g.members.map((m) => ({ is_you: m === user, is_owner: m === g.owner, name: m === ME ? 'Ace' : 'Player #42',
      lessons_done: m === ME ? 7 : 25, course1_done: m === ME ? 7 : 20, user_id: m, avatar_url: 'https://example.com/a.png', full_name: 'Real Name' })),
  }));
  return {
    calls,
    groups,
    async rpc(name, args) {
      calls.push({ name, args });
      if (fail === name) return { data: null, error: { code: 'XX000', message: 'relation secret_table does not exist' } };
      if (name === 'fn_academy_study_group_board') return { data: board(args.p_user), error: null };
      if (name === 'fn_academy_study_group_create') {
        groups.push({ id: GROUP, name: args.p_name, goal: args.p_goal_lessons, code: CODE, owner: args.p_user, members: [args.p_user] });
        return { data: { ok: true, group_id: GROUP, invite_code: CODE }, error: null };
      }
      if (name === 'fn_academy_study_group_join') {
        if (joinAnswer) return { data: joinAnswer, error: null };
        const g = groups.find((x) => x.code === args.p_code);
        if (!g) return { data: { ok: false, error: 'not_found' }, error: null };
        const already = g.members.includes(args.p_user);
        if (!already) g.members.push(args.p_user);
        return { data: { ok: true, group_id: g.id, already_member: already }, error: null };
      }
      if (name === 'fn_academy_study_group_leave') {
        const g = groups.find((x) => x.id === args.p_group);
        if (!g || !g.members.includes(args.p_user)) return { data: { ok: false, error: 'not_member' }, error: null };
        g.members = g.members.filter((m) => m !== args.p_user);
        const removed = g.members.length === 0;
        if (removed) groups.splice(groups.indexOf(g), 1);
        return { data: { ok: true, group_removed: removed }, error: null };
      }
      return { data: null, error: { code: '42883', message: `function ${name} does not exist` } };
    },
    from() { throw new Error('the study group route must not read a table directly'); },
  };
}

function client(db, userId = ME) {
  const handler = createAcademyStudyGroupsHandler({ supabase: db, rateLimitFn: () => true, getUser: async () => ({ user: { id: userId }, error: null }) });
  return async (method, body, extra = {}) => {
    const res = makeRes();
    await handler({ method, headers: { authorization: 'Bearer t' }, body, query: {}, ...extra }, res);
    return res;
  };
}

test('a request without a valid session is refused before anything is read', async () => {
  const db = createFunctions();
  const noToken = makeRes();
  await createAcademyStudyGroupsHandler({ supabase: db, rateLimitFn: () => true })({ method: 'GET', headers: {} }, noToken);
  assert.equal(noToken.statusCode, 401);
  const badToken = makeRes();
  await createAcademyStudyGroupsHandler({ supabase: db, rateLimitFn: () => true, getUser: async () => ({ user: null, error: new Error('bad') }) })(
    { method: 'POST', headers: { authorization: 'Bearer nope' }, body: { action: 'create', name: 'Friday Crew' } }, badToken);
  assert.equal(badToken.statusCode, 401);
  const wrongMethod = await client(db)('DELETE');
  assert.equal(wrongMethod.statusCode, 405);
  assert.equal(wrongMethod.headers.Allow, 'GET, POST');
  assert.equal(db.calls.length, 0);
  assert.equal(noToken.headers['Cache-Control'], 'private, no-store');
});

test('the learner is always the one in the token, never one named in the body or the query', async () => {
  const db = createFunctions();
  const call = client(db);
  const made = await call('POST', { action: 'create', name: '  Friday   Crew ', goalLessons: 10, userId: FRIEND, p_user: FRIEND, user_id: FRIEND },
    { query: { userId: FRIEND } });
  assert.equal(made.statusCode, 200);
  assert.deepEqual(db.calls[0], { name: 'fn_academy_study_group_create', args: { p_user: ME, p_name: 'Friday Crew', p_goal_lessons: 10 } });
  assert.ok(db.calls.every((c) => c.args.p_user === ME));
  assert.equal(made.body.userId, ME);
  const src = read(ROUTE);
  assert.doesNotMatch(src, /req\.query/);
  assert.doesNotMatch(src, /body\.(userId|user_id|p_user)\b/);
  const mismatch = await call('POST', { action: 'leave', groupId: GROUP, expectedUserId: FRIEND });
  assert.equal(mismatch.statusCode, 409);
  assert.equal(mismatch.body.code, 'ACADEMY_READER_ACCOUNT_CHANGED');
});

test('create, read, join and leave go through the installed functions and answer with the fresh board', async () => {
  const db = createFunctions();
  const mine = client(db, ME);
  const friend = client(db, FRIEND);
  const made = await mine('POST', { action: 'create', name: 'Friday Crew' });
  assert.equal(made.body.success, true);
  assert.equal(db.calls[0].args.p_goal_lessons, STUDY_GROUP_LIMITS.goalDefault, 'no goal chosen means the default');
  assert.equal(made.body.groups.length, 1);
  assert.equal(made.body.groups[0].inviteCode, CODE);

  const joined = await friend('POST', { action: 'join', code: ' hkze-nz9u ' });
  assert.equal(joined.statusCode, 200);
  assert.equal(db.calls.at(-2).args.p_code, CODE, 'a typed code is tidied before the lookup');
  assert.equal(joined.body.alreadyMember, false);
  assert.equal((await friend('POST', { action: 'join', code: CODE })).body.alreadyMember, true);

  const board = await mine('GET');
  assert.equal(board.statusCode, 200);
  assert.deepEqual(board.body.groups, [{
    id: GROUP, name: 'Friday Crew', goalLessons: 20, inviteCode: CODE, isOwner: true,
    members: [
      { name: 'Ace', isYou: true, isOwner: true, lessonsDone: 7, course1Done: 7 },
      { name: 'Player #42', isYou: false, isOwner: false, lessonsDone: 25, course1Done: 20 },
    ],
  }]);
  assert.doesNotMatch(JSON.stringify(board.body), /email|avatar|full_name|Real Name|user_id|owner_id|0000000000b2/,
    'a member is a display name and lesson counts, nothing else');

  const left = await friend('POST', { action: 'leave', groupId: GROUP });
  assert.equal(left.body.groupRemoved, false);
  assert.deepEqual(left.body.groups, []);
  const closed = await mine('POST', { action: 'leave', groupId: GROUP });
  assert.equal(closed.body.groupRemoved, true);
  assert.deepEqual([...new Set(db.calls.map((c) => c.name))].sort(), [
    'fn_academy_study_group_board', 'fn_academy_study_group_create', 'fn_academy_study_group_join', 'fn_academy_study_group_leave',
  ]);
});

test('bad input is refused in plain words and never reaches the database', async () => {
  const db = createFunctions();
  const call = client(db);
  const cases = [
    [{ action: 'create', name: 'ab' }, 400, 'bad_name'],
    [{ action: 'create', name: 'x'.repeat(41) }, 400, 'bad_name'],
    [{ action: 'create', name: 'Friday Crew', goalLessons: 0 }, 400, 'bad_goal'],
    [{ action: 'create', name: 'Friday Crew', goalLessons: 101 }, 400, 'bad_goal'],
    [{ action: 'create', name: 'Friday Crew', goalLessons: 2.5 }, 400, 'bad_goal'],
    [{ action: 'join', code: 'ABC' }, 400, 'bad_code'],
    [{ action: 'join', code: 'ABCD0000' }, 400, 'bad_code'],
    [{ action: 'join' }, 400, 'bad_code'],
    [{ action: 'leave', groupId: 'not-an-id' }, 404, 'not_member'],
    [{ action: 'leave', groupId: "x'; drop table profiles; --" }, 404, 'not_member'],
    [{ action: 'delete-everything' }, 400, 'bad_action'],
    [null, 400, 'bad_action'],
  ];
  for (const [body, status, code] of cases) {
    const res = await call('POST', body);
    assert.equal(res.statusCode, status, JSON.stringify(body));
    assert.equal(res.body.code, code, JSON.stringify(body));
    assert.equal(res.body.success, false);
    assert.ok(res.body.error.length > 5);
  }
  assert.equal(db.calls.length, 0);
});

test('each refusal the database gives maps to a status and plain words', async () => {
  for (const [error, status] of [['not_found', 404], ['group_full', 409], ['too_many_groups', 409], ['slow_down', 429]]) {
    const res = await client(createFunctions({ joinAnswer: { ok: false, error } }))('POST', { action: 'join', code: CODE });
    assert.equal(res.statusCode, status, error);
    assert.equal(res.body.code, error);
    assert.equal(res.body.error, STUDY_GROUP_MESSAGES[error]);
  }
  const unknown = await client(createFunctions({ joinAnswer: { ok: false, error: 'something_new' } }))('POST', { action: 'join', code: CODE });
  assert.equal(unknown.statusCode, 503);
  assert.equal(unknown.body.error, STUDY_GROUP_MESSAGES.try_again);
});

test('a database failure is a plain 500 that leaks nothing', async () => {
  for (const [fail, method, body] of [
    ['fn_academy_study_group_board', 'GET', undefined],
    ['fn_academy_study_group_join', 'POST', { action: 'join', code: CODE }],
  ]) {
    const res = await client(createFunctions({ fail }))(method, body);
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { success: false, error: 'Internal server error' });
  }
});

test('the route keeps the API rules: shared server client, functions only, no single()', () => {
  const src = read(ROUTE);
  assert.match(src, /from '\.\.\/\.\.\/\.\.\/\.\.\/src\/lib\/supabaseServerClient\.js'/);
  assert.match(src, /getServerUserWithFallback/);
  assert.doesNotMatch(src, /@supabase\/supabase-js/);
  assert.doesNotMatch(src, /\.single\(/);
  assert.doesNotMatch(src, /\.from\(/, 'every read and write is an installed function');
  const called = [...src.matchAll(/'(fn_academy_study_group_\w+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual([...new Set(called)], ['fn_academy_study_group_board', 'fn_academy_study_group_create', 'fn_academy_study_group_join', 'fn_academy_study_group_leave']);
});

test('the route calls exactly what the installed migration created, with its argument names', () => {
  // Relations and functions install in two files (one combined file was refused by
  // the live-relation DDL guard because the board function names public.profiles).
  const sql = `${read('supabase/migrations/20261211145536_academy_study_groups.sql')}\n${read('supabase/migrations/20261211145537_academy_study_group_functions.sql')}`;
  assert.match(sql, /CREATE FUNCTION public\.fn_academy_study_group_create\(p_user uuid, p_name text, p_goal_lessons integer\)/);
  assert.match(sql, /CREATE FUNCTION public\.fn_academy_study_group_join\(p_user uuid, p_code text\)/);
  assert.match(sql, /CREATE FUNCTION public\.fn_academy_study_group_leave\(p_user uuid, p_group uuid\)/);
  assert.match(sql, /CREATE FUNCTION public\.fn_academy_study_group_board\(p_user uuid\)/);
  const src = read(ROUTE);
  for (const arg of ['p_user', 'p_name', 'p_goal_lessons', 'p_code', 'p_group']) assert.match(src, new RegExp(`${arg}:`), arg);
  // Every refusal a function can return has words and a status.
  const errors = new Set([...sql.matchAll(/'ok', false, 'error', '(\w+)'/g)].map((m) => m[1]));
  assert.ok(errors.size >= 9);
  for (const code of errors) {
    assert.ok(STUDY_GROUP_MESSAGES[code], `no words for ${code}`);
    assert.ok(STUDY_GROUP_STATUS[code] >= 400, `no status for ${code}`);
  }
  // The limits the page shows are the limits the database enforces.
  assert.match(sql, new RegExp(`>= ${STUDY_GROUP_LIMITS.members} THEN\\s+RETURN jsonb_build_object\\('ok', false, 'error', 'group_full'\\)`));
  assert.match(sql, new RegExp(`>= ${STUDY_GROUP_LIMITS.groups} THEN\\s+RETURN jsonb_build_object\\('ok', false, 'error', 'too_many_groups'\\)`));
  assert.match(sql, new RegExp(`char_length\\(btrim\\(name\\)\\) BETWEEN ${STUDY_GROUP_LIMITS.nameMin} AND ${STUDY_GROUP_LIMITS.nameMax}`));
  assert.match(sql, new RegExp(`goal_lessons BETWEEN ${STUDY_GROUP_LIMITS.goalMin} AND ${STUDY_GROUP_LIMITS.goalMax}`));
});

test('the shared helpers tidy codes, names and goals', () => {
  assert.equal(normalizeInviteCode(' hkze-nz9u '), CODE);
  assert.equal(normalizeInviteCode('HKZE NZ9U'), CODE);
  for (const bad of ['', 'HKZENZ9', 'HKZENZ9UX', 'HKZENZ0U', 'HKZENZ1U', 'HKZENZIU', 'HKZENZOU', null, 12345678, undefined]) assert.equal(normalizeInviteCode(bad), '');
  assert.equal(cleanGroupName('  Friday \n  Crew  '), 'Friday Crew');
  assert.equal(isValidGroupName('  ab  '), false);
  assert.equal(isValidGroupName('abc'), true);
  assert.equal(cleanGoal('20'), 20);
  for (const bad of [0, 101, 2.5, 'x', '', null, NaN]) assert.equal(cleanGoal(bad), null);
  assert.ok(STUDY_GROUP_GOALS.every((g) => cleanGoal(g) === g) && STUDY_GROUP_GOALS.includes(STUDY_GROUP_LIMITS.goalDefault));
  assert.equal(isStudyGroupId(GROUP), true);
  assert.equal(isStudyGroupId('nope'), false);
  assert.equal(inviteHref('hkzenz9u', 'https://smarter.poker/'), `https://smarter.poker${STUDY_GROUP_PAGE}?code=${CODE}`);
  assert.equal(inviteHref('bad'), '');
  assert.deepEqual(goalProgress(7, 20), { done: 7, goal: 20, percent: 35, reached: false });
  assert.deepEqual(goalProgress(25, 20), { done: 20, goal: 20, percent: 100, reached: true });
  assert.deepEqual(goalProgress(-3, 0), { done: 0, goal: 1, percent: 0, reached: false });
  assert.deepEqual(groupSummary({ goalLessons: 20, members: [{ lessonsDone: 25 }, { lessonsDone: 3 }] }), { memberCount: 2, reachedCount: 1, openSeats: 6 });
  assert.deepEqual(publicStudyGroups(null), []);
  assert.deepEqual(publicStudyGroups([{ id: 'bad' }, null]), []);
  assert.equal(studyGroupMessage('nothing_known'), STUDY_GROUP_MESSAGES.try_again);
  for (const words of Object.values(STUDY_GROUP_MESSAGES)) {
    assert.doesNotMatch(words, /[—\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
    assert.doesNotMatch(words, /RLS|RPC|uuid|database|server|error code/i, 'plain words for a brand-new player');
  }
});

const board = read('src/components/training/academy/AcademyStudyGroupBoard.jsx');
const card = read('src/components/training/academy/AcademyStudyGroupCard.jsx');
const page = read('pages/hub/training/academy/study-group.js');
const home = read('pages/hub/training/academy/index.js');
const css = read('src/components/training/academy/AcademyStudyGroup.module.css');

test('the page lets a learner start, share, join, see the board and leave', () => {
  assert.equal(STUDY_GROUP_ENDPOINT, '/api/training/academy/study-groups');
  assert.ok(fs.existsSync(path.join(ROOT, 'pages', `${STUDY_GROUP_ENDPOINT.slice(1)}.js`)), 'the endpoint the page calls exists');
  assert.ok(fs.existsSync(path.join(ROOT, 'pages', `${STUDY_GROUP_PAGE.slice(1)}.js`)), 'the page the card opens exists');
  assert.match(board, /authedFetch\(STUDY_GROUP_ENDPOINT\)/);
  assert.match(board, /authedFetch\(STUDY_GROUP_ENDPOINT, \{\s*method: 'POST'/);
  assert.match(board, /expectedUserId: userId/);
  for (const action of ['create', 'join', 'leave']) assert.match(board, new RegExp(`action: '${action}'`));
  for (const words of ['Start My Group', 'Join The Group', 'Share Invite Link', 'Copy Code', 'Leave This Group', 'Yes, Leave This Group', 'Goal Reached']) {
    assert.ok(board.includes(words), words);
  }
  assert.match(board, /shareOrCopy\(\{[\s\S]*?url: inviteHref\(group\.inviteCode, origin\)/);
  assert.match(board, /role="progressbar" aria-valuemin=\{0\} aria-valuemax=\{progress\.goal\} aria-valuenow=\{progress\.done\}/);
  // A reply for an account that is no longer signed in is never shown.
  assert.ok((board.match(/getAuthUser\(\)\?\.id !== userId/g) || []).length >= 2);
});

test('an invite link fills in the code but joining always takes a press, and a guest is sent to sign in and back', () => {
  assert.match(page, /router\.isReady && typeof router\.query\.code === 'string' \? router\.query\.code : ''/);
  assert.match(page, /<AcademyStudyGroupBoard inviteCode=\{inviteCode\} \/>/);
  assert.match(page, /noindex/);
  assert.match(page, /canonical="\/hub\/training\/academy\/study-group"/);
  assert.match(board, /onClick=\{\(\) => join\(invited\)\}/);
  const effects = [...board.matchAll(/useEffect\(\(\) => \{([\s\S]*?)\}, \[/g)].map((m) => m[1]);
  assert.equal(effects.length, 1);
  assert.doesNotMatch(effects[0], /join|send|create|leave/, 'nothing is joined or written just by opening the page');
  assert.match(board, /\/auth\/login\?redirect=\$\{encodeURIComponent\(back\)\}/);
  assert.match(board, /const back = invited \? `\$\{STUDY_GROUP_PAGE\}\?code=\$\{invited\}` : STUDY_GROUP_PAGE;/);
});

test('the Academy home has a way in, on the home tab, for everyone', () => {
  assert.match(home, /const AcademyStudyGroupCard = dynamic\(\s*\(\) => import\('\.\.\/\.\.\/\.\.\/\.\.\/src\/components\/training\/academy\/AcademyStudyGroupCard'\)/);
  const homeTabAt = home.indexOf("{activeTab === 'home' && (");
  const cardAt = home.indexOf('<AcademyStudyGroupCard />');
  const practiceTabAt = home.indexOf("{activeTab === 'practice' && <>");
  assert.ok(homeTabAt > 0 && homeTabAt < cardAt && cardAt < practiceTabAt, 'on the home tab');
  assert.match(card, /<Link href=\{STUDY_GROUP_PAGE\}/);
  assert.doesNotMatch(card, /fetch|useEffect|useState/, 'the card reads nothing and asks the server nothing');
});

test('the study group surfaces keep the Academy rules: no emoji, no chips or Diamonds, 8px corners, 12px type, 44px targets', () => {
  for (const [name, src] of [['board', board], ['card', card], ['page', page]]) {
    assert.doesNotMatch(src, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, name);
    assert.doesNotMatch(src, /—/, name);
    assert.doesNotMatch(src, /award|diamond|chips|\$\d|\bbots?\b/i, `${name} pays nothing and moves nothing`);
  }
  for (const radius of css.matchAll(/border-radius:\s*(\d+)px/g)) assert.ok(Number(radius[1]) <= 8, radius[0]);
  for (const size of css.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(size[1]) >= 12, size[0]);
  for (const height of css.matchAll(/min-height:\s*(\d+)px/g)) assert.ok(Number(height[1]) >= 44, height[0]);
  assert.doesNotMatch(css, /#(?:ffd700|ffbe0b|f59e0b|fbbf24|eab308|facc15|fde047|a855f7|9333ea|8b5cf6|7c3aed|c084fc|ec4899|f472b6|db2777|e879f9|d946ef|ff00ff|ff69b4)\b/i);
  assert.match(css, /\.field :is\(input, select\) \{[^}]*font-size: 16px/, 'a 16px field does not make an iPhone zoom');
});

test('the study group test files run in the Academy regression gate', () => {
  const gate = read('.github/workflows/academy-regression-gate.yml');
  assert.match(gate, /__tests__\/academy-study-groups\.test\.mjs/);
  assert.match(gate, /__tests__\/academy-study-groups-feature\.test\.mjs/);
});
