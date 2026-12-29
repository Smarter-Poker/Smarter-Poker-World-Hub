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
  assert.equal(active.label, '15m 30s Left');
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
  assert.ok(sheet.includes('Vouched By @Dan'));
  assert.ok(sheet.includes('Pizza: Alex'));

  assert.equal(Object.keys(HG_LOCALES).sort().join(','), 'en,es,pt');
  assert.ok(tHomeGame('es', 'socialBadge').includes('$0 Rake'));
  assert.ok(tHomeGame('pt', 'socialBadge').includes('$0 Rake'));

  const store = createOfflineNightStore('test_key');
  await store.save('g1', { sideGames: ['bounty'] });
  const loaded = await store.load('g1');
  assert.deepEqual(loaded.payload.sideGames, ['bounty']);
});

test('short vanity URL redirect /hg/:slug is configured in next.config.js with table_tent attribution', () => {
  const cfgSrc = fs.readFileSync(path.join(process.cwd(), 'next.config.js'), 'utf8');
  assert.ok(cfgSrc.includes("source: '/hg/:slug'"));
  assert.ok(cfgSrc.includes("destination: '/hub/home-games/:slug?utm_source=table_tent'"));
});

test('player seat card never announces admission on a refusal, expiry or running-table acknowledgement', async () => {
  const { world, load, mount } = await import('./helpers/home-game-screen.mjs');
  const pending = { id: 'seat', user_id: 'ana', status: 'pending', expires_at: new Date(Date.now()+60000).toISOString() };
  for (const [response, expected] of [
    [{ status: 403, body: { error: 'OFFER_UNAVAILABLE' } }, /No Longer Available/],
    [{ status: 200, body: { expired: true, ok: false } }, /No Longer Available/],
    [{ status: 200, body: { ready: true, ok: true } }, /Waiting For Host Admission/],
    [{ status: 200, body: { ok: true } }, /Seat Confirmed/],
  ]) {
    const env = world({ server: ({rpc,args}) => rpc==='hg_waitlist_offer' && args.p_action==='claim'
      ? response : { status: 200, body: { ok: true, offers: [pending] } } });
    const Card = load('src/components/home-games/PlayerPhase3Panel.jsx',env).default;
    const view = await mount(Card, { currentUserId: 'ana', nextGame: { id: 'event' } },env);
    try {
      const claim = view.button('Claim Promoted Seat').props.onClick;
      await view.do(() => Promise.all([claim(),claim()]));
      assert.equal(env.requests.filter(r=>r.rpc==='hg_waitlist_offer' && r.args.p_action==='claim').length,1);
      assert.match(view.text(),expected);
      assert.equal(view.button('Claim Promoted Seat'),undefined);
    } finally { await view.close(); }
  }
});

test('player seat card reads the event wall clock before converting to the device zone', async () => {
  const { world, load, mount } = await import('./helpers/home-game-screen.mjs');
  const env = world();
  const Card = load('src/components/home-games/PlayerPhase3Panel.jsx',env).default;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone === 'Pacific/Honolulu' ? 'Asia/Tokyo' : 'Pacific/Honolulu';
  const nextGame = { scheduled_date: '2027-03-21', start_time: '18:45', timezone: zone };
  const view = await mount(Card,{ nextGame, roomTimezone: 'America/Chicago' },env);
  try {
    assert.match(view.text(),/Room Time: Sun, 6:45 PM/);
    assert.match(view.text(),/Your Device Time/);
  } finally { await view.close(); }
});
