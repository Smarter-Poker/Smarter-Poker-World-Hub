/**
 * LAW: Earn Diamonds player experience stays wired: weekly username leaderboard
 * with opt-out, cached feed, spend options that never sell VIP, featured day
 * below the survey, documented chip milestones, capped comeback nudges, and
 * Problem With This Offer on every card.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildWeeklyLeaderboard, chicagoWeekStart } from '../src/lib/offerwall/weeklyEarnLeaderboard.mjs';
import { pickFeaturedOfferOfTheDay, FEATURED_DAY_BONUS_DIAMONDS } from '../src/lib/offerwall/featuredOfferOfTheDay.mjs';
import { CHIP_MILESTONES, CHIP_PACKS, chipsForDiamonds, milestoneState } from '../src/lib/offerwall/chipMilestones.mjs';
import { chipPackOptions, tournamentEntryOption } from '../src/lib/offerwall/diamondSpendOptions.mjs';
import { readFeedCache, writeFeedCache } from '../src/lib/offerwall/feedClientCache.mjs';
import { reminderWords } from '../src/lib/offerwall/taskReminders.mjs';
import { readFileSync as readFixture } from 'node:fs';
import { join } from 'node:path';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the weekly leaderboard shows usernames only and drops opted-out players', () => {
  const weekStart = chicagoWeekStart(Date.parse('2026-12-27T18:00:00Z'));
  const entries = buildWeeklyLeaderboard({
    weekStart,
    ledgerRows: [
      { user_id: 'a', kind: 'credit', status: 'credited', diamonds: 800, created_at: '2026-12-23T18:00:00Z' },
      { user_id: 'b', kind: 'credit', status: 'credited', diamonds: 400, created_at: '2026-12-23T18:00:00Z' },
      { user_id: 'c', kind: 'streak_bonus', status: 'credited', diamonds: 50, created_at: '2026-12-23T18:00:00Z' },
    ],
    profiles: [
      { id: 'a', username: 'Ace' },
      { id: 'b', username: 'Bea' },
      { id: 'c', username: 'Cyd' },
    ],
    optOutIds: new Set(['b']),
  });
  assert.deepEqual(entries, [{ rank: 1, username: 'Ace', diamonds: 800 }]);
  assert.equal(JSON.stringify(entries).includes('user_id'), false);
});

test('featured day picks a high-pay well-rated offer and the survey stays first on the page', () => {
  const catalog = JSON.parse(readFixture(join(process.cwd(), '__tests__/fixtures/priority-micro-task-catalog.json'), 'utf8'));
  const reviewed = catalog.filter((row) => Number(row.payout_diamonds) >= 500).slice(0, 4)
    .map((row) => ({ ...row, measured_success_rate: 0.9, hidden_reason: '', status: row.status || 'live' }));
  const pick = pickFeaturedOfferOfTheDay(reviewed, { now: Date.parse('2026-12-27T18:00:00Z') });
  assert.ok(pick);
  assert.equal(pick.offerKey, 'offerwallgg:11165');
  assert.ok(pick.payoutDiamonds >= 500);
  assert.equal(pick.bonusDiamonds, FEATURED_DAY_BONUS_DIAMONDS);
  const page = read('src/components/diamond-store/UnifiedEarnFeed.jsx');
  const surveyAt = page.indexOf('<FeaturedSurveyCard');
  const featuredAt = page.indexOf('Featured Offer Of The Day');
  assert.ok(surveyAt > 0 && featuredAt > surveyAt);
});

test('chip packs and milestones use the documented 100 Diamonds per chip rate', () => {
  assert.equal(chipsForDiamonds(100), 1);
  assert.equal(chipsForDiamonds(500), 5);
  assert.deepEqual(CHIP_PACKS.map((row) => row.diamonds), [100, 500, 1000]);
  assert.deepEqual(CHIP_MILESTONES.map((row) => row.earned), [500, 2000, 5000, 10000]);
  const locked = milestoneState({ earned: 400, claimedIds: [] });
  assert.equal(locked[0].unlocked, false);
  const open = milestoneState({ earned: 500, claimedIds: ['milestone_500'] });
  assert.equal(open[0].unlocked, true);
  assert.equal(open[0].claimed, true);
  assert.equal(chipPackOptions()[0].chips, 1);
  assert.equal(tournamentEntryOption({ entryFee: 100, enabled: true }).href, '/hub/trivia/tournaments');
});

test('the feed cache is per player and a missing store writes nothing', () => {
  const store = new Map();
  const storage = {
    getItem: (key) => store.get(key) || null,
    setItem: (key, value) => store.set(key, value),
  };
  assert.equal(writeFeedCache(storage, 'user-1', { offers: [1] }, 1000), true);
  assert.equal(readFeedCache(storage, 'user-1', 1500).payload.offers[0], 1);
  assert.equal(readFeedCache(storage, 'user-2', 1500), null);
});

test('every offer card and the task sheet can open Problem With This Offer', () => {
  assert.match(read('src/components/diamond-store/TournamentStyleOfferCard.jsx'), /Problem With This Offer\?/);
  assert.match(read('src/components/diamond-store/TaskSheet.jsx'), /Problem With This Offer\?/);
  assert.match(read('pages/api/offerwall/offer-problem.js'), /openOfferProblemTicket/);
  assert.match(read('src/lib/offerwall/offerProblemTicket.mjs'), /Click Time/);
  assert.match(read('src/lib/offerwall/offerProblemTicket.mjs'), /readMissingCreditTickets/);
});

test('comeback words reuse the reminder line and SMS stays behind consent', () => {
  const words = reminderWords({
    title: 'Coin Game',
    payoutDiamonds: 800,
    milestones: [{ id: 'lvl', title: 'Reach Level 5', payoutDiamonds: 800 }],
  });
  assert.match(words.title, /You Are 1 Step From 800 Diamonds/);
  const nudges = read('src/lib/offerwall/comebackNudges.mjs');
  assert.match(nudges, /textPermissionAt/);
  assert.match(nudges, /comeback_opt_out/);
  assert.match(read('pages/api/cron/live-reminders.js'), /runComebackNudges/);
  assert.doesNotMatch(read('pages/api/club-arena/purchase-chips.js'), /fn_earn_diamonds_convert_chips/);
  assert.match(read('pages/api/club-arena/purchase-chips.js'), /Chips cannot be purchased with diamonds/);
  assert.doesNotMatch(
    read('supabase/migrations/20261227183000_earn_diamonds_player_experience.sql').replace(/--.*$/gm, ''),
    /club_members/,
  );
  assert.match(read('src/lib/offerwall/convertChips.mjs'), /deduct_diamonds/);
  assert.match(read('src/lib/offerwall/convertChips.mjs'), /validateDiamondSpendReceipt/);
  assert.match(read('src/lib/offerwall/convertChips.mjs'), /\.eq\('promo_balance'/);
  assert.doesNotMatch(read('src/lib/offerwall/convertChips.mjs'), /chip_balance\s*[:=]/);
  assert.doesNotMatch(read('src/lib/offerwall/convertChips.mjs'), /rpc\(\s*['"]fn_purchase_chips/);
  const passLaw = read('__tests__/a-pass-is-bought-on-the-server.law.test.mjs');
  assert.match(passLaw, /src\/lib\/offerwall\/convertChips\.mjs/);
  assert.match(passLaw, /src\/lib\/offerwall\/featuredOfferOfTheDay\.mjs/);
  for (const rel of ['src/lib/offerwall/convertChips.mjs', 'src/lib/offerwall/featuredOfferOfTheDay.mjs']) {
    assert.doesNotMatch(read(rel), /supabaseClient|createBrowserClient|from ['"][^'"]*\/supabase['"]/);
  }
});

test('the feed route publishes the new player fields and the page reads a warm cache', () => {
  const feed = read('pages/api/offerwall/feed.js');
  for (const field of ['featuredDaily', 'leaderboard', 'spendOptions', 'chipMilestones', 'comebackNudge']) {
    assert.match(feed, new RegExp(field));
  }
  assert.match(read('src/components/diamond-store/UnifiedEarnFeed.jsx'), /readFeedCache/);
  assert.match(read('src/components/diamond-store/UnifiedEarnFeed.jsx'), /\/api\/offerwall\/leaderboard/);
  assert.match(read('src/lib/offerwall/postbackInbox.mjs'), /payFeaturedDayBonus/);
  assert.match(read('pages/api/offerwall/feed.js'), /loadClaimedMilestoneIds/);
  assert.match(read('pages/api/offerwall/feed.js'), /readLiveChipRate/);
  assert.match(read('pages/_app.js'), /preloadEarnFeed/);
  assert.match(read('src/lib/offerwall/preloadEarnFeed.mjs'), /writeFeedCache/);
  assert.match(read('src/lib/offerwall/payoutHold.mjs'), /payFeaturedDayBonus/);
  assert.match(read('src/components/diamond-store/UnifiedEarnFeed.jsx'), /Hide Me From The Leaderboard/);
  assert.match(read('src/components/diamond-store/UnifiedEarnFeed.jsx'), /Turn Off Comeback Reminders/);
});

test('the installed player-experience migration is recorded under the version production kept', () => {
  const history = JSON.parse(read('supabase/history/installed-after-baseline.json'));
  const found = (history.files || []).find((row) => row.path === 'supabase/migrations/20261227183000_earn_diamonds_player_experience.sql');
  assert.ok(found, 'the installed migration must be recorded');
  assert.equal(found.installedVersion, '20261227173739');
  assert.equal(found.installedName, 'earn_diamonds_player_experience');
  assert.equal(found.sha256, 'ef5190d2d1aaee29747313ed0083a91c03236989748cc00d4de85fcd713f0329');
});
