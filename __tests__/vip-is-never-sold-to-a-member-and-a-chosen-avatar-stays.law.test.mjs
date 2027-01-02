/**
 * What the December 31 sweep found, one test per cause
 * (docs/changelog/2026-12-31-vip-is-never-sold-to-a-member.md).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runLifecycleRetention } from '../src/lib/promoCampaigns/lifecycleEngine.mjs';
import { runOrganicWelcomeDrip } from '../src/lib/seo/organicWelcomeDripRunner.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-31T18:00:00Z');
const DAY = 86_400_000;
const iso = (days) => new Date(NOW + days * DAY).toISOString();
const id = (n) => `10000000-0000-4000-8000-00000000000${n}`;

function database(tables, failing = []) {
  return {
    from(table) {
      const filters = [];
      let bounds = null;
      const q = new Proxy({}, {
        get(_, name) {
          if (name === 'then') {
            const rows = (tables[table] || []).filter((row) => filters.every((f) => f(row)));
            const answer = failing.includes(table)
              ? { data: null, error: { message: 'unread' } }
              : { data: bounds ? rows.slice(bounds[0], bounds[1] + 1) : rows, error: null };
            return (resolve, reject) => Promise.resolve(answer).then(resolve, reject);
          }
          return (...args) => {
            if (name === 'eq') filters.push((row) => row[args[0]] === args[1]);
            if (name === 'in') filters.push((row) => args[1].includes(row[args[0]]));
            if (name === 'range') bounds = args;
            return q;
          };
        },
      });
      return q;
    },
  };
}
const player = (n, more = {}) => ({
  id: id(n), username: `player${n}`, email: `player${n}@gmail.com`, phone_verified: true, diamonds: 10,
  is_vip: true, is_horse: false, vip_expires_at: iso(2), created_at: iso(-90), last_active: iso(-2), ...more,
});
const card = (n, more = {}) => ({ id: `s${n}`, user_id: id(n), status: 'active', cancel_at_period_end: false, ...more });

test('"VIP expires soon" goes only to a member whose VIP really ends', async () => {
  const due = async (profile, subscriptions, failing) => (await runLifecycleRetention(
    database({ profiles: [profile], vip_subscriptions: subscriptions }, failing), { dryRun: true, nowMs: NOW },
  )).counts.vip_diamond_nudge;
  assert.equal(await due(player(1), [card(1)]), 0, 'a card membership renews');
  assert.equal(await due(player(1), [card(1, { status: 'past_due' })]), 0, 'a failed renewal has its own notice');
  assert.equal(await due(player(1, { vip_tier: 'lifetime' }), []), 0, 'Lifetime never ends');
  assert.equal(await due(player(1), [], ['vip_subscriptions']), 0, 'unread is not "does not renew"');
  assert.equal(await due(player(1), [card(1, { cancel_at_period_end: true })]), 1, 'cancelled: it really ends');
  assert.equal(await due(player(1), []), 1, 'a term with no card really ends');
});

test('the day 25 VIP email skips a player who has VIP', async () => {
  const users = [1, 2].map((n) => ({
    id: id(n), email: `day25-${n}@gmail.com`, created_at: iso(-25.5),
    user_metadata: { phone_verified: true, acquisition_landing_path: '/tools/preflop-ranges', organic_welcome_sent_at: iso(-25.2) },
  }));
  const sb = database({ profiles: [player(1), player(2, { is_vip: false })] });
  sb.auth = { admin: {
    listUsers: async ({ page = 1 } = {}) => ({ data: { users: page === 1 ? users : [] }, error: null }),
    updateUserById: async () => ({ data: {}, error: null }),
    getUserById: async (key) => ({ data: { user: users.find((u) => u.id === key) }, error: null }),
  } };
  const sent = [];
  const send = async (message) => { sent.push(message); return { ok: true, sent: true, id: 'x' }; };
  await runOrganicWelcomeDrip(sb, { now: NOW, nowMs: NOW, sendEmail: send, sendEmailFn: send, sendPush: async () => ({}) });
  assert.deepEqual(sent.flatMap((m) => m.to), ['day25-2@gmail.com']);
});

function avatarService({ readError = null } = {}) {
  const writes = [];
  const supabase = {
    rpc: async (name) => { writes.push(name); return { error: null }; },
    from: (table) => {
      let patch = null;
      const q = {
        select: () => q, eq: () => q,
        update: (p) => { patch = p; writes.push(`${table}:${Object.keys(p)}`); return q; },
        upsert: async () => { writes.push(`${table}:upsert`); return { error: null }; },
        maybeSingle: async () => ({ data: patch, error: readError }),
      };
      return q;
    },
  };
  const entry = { id: 'free-animal-001', name: 'Shark', tier: 'FREE', image: '/avatars/free/shark.webp' };
  const js = ts.transpileModule(read('src/services/avatar-service.js'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const out = {};
  new Function('exports', 'require', 'console', js)(out, (name) => name.endsWith('/supabase')
    ? { __esModule: true, default: supabase }
    : { getAll: () => [entry], getAvatarById: () => entry, getById: () => entry }, { ...console, warn() {} });
  return { service: out, writes };
}

test('a social-only portrait never becomes the one worn at the table', async () => {
  const social = avatarService();
  assert.equal((await social.service.setPresetAvatar(id(1), 'free-animal-001', { scope: 'social' })).success, true);
  assert.deepEqual(social.writes, ['profiles:avatar_url']);
  const both = avatarService();
  assert.equal((await both.service.setPresetAvatar(id(1), 'free-animal-001', { scope: 'both' })).success, true);
  assert.deepEqual(both.writes, ['set_active_avatar', 'profiles:avatar_url,arena_avatar_url']);
  assert.match(read('src/contexts/AvatarContext.jsx'), /scope === 'social' \? \{ error: null \} : await supabase\s*\.from\('user_avatars'\)/);
});

test('an avatar that could not be read is not "never chose one"', async () => {
  await assert.rejects(avatarService({ readError: { code: '57014', message: 'timeout' } }).service.getUserAvatar(id(1)));
  assert.equal(await avatarService().service.getUserAvatar(id(1)), null);
  const context = read('src/contexts/AvatarContext.jsx');
  assert.match(context, /setAvatar\(prev => prev \|\| \(profilePic/);
  assert.match(context, /setAvatar\(prev => prev && prev\.type !== 'profile_upload' \? prev :/);
});

test('a Ninja the player chose is not replaced by the signup portrait', () => {
  const route = read('pages/api/auth/ensure-profile.js');
  assert.match(route, /let needsArenaAvatarSync = Boolean\(chosenFreeAvatar && !existingProfile\.arena_avatar_url\)/);
  assert.match(route, /from\('user_avatars'\)[^;]*eq\('is_active', true\)\.maybeSingle\(\);\s*needsArenaAvatarSync = !selectionError && !selection;/);
});

test('every screen sells VIP only on a known "not a member"', () => {
  assert.match(read('pages/hub/settings.js'), /vipResolved && !isVip && \(/);
  assert.doesNotMatch(read('pages/hub/settings.js'), /\{!isVip && \(/);
  const messenger = read('pages/hub/messenger.js');
  assert.match(messenger, /import \{ useAvatar \} from/);
  assert.match(messenger, /jarvisLimited = vipResolved && !isVip/);
  assert.doesNotMatch(messenger, /setIsVip|if \(!isVip/);
  const bankroll = read('pages/hub/bankroll-manager.js');
  assert.match(bankroll, /analyticsLocked: !hasProAccess && !featureAccessLoading && !featureAccessUnread/);
  assert.doesNotMatch(bankroll, /select\('is_vip'\)/);
  assert.match(read('src/components/bankroll/sections/DashboardSection.jsx'), /\{analyticsLocked && \(/);
  // The room page sells nothing: its one locked chart had no data at any room (2027-01-02).
  assert.doesNotMatch(read('pages/hub/venues/[id].js'), /useFeatureGate|Unlock Peak/);
  assert.match(read('src/components/trivia/HintButtons.jsx'), /pays = !initializing && !isVip/);
  const gallery = read('src/components/avatars/AvatarGallery.jsx');
  assert.match(gallery, /vipKnown = user\?\.id \? vipResolved : !initializing/);
  assert.match(gallery, /vipResolved && !isVip && <AvatarExamples/);
});

test('a used free portrait slot stays used after a delete', () => {
  const gallery = read('src/components/avatars/AvatarGallery.jsx');
  assert.match(gallery, /includeDeleted: true/);
  assert.match(gallery, /maxCustomSlots = !CUSTOM_AVATAR_CREATION_OPEN \? 0 : isVip \? 5 : removedPortrait \? 0 : 1/);
});
