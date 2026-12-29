import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  HG_LOCALES,
  buildNightRecapStorySvg,
  buildTonightsSheetText,
  computeTableBalanceMoves,
  createOfflineNightStore,
  drawRandomSeats,
  formatDualTimezone,
  getTournamentCallouts,
  getWaitlistOfferState,
  isWithinQuietHours,
  parseJarvisHostCommand,
  parseRosterImport,
  parseSeasonImport,
  sanitizePublicHomeGameText,
  tHomeGame,
} from '../src/lib/home-games/phase3Supercharge.mjs';

test('dual-timezone guard surfaces viewer local time only when it differs from room clock', () => {
  const same = formatDualTimezone('2026-12-29T01:00:00Z', 'America/Chicago', 'America/Chicago');
  assert.equal(same.differs, false);
  assert.equal(same.viewerLabel, null);

  const diff = formatDualTimezone('2026-12-29T01:00:00Z', 'America/Chicago', 'America/New_York');
  assert.equal(diff.differs, true);
  assert.ok(diff.roomLabel.length > 0 && diff.viewerLabel.length > 0);
});

test('tournament callouts detect chip color-ups and rebuy-end levels', () => {
  const levels = [
    { smallBlind: 25, bigBlind: 50 },
    { smallBlind: 50, bigBlind: 100 },
    { isBreak: true },
    { smallBlind: 200, bigBlind: 400 },
  ];
  const atBreakPre = getTournamentCallouts({ currentLevelIndex: 1, levels, rebuyEndLevel: 2 });
  assert.ok(atBreakPre.some((a) => a.kind === 'color_up' && a.text.includes('50-Value')));
  assert.ok(atBreakPre.some((a) => a.kind === 'rebuy_last'));
});

test('random seat draw assigns deterministic balanced tables and table-balance computes minimum moves', () => {
  const players = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: `Player ${i + 1}` }));
  const drawn = drawRandomSeats(players, 9, 42);
  assert.equal(drawn.length, 12);
  assert.equal(drawn.filter((s) => s.tableNumber === 1).length, 6);
  assert.equal(drawn.filter((s) => s.tableNumber === 2).length, 6);

  const moves = computeTableBalanceMoves([9, 5]);
  assert.equal(moves.length, 2);
  assert.deepEqual(moves[0], { fromTable: 1, toTable: 2 });
});

test('60-second roster importer and mid-season leaderboard importer parse cleanly', () => {
  const roster = parseRosterImport('Name,Note\nAlex,VIP regular\n- Jordan,PLO player\nAlex,duplicate');
  assert.equal(roster.length, 2);
  assert.equal(roster[0].vipRegular, true);

  const standings = parseSeasonImport('Player,Points,Games\nJordan,90,4\nAlex,145,6');
  assert.equal(standings[0].name, 'Alex');
  assert.equal(standings[0].points, 145);
});

test('waitlist auto-offer countdown, quiet hours guard, and public text sanitizer enforce boundaries', () => {
  const now = Date.parse('2026-12-29T02:00:00Z');
  const active = getWaitlistOfferState('2026-12-29T02:15:30Z', now);
  assert.equal(active.active, true);
  assert.equal(active.label, '15m 30s left');
  assert.equal(getWaitlistOfferState('2026-12-29T01:59:00Z', now).active, false);

  assert.equal(isWithinQuietHours('America/Chicago', new Date('2026-12-29T05:30:00Z')), true); // 11:30 PM CT
  assert.equal(isWithinQuietHours('America/Chicago', new Date('2026-12-29T19:00:00Z')), false); // 1:00 PM CT

  const clean = sanitizePublicHomeGameText('Meet at 4250 W 95th St Apt 4B https://maps.google.com/?q=1 call 312-555-0199');
  assert.ok(!clean.includes('4250'));
  assert.ok(!clean.includes('maps.google'));
  assert.ok(!clean.includes('312-555-0199'));
});

test('JARVIS natural-language host command parser produces reviewable draft without auto-sending', () => {
  const draft = parseJarvisHostCommand('Next Thursday 8:30pm $1/$2 PLO 8 seats, top regulars first');
  assert.equal(draft.day, 'Thursday');
  assert.equal(draft.startTime, '20:30');
  assert.equal(draft.gameType, 'PLO');
  assert.equal(draft.stakes, '$1/$2');
  assert.equal(draft.maxPlayers, 8);
  assert.equal(draft.earlyAccessForVipRegulars, true);
  assert.equal(draft.requiresHostConfirmation, true);
});

test('9:16 night recap SVG escapes XML & redacts addresses, Tonight Sheet formats cleanly, and EN/ES/PT locales exist', async () => {
  const svg = buildNightRecapStorySvg({
    groupName: 'Midway <Club> & 123 Main St',
    area: 'Oak Lawn, IL',
    winnerName: 'Alex',
    playersCount: 9,
  });
  assert.ok(svg.includes('viewBox="0 0 1080 1920"'));
  assert.ok(!svg.includes('123 Main St'));
  assert.ok(!svg.includes('<Club>'));

  const sheet = buildTonightsSheetText({
    groupName: 'Midway Club',
    seats: [{ seatNumber: 1, name: 'Alex', vouchedBy: '@Dan' }],
    potluck: [{ label: 'Pizza', claimed_name: 'Alex' }],
  });
  assert.ok(sheet.includes('Vouched by @Dan'));
  assert.ok(sheet.includes('Pizza: Alex'));

  assert.equal(Object.keys(HG_LOCALES).sort().join(','), 'en,es,pt');
  assert.ok(tHomeGame('es', 'socialBadge').includes('$0 Rake'));
  assert.ok(tHomeGame('pt', 'socialBadge').includes('$0 Rake'));

  const store = createOfflineNightStore('test_key');
  await store.save('g1', { sideGames: ['bounty'] });
  const loaded = await store.load('g1');
  assert.deepEqual(loaded.payload.sideGames, ['bounty']);
});

test('short vanity URL route /hg/[slug] redirects cleanly to /hub/home-games/[slug] with table_tent attribution', async () => {
  const mod = await import('../pages/hg/[slug].js');
  const ok = await mod.getServerSideProps({ params: { slug: 'the-midway-club' } });
  assert.equal(ok.redirect.destination, '/hub/home-games/the-midway-club?utm_source=table_tent');
  const bad = await mod.getServerSideProps({ params: { slug: '!!!' } });
  assert.equal(bad.redirect.destination, '/hub/home-games');

  const gSrc = fs.readFileSync(path.join(process.cwd(), 'pages/hg/[slug].js'), 'utf8');
  assert.ok(gSrc.includes('utm_source=table_tent'));
});
