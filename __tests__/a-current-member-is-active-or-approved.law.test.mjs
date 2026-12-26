import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CURRENT_MEMBER, withRealActivity } from '../src/lib/clubMembership.mjs';

const root = new URL('../', import.meta.url);
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'pages', 'src'], { cwd: root, encoding: 'utf8' }).split('\n').filter(file => /\.(js|mjs|jsx|ts|tsx)$/.test(file));
// Each question asked of club_members, up to the end of its statement.
const questions = files.flatMap(file => [...readFileSync(new URL(file, root), 'utf8').matchAll(/from\(\s*['"`]club_members['"`]\s*\)((?:(?!;|\.from\()[\s\S]){0,900})/g)].map(match => [file, match[1]]));

test('nobody asks for one of the two words that mean a current member', () => {
  assert.deepEqual(CURRENT_MEMBER, ['active', 'approved']);
  assert.ok(questions.length > 20, 'the scan still finds the questions');
  // On 2026-12-25 eight places asked for 'active' and left approved members out of
  // club chat, their club's private page and club notices.
  assert.deepEqual(questions.filter(([, text]) => /\.eq\(\s*['"`]status['"`]\s*,\s*['"`](?:active|approved)['"`]/.test(text)).map(([file]) => file), []);
});

// Rows already read are judged by the same two words. These judge an
// agent record or a tournament entry, which have words of their own.
const OTHER_ROWS = {
  'pages/hub/settings.js': "agent.status === 'active'", 'src/lib/poker-engine/GameController.js': "pEntry.status === 'active'",
  'src/lib/messengerWorkspace.mjs': "row.status === 'active'", 'pages/api/club-arena/agent-analytics.js': "a.status === 'active'",
};
test('nobody judges a member already read by one of the two words', () => {
  const judged = [...new Set(questions.map(([file]) => file))].flatMap(file =>
    [...readFileSync(new URL(file, root), 'utf8').matchAll(/\w+\??\.status\s*[!=]==?\s*['"`](?:active|approved)['"`]/g)].map(([text]) => [file, text]));
  assert.deepEqual(judged.filter(([file, text]) => OTHER_ROWS[file] !== text), []);
});

// These take the latest of several real records (sign-ins, visits, play), so a
// join date can only be a floor under them. They never judge by it alone.
const LATEST_OF_MANY = {
  'src/lib/newsletter/weeklyWireEngine.mjs': /browserSeenByUser\.get\(id\)/,
  'src/lib/promoCampaigns/dispatch.mjs': /browserSeenByUser\.get\(id\)/,
  'src/lib/promoCampaigns/lifecycleEngine.mjs': /browserSeenByUser\.get\(id\)/,
  'src/lib/promoCampaigns/welcomeBackOffer.mjs': /from\('ca_browser_bindings'\)/,
};
test('nobody reads the join stamp as a last visit', () => {
  const reads = [...new Set(questions.filter(([, text]) => /\blast_active(?:_at)?\b/.test(text)).map(([file]) => file))];
  assert.deepEqual(reads.filter(file => !LATEST_OF_MANY[file] && file !== 'pages/api/horses/club-arena-admin.js'), []);
  for (const [file, other] of Object.entries(LATEST_OF_MANY)) assert.match(readFileSync(new URL(file, root), 'utf8'), other, file);
});

test('a last visit comes from the profile, and an unread one is never an absence', async () => {
  const db = answer => ({ from: () => ({ select: () => ({ in: async () => answer }) }) });
  const members = [{ user_id: 'a', last_active: 'join' }, { user_id: 'b' }];
  const seen = await withRealActivity(db({ data: [{ id: 'a', last_seen: '2026-12-25T10:00:00Z', last_login: '2026-12-01T00:00:00Z' }], error: null }), members);
  assert.deepEqual(seen.map(member => member.last_active), ['2026-12-25T10:00:00Z', null]);
  await assert.rejects(withRealActivity(db({ data: null, error: new Error('offline') }), members));
});
