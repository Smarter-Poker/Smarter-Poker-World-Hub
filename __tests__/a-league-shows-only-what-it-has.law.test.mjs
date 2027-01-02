/**
 * A league shows the season, the cutline and the badge it has, and none it does not (2027-01-02).
 *
 * A league code nobody had used still said "2027 Season 1" and "Playoff Cutline: Top 9". And a new
 * account that came by a link with a player's NAME in it took over that player's standing, which was
 * then shown as "Verified Claimed Profile"; the pass card said VERIFIED to anybody who added
 * &verified=1 to its address. Nothing had been verified.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { computeLeaguePlayoffCutline } from '../src/lib/growth/pokerLeadEngine.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');

test('no standing is taken over by a name in a link', () => {
  for (const file of ['pages/api/auth/ensure-profile.js', 'pages/api/sms/verify-otp.js', 'pages/api/growth/dealer-ambassador.js']) {
    const sent = [...read(file).matchAll(/p_player_name: ([^,\n]+)/g)].map((m) => m[1]);
    assert.deepEqual(sent, ['null'], file);
  }
});

test('no page, list, embed or card calls a league player verified', () => {
  assert.equal('isClaimed' in computeLeaguePlayoffCutline([{ display_name: 'Ann', season_points: 5, claimed_at: '2027-01-01' }], 9)[0], false);
  const files = ['pages/league/[code].js', 'pages/recap/[code].js', 'pages/embed/league-standings.js', 'pages/api/og/podium-card.js', 'pages/api/growth/clock-sync.js',
    'src/components/growth/SessionRecapClient.jsx', 'src/components/growth/clients/LeagueStandingsClient.jsx', 'src/components/growth/clients/EmbedLeagueStandingsClient.jsx'];
  for (const file of files) assert.doesNotMatch(read(file), /Verified Claimed Profile|VERIFIED LEAGUE|isVerified|isClaimed|verified=/, file);
});

test('the card draws a player without a badge or a season nobody gave', async () => {
  const { buildPodiumCardModel } = await import('../pages/api/og/podium-card.js');
  const model = buildPodiumCardModel(new URLSearchParams({ mode: 'vip_pass', code: 'BL-ABCDEF', player: 'Ann', verified: '1' }));
  assert.equal(model.passLabel, 'LEAGUE PLAYER PASS');
  assert.equal(model.season, '');
});

test('no file writes a season or a cutline for a league that has none', () => {
  const files = execFileSync('git', ['ls-files', 'pages', 'src'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => /\.(m?js|jsx)$/.test(f));
  const season = files.filter((f) => { try { return /'20\d\d Season 1'/.test(read(f)); } catch { return false; } });
  assert.deepEqual(season, []);
  const league = read('pages/league/[code].js') + read('pages/recap/[code].js');
  assert.equal(league.match(/let initialQualifyingSpots = null;/g).length, 2);
  const shown = read('src/components/growth/clients/LeagueStandingsClient.jsx');
  assert.match(shown, /const safeCutline = Number\(qualifyingSpots\) > 0 \? Number\(qualifyingSpots\) : null;/);
});
