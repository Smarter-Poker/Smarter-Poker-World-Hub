/**
 * Permanent Phase 5 Hardening, Fuzzing, Webpack Server-Graph & Privacy Contract Law Test.
 * Locks down:
 *  1. All 6 Phase 5 RPCs have live callers with both producer and consumer actions wired.
 *  2. Pure Phase 5 helpers (waitlist priority, no-show grace, fair multi-table move, idempotency,
 *     auth-redirect intent, clone draft, printable kit privacy, EN/ES/PT translations).
 *  3. 500-step deterministic state-machine fuzz test (seated <= capacity, blocked = 0 seats/offers, cancelled = 0 active).
 *  4. Webpack Server-Graph Guard (SSR components never statically import phase3Supercharge.mjs or phase5Upgrades.mjs).
 *  5. Public route header & privacy-leak contract (/og and /calendar.ics).
 *  6. Zero direct .catch() on supabase.rpc(...) and zero TODO/FIXME stubs in Phase 5 files.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  WAITLIST_MODES,
  buildNextWeekCloneDraft,
  buildPrintableKitHtml,
  computeFairMultiTableMove,
  consumePendingHomeIntent,
  createActionIdempotencyKey,
  findNoShowCandidates,
  rankWaitlistCandidates,
  runHomeGameStateMachineFuzz,
  savePendingHomeIntent,
  tPhase5,
} from '../src/lib/home-games/phase5Upgrades.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const PLAYER_PANEL = read('src/components/home-games/PlayerPhase3Panel.jsx');
const GAME_NIGHT = read('src/components/home-games/GameNightPhase3Tools.jsx');
const HOST_ROSTER = read('src/components/home-games/HostRosterPhase3Tools.jsx');
const ADMIN_API = read('pages/api/admin/pnm-search-gaps.js');
const ALL_CALLERS = `${PLAYER_PANEL}\n${GAME_NIGHT}\n${HOST_ROSTER}\n${ADMIN_API}`;

test('Phase 5: all 6 new RPCs have live callers and both producer + consumer actions wired', () => {
  const required = [
    'hg_group_policy',
    'hg_waitlist_cascade_sweep',
    'hg_atomic_member_revoke',
    'hg_guest_sponsor_manage',
    'hg_subhost_audit_log',
    'hg_admin_ops_diagnostics',
  ];
  for (const rpc of required) {
    assert.ok(ALL_CALLERS.includes(`'${rpc}'`), `Missing live caller for RPC ${rpc}`);
  }
  // Producer/consumer pairs
  assert.ok(GAME_NIGHT.includes("p_action: 'update'"), 'hg_group_policy host update must be wired');
  assert.ok(PLAYER_PANEL.includes("p_action: 'acknowledge_rules'"), 'hg_group_policy player acknowledge_rules must be wired');
  assert.ok(PLAYER_PANEL.includes("p_action: 'add'"), 'hg_guest_sponsor_manage player add must be wired');
  assert.ok(PLAYER_PANEL.includes("p_action: 'cancel'"), 'hg_guest_sponsor_manage player cancel must be wired');
  assert.ok(GAME_NIGHT.includes("'checkin'") && GAME_NIGHT.includes("'convert'"), 'hg_guest_sponsor_manage host checkin/convert must be wired');
  assert.ok(GAME_NIGHT.includes("p_action: 'list'") && GAME_NIGHT.includes("p_action: 'record'"), 'hg_subhost_audit_log list/record must be wired');
});

test('Phase 5: waitlist ranking, no-show grace, fair multi-table move, clone draft, and printable kit privacy', () => {
  assert.equal(WAITLIST_MODES.length, 3);
  const ranked = rankWaitlistCandidates(
    [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    ['c'],
    'regulars_first',
  );
  assert.equal(ranked[0].id, 'c');
  assert.equal(ranked[0].vip, true);

  const noshows = findNoShowCandidates(
    [{ id: '1', checked_in: true }, { id: '2', checked_in: false }],
    '2026-12-29T19:00:00Z',
    20,
    Date.parse('2026-12-29T19:25:00Z'),
  );
  assert.deepEqual(noshows.map((p) => p.id), ['2']);

  const move = computeFairMultiTableMove([
    { id: 1, name: 'Table 1', buttonSeat: 1, players: [{ id: 'p1', seatNumber: 1 }, { id: 'p2', seatNumber: 2 }, { id: 'p3', seatNumber: 3 }, { id: 'p4', seatNumber: 4 }] },
    { id: 2, name: 'Table 2', buttonSeat: 1, players: [{ id: 'p5', seatNumber: 1 }, { id: 'p6', seatNumber: 2 }] },
  ], ['p1']);
  assert.ok(move);
  assert.equal(move.player.id, 'p2');
  assert.equal(move.fromTable, 'Table 1');
  assert.equal(move.toTable, 'Table 2');
  assert.equal(move.player.seatNumber, 2);

  const key = createActionIdempotencyKey('claim', 'g1', 'u1');
  assert.ok(key.startsWith('hg:claim:g1:u1:'));

  const mem = new Map();
  const mockStore = {
    setItem: (k, v) => mem.set(k, v),
    getItem: (k) => mem.get(k) ?? null,
    removeItem: (k) => mem.delete(k),
  };
  assert.equal(savePendingHomeIntent({ slug: 'the-midway-club', seatEvent: 'e1' }, mockStore), true);
  const consumed = consumePendingHomeIntent(mockStore);
  assert.equal(consumed.slug, 'the-midway-club');
  assert.equal(consumePendingHomeIntent(mockStore), null);

  const clone = buildNextWeekCloneDraft({ scheduled_date: '2026-12-29', start_time: '19:00:00' }, '2026-12-30');
  assert.equal(clone.scheduled_date, '2027-01-05');
  assert.equal(clone.scheduled_time, '19:00');
  assert.equal(clone.game_type, undefined, 'a missing format is not invented');
  assert.equal(clone.stakes, '', 'missing stakes are not invented');
  assert.equal(buildNextWeekCloneDraft({ scheduled_date: '2026-11-03' }, '2026-12-30').scheduled_date, '2027-01-05', 'an old game clones to the next such day still ahead');

  const html = buildPrintableKitHtml({ groupName: 'Midway Club', slug: 'the-midway-club', stakes: '$1/$2' });
  assert.ok(html.includes('https://smarter.poker/hg/the-midway-club'));
  assert.doesNotMatch(html, /rake/i, 'a printed kit never makes a claim the host did not');
  assert.equal(tPhase5('Acknowledge House Rules', 'es'), 'Aceptar Reglas De La Casa');
  assert.equal(tPhase5('Acknowledge House Rules', 'pt'), 'Aceitar Regras Da Casa');
});

test('Phase 5: 500-step deterministic state-machine fuzz test holds all invariants', () => {
  const result = runHomeGameStateMachineFuzz({ steps: 500, capacity: 9, seed: 20261229 });
  assert.equal(result.ok, true, `Fuzz violations: ${result.violations.join('; ')}`);
  assert.equal(result.violations.length, 0);
});

test('Phase 5: Webpack Server-Graph Guard prevents static imports of heavy client helpers into SSR files', () => {
  const ssrFiles = [
    'src/components/home-games/RoomCompanion.jsx',
    'pages/hub/home-games/[slug].js',
    'pages/hub/home-games/host-guide.js',
  ];
  for (const rel of ssrFiles) {
    const src = read(rel);
    assert.ok(!/from\s+['"][^'"]*phase3Supercharge\.mjs['"]/.test(src), `${rel} must not statically import phase3Supercharge.mjs`);
    assert.ok(!/from\s+['"][^'"]*phase5Upgrades\.mjs['"]/.test(src), `${rel} must not statically import phase5Upgrades.mjs`);
  }
});

test('Phase 5: Public route header & privacy-leak contract on /og and /calendar.ics', () => {
  const og = read('pages/api/public/home-games/[slug]/og.js');
  const ics = read('pages/api/public/home-games/[slug]/calendar.ics.js');
  assert.ok(og.includes('Cache-Control'), 'og.js must set Cache-Control');
  assert.ok(ics.includes('text/calendar'), 'calendar.ics.js must emit text/calendar Content-Type');
  assert.ok(!ics.includes('street_address'), 'calendar.ics.js must never emit street_address');
});

test('Phase 5: Zero direct .catch() on supabase.rpc and zero TODO/FIXME stubs', () => {
  const files = [
    'src/lib/home-games/phase5Upgrades.mjs',
    'src/components/home-games/PlayerPhase3Panel.jsx',
    'src/components/home-games/GameNightPhase3Tools.jsx',
    'src/components/home-games/HostRosterPhase3Tools.jsx',
  ];
  for (const rel of files) {
    const src = read(rel);
    assert.ok(!/supabase\.rpc\([^)]*\)\.catch\s*\(/.test(src), `${rel} must not chain .catch() on supabase.rpc()`);
    assert.ok(!/\b(TODO|FIXME|XXX)\b/.test(src), `${rel} must not contain TODO/FIXME stubs`);
  }
});
