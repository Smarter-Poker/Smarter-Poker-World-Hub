import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildFillRescueNudge,
  buildSmsWhatsappSeatInvite,
} from '../src/lib/home-games/phase3Supercharge.mjs';

const ROOT = process.cwd();

function readCorpus() {
  const dirs = [
    'src/components/home-games',
    'src/components/home-games/manage',
    'src/lib/home-games',
    'pages/hub/home-games',
    'pages/hub/admin',
    'pages/api/admin',
  ];
  const out = new Map();
  for (const relDir of dirs) {
    const absDir = path.join(ROOT, relDir);
    if (!fs.existsSync(absDir)) continue;
    for (const entry of fs.readdirSync(absDir)) {
      if (!/\.(js|jsx|mjs)$/.test(entry)) continue;
      const abs = path.join(absDir, entry);
      if (!fs.statSync(abs).isFile()) continue;
      out.set(path.join(relDir, entry), fs.readFileSync(abs, 'utf8'));
    }
  }
  return out;
}

test('all 20 Phase 2 + Phase 3 Home Games RPCs have active UI or API callers', () => {
  const corpus = readCorpus();
  const allText = [...corpus.values()].join('\n');
  const requiredRpcs = [
    'hg_archive_season',
    'hg_list_season_history',
    'hg_player_trophies',
    'hg_chip_ledger',
    'hg_seat_swap',
    'hg_member_reliability',
    'hg_mutual_regulars',
    'hg_record_attribution',
    'hg_local_demand_radar',
    'hg_roll_call_reply',
    'hg_admin_launch_telemetry',
    'hg_admin_merge_duplicate_group',
    'hg_sanitize_public_text',
    'hg_potluck_manage',
    'hg_member_private_note',
    'hg_subhost_handoff',
    'hg_local_game_requests',
    'hg_waitlist_offer',
    'hg_member_self_exit',
    'hg_admin_channel_cohorts',
  ];
  const missing = requiredRpcs.filter((rpc) => !allText.includes(rpc));
  assert.deepEqual(missing, []);
});

test('multi-action Home Games RPCs have both producer and consumer actions wired in UI', () => {
  const corpus = readCorpus();
  const uiText = [
    corpus.get('src/components/home-games/GameNightPhase3Tools.jsx') || '',
    corpus.get('src/components/home-games/PlayerPhase3Panel.jsx') || '',
    corpus.get('src/components/home-games/LookingForGame.jsx') || '',
    corpus.get('src/components/home-games/HostRosterPhase3Tools.jsx') || '',
  ].join('\n');

  for (const needle of [
    "p_action: 'add'",
    "p_action: 'remove'",
    "isMine ? 'unclaim' : 'claim'",
    "p_action: 'offer'",
    "handleRespondOffer('claim')",
    "handleRespondOffer('decline')",
    "p_action: 'create'",
    "p_action: 'close'",
    "p_action: 'assign'",
    "p_action: 'revoke'",
    "p_action: 'upsert'",
  ]) {
    assert.ok(uiText.includes(needle), `Missing wired action: ${needle}`);
  }
});

test('Phase 2/3/4 Home Games files contain zero direct .catch() on supabase.rpc and zero TODO/FIXME stubs', () => {
  const corpus = readCorpus();
  const phaseFiles = [
    'src/components/home-games/GameNightPowerPack.jsx',
    'src/components/home-games/GameNightPhase3Tools.jsx',
    'src/components/home-games/PlayerPhase3Panel.jsx',
    'src/components/home-games/HostRosterPhase3Tools.jsx',
    'src/components/home-games/SeatSwapAndRollCall.jsx',
    'src/components/home-games/HouseRulesPanel.jsx',
    'src/lib/home-games/powerPack.mjs',
    'src/lib/home-games/phase3Supercharge.mjs',
  ];
  for (const rel of phaseFiles) {
    const src = corpus.get(rel);
    assert.ok(src, `Expected file to exist: ${rel}`);
    assert.ok(!/supabase\.rpc\([^)]*\)\.catch\s*\(/.test(src), `Direct .catch() on supabase.rpc in ${rel}`);
    assert.ok(!/\b(TODO|FIXME)\b/.test(src), `Found TODO/FIXME stub in ${rel}`);
  }
});

test('buildSmsWhatsappSeatInvite and buildFillRescueNudge redact addresses and honor quiet hours', () => {
  const invite = buildSmsWhatsappSeatInvite({
    groupName: 'Midway Club at 123 Main St',
    slug: 'the-midway-club',
    dateLabel: 'Fri 7pm',
    stakes: '$1/$2 NLH',
    area: 'Oak Lawn, IL',
  });
  assert.ok(invite.includes('https://smarter.poker/hg/the-midway-club'));
  assert.ok(!invite.includes('123 Main St'));
  assert.doesNotMatch(invite, /rake/i, 'an invitation never makes a claim the host did not');

  const none = buildFillRescueNudge({ openSeats: 0 });
  assert.equal(none.needed, false);

  const quietNudge = buildFillRescueNudge({
    openSeats: 1,
    roomTimezone: 'America/Chicago',
    gameTitle: 'Friday Night PLO',
    now: new Date('2026-12-29T05:30:00Z'), // 11:30 PM CT
  });
  assert.equal(quietNudge.needed, true);
  assert.equal(quietNudge.quiet, true);
  assert.ok(quietNudge.draft.includes('1 Open Seat Left'));
});
