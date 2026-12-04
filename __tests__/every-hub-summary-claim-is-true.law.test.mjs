/**
 * EVERY HUB SUMMARY CLAIM IS TRUE (2026-11-28).
 *
 * The hub summaries (src/components/seo/HubPageSummary.js and its twin
 * src/lib/seo/hubPageSummariesData.js) are the words a crawler and an AI
 * engine read about a page. PR #3333 found five claims in the Poker Odds
 * Calculator entry that the calculator could not back. A sweep of every
 * other entry against the code of the page it describes found many more:
 * features that do not exist (Jarvis chat, cash game alerts, venue compare
 * in Discovery Tools, league qualification, a home game seating chart),
 * paused systems described as running (training challenges and training
 * tournament registration), a news feed called hourly that is gathered
 * every two to four hours, counts that were wrong (glossary terms, angle
 * shots, comparison reports), a hardcoded weekly tournament count, numbers
 * no page computes (SB VPIP splits, a 10,000,000 hand corpus), and paid
 * features presented as free (Bankroll Manager variance, trips and exports;
 * the preflop range browser beyond raise first in; Autopilot; Lives chat).
 *
 * Each phrase below was removed because the code says otherwise. This law
 * keeps them out of both copies, and pins the paywall disclosures and the
 * live tournament count helper that replaced them.
 *
 * Reads source files; runs in the Build Safety Gate with no install.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HUB_PAGE_SUMMARIES } from '../src/lib/seo/hubPageSummariesData.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COPIES = ['src/components/seo/HubPageSummary.js', 'src/lib/seo/hubPageSummariesData.js'];
const SOURCES = COPIES.map((rel) => [rel, fs.readFileSync(path.join(ROOT, rel), 'utf8')]);

/** Phrase removed -> what the code actually does. */
const REMOVED = [
  [/Read Your Win Rate, Hourly, Variance/, 'Bankroll variance, win rate and hourly analytics are VIP or day pass only'],
  [/Bankroll With Exports/, 'Bankroll exports are refused without bankroll_pro access'],
  [/All Fifteen Free Smarter/, 'Several verticals have paid tiers'],
  [/First-Party Benchmark Studies On Live Rake, Solver EV And Field Sizes/, 'Research pages are computed math, tax rules and dated directory reads'],
  [/Free Poker Quiz Games/, 'Trivia challenge modes cost diamonds to enter'],
  [/Gathered Hourly|Hourly Live Tournament Headlines|From The Poker World, Hourly|Published Sources, Hourly/, 'The news scrapers run every two and four hours'],
  [/Curated Rather Than Scraped|Jarvis Adds Tactical Analysis/, 'Video Library ingests channel feeds; no Jarvis analysis is mounted there'],
  [/And 71 More|Seventy Four Terms/, 'The glossary count is not 74'],
  [/Shows What Is Actually Running|What Is Running Right Now, Room By Room|What Is Running Right Now Without Waiting/, 'Running table counts are unavailable without qualified observations'],
  [/Compare Two Venues Side By Side|Game Trends And Peak Hours/, 'Discovery Tools have no venue compare; peak hours are VIP and need observed history'],
  [/A Cash Game Running At Your Stakes/, 'Alerts match published tournaments only'],
  [/Filtered By Distance|Buy In, Guarantee And Distance/, 'Daily tournaments filter by day, game, buy in and guarantee'],
  [/A Home Game You Have Asked To Join/, 'Saved Places holds rooms, tours and series'],
  [/Qualification Rules For A Final|Final Table Qualification/, 'Leagues show standings, points and a scoring table only'],
  [/A Seating Chart, A Waitlist/, 'Commander home games have RSVP seats, a waitlist and invites'],
  [/Hole Cards On A Delay|With The Chat Beside It/, 'Lives chat needs a Lives day pass or VIP'],
  [/Training Accuracy, Trivia Runs, Preflop Practice, Arena Results|Six Modes, One Question Bank|Who Is Ahead Across Every Game On The Platform/, 'The leaderboards rank check ins, reviews and posts'],
  [/Diamond Drops, Free Entry Windows/, 'Promotions lists venue, tour and series offers'],
  [/How Often It Checks|When It Last Succeeded/, 'News Sources shows the latest headline per outlet and a hide switch'],
  [/Drawn From The Spots You Have Been Getting Wrong/, 'Challenge tracking and rewards are paused'],
  [/Ask It Why A Fold Was Wrong|Ask Natural-Language Questions|Ask Why A Line Was Wrong|Solver-Grade Second Opinion/, 'No Jarvis chat is mounted on any page'],
  [/With The Ranges Shown/, 'Hand History Upload replays the action, not ranges'],
  [/Defending Ranges By Position And Stack Depth, With The Frequencies And The Reasoning/, 'Solutions browses audited PioSOLVER flop solutions'],
  [/Retired Approximate Heuristic Hand Grading|Scenario Analysis Evidence Gate|Scenario Evidence Gate/, 'The sandbox route is the Virtual Sandbox scenario lab'],
  [/Caches Core Training Tools For Offline|Airplane And Offline Study|Full Offline Support|Uninterrupted In Airplane Mode/, 'The preloader covers a short connection loss; grading waits for the server'],
  [/Adaptive Difficulty Scaling/, 'Autopilot runs at one fixed difficulty'],
  [/River Bluff Catching, And Independent Chip Model Pressure/, 'Coach Mode has six lessons, none on ICM'],
  [/Daily, Weekly, Monthly, And All-Time/, 'The community leaderboard has weekly and all time windows'],
  [/No-Flop-No-Drop|Which Games Remain Beatable|BB\/100 Rake/, 'The rake estimator reports rake per pot, hour and month in big blinds'],
  [/From Ten To Two Hundred Big Blinds/, 'Custom solve offers 20 to 200 big blinds'],
  [/To Earn Accuracy Points/, 'The daily challenge has a streak and history, no points'],
  [/Pot Types, And Question Counts/, 'The drill builder has no pot type filter and a fixed question count'],
  [/Catalogs Historic Championship Final Table Concepts/, 'Famous Finals is an ungraded navigation archive'],
  [/Even-Chop Versus ICM-Chop|ICM Chop Numbers|Chop Negotiations|Deal-Making Math|Pay-Jump And Deal Decisions/, 'Final Table Sim is a training game with no deal calculator'],
  [/Push-Fold Thresholds Across Money Bubbles/, 'The ICM simulator computes prize equity from stacks and payouts'],
  [/Pair Timed Intervals With Pre-Session Warmups/, 'The focus timer is standalone'],
  [/Nut Advantage, Playability, And Postflop Realization/, 'Hand comparison reports equity, wins and chops'],
  [/Texture Classifications, Draw Density|10,000-Iteration Monte Carlo Board/, 'Hand Lab is hand versus hand equity'],
  [/Optimal Cold-Calling, Squeezing/, 'Multiway preflop sets are authored teaching references'],
  [/Facing Open, Three-Bet, And Four-Bet/, 'The browser has RFI, versus 3-bet and BB defense only'],
  [/Sharp Nash Equilibrium Mixed Strategies/, 'The QRE page is a toy model with no Nash output'],
  [/Ten-Hand Calibration Sprint|Ten-Hand Tactical Speed Drill|10 Solved Hands/, 'Quick Warmup is a five minute clock, not ten hands'],
  [/Paint Raise, Call, Three-Bet, And Fold Frequencies/, 'The range builder builds one RFI range'],
  [/Downswing Probability Tables|Spin-And-Gos, And Large-Field Tournaments/, 'The risk analyzer reports risk of ruin from 1,000 careers'],
  [/Generates A Readiness Score So You Never Start/, 'The session warmup protocol logs completion, no score'],
  [/Rule-Of-Three-And-Six|Ante-Only Preflop Jamming Ranges/, 'Short deck trainer is rules questions and hand versus hand equity'],
  [/Turn Barrel Geometry|Matched To Each Skill Tree Branch/, 'Skill tree branches are Preflop, Postflop, Advanced Theory and GTO Mastery'],
  [/Exchange Custom Quiz Packs, And Hold Weekly Accountability/, 'The study group finder lists, filters, joins and creates groups'],
  [/Enforce Automatic Stop-Loss Cooldown Rules|Revenge Tilt, Entitlement Tilt/, 'Tilt Guard reads training accuracy and offers exercises'],
  [/Late-Registration Cutoffs To Classify/, 'Tournament prep shows stack depth, M-ratio and level projections'],
  [/Follow Top Performers/, 'The training feed filters activity by kind'],
  [/Filter By Table Seat, Action Type/, 'The weakness scanner filters by time window'],
  [/Resort Fees/, 'The trip planner has no resort fee input'],
  [/Printable Physical Time-Bank Cards|15-Second Preflop And 30-Second Postflop/, 'The shot clock has one primary timer of 15 to 45 seconds and no print'],
  [/Timed Seat Charge|100-Point Quantitative Scale/, 'The table scorer uses rake and cap, graded S to F'],
  [/Four-Bet Pots For Cash|Remaining Stack-To-Pot Ratio Compression/, 'The barrel calculator has single raised and 3-bet presets'],
  [/Top-Chest Hit Probability|Live Hypergeometric Draw Odds/, 'The bounty tracker tracks whether the top bounty remains'],
  [/1\.25x Short To 3\.80x/, 'No page computes that bubble factor range'],
  [/54\.0% \(26\.5% Limp|78\.5% \(52\.0% Limp|From 20BB To 100BB|20BB-100BB/, 'The BvB explorer covers 25, 50 and 100BB and states no VPIP splits'],
  [/Post-Session Decision Grading Journal|0 To 100 Diagnostic Score|3-Minute Checklist/, 'The warmup tool is a math drill, readiness score and cooldown audit'],
  [/Fisher-Yates|Minimum-Transfer Net Settlement|Two-Way Player SMS/, 'The home game director is a blind clock, prize pool and payout splitter'],
  [/Counterfactual Regret Minimization Equilibrium/, 'The myths page argues from combinatorics and EV math'],
  [/All 30 Comparison Reports/, 'There are more than 30 comparison pages'],
  [/Exact Driving Times/, 'Corridor drive times are approximate'],
  [/Omaha Hi-Lo \(Big O\)|Caps & Peak Days/, 'The by-game guides are PLO, bomb pots, daily NLH, jackpots, time collection and high stakes'],
  [/Eight Classic Table Angle Shots|8 Common Live Table Traps/, 'The security guide documents five angle shots'],
  [/10,000,000\+ CFR Simulated Hands/, 'No simulated hand corpus exists'],
  [/6 Master Quantitative Matrices|15 HUD Population Baselines|2026 Master Benchmark Tables/, 'The benchmarks page is one rake model and state tax comparison'],
  [/800\+ Recurring/, 'Weekly tournament counts come from WEEKLY_TOURNAMENT_LABEL'],
  [/15 Research Pages/, 'Research page counts are not hardcoded'],
  [/Training Is Free And Uses Play Credits Only/, 'Training levels above three need VIP or a day pass'],
];

test('the removed false summary claims stay out of both copies', () => {
  for (const [rel, src] of SOURCES) {
    for (const [phrase, truth] of REMOVED) {
      assert.doesNotMatch(src, phrase, `${rel} must not claim ${phrase}: ${truth}`);
    }
  }
});

test('paid features say they are paid', () => {
  const lead = (key) => String(HUB_PAGE_SUMMARIES[key]?.lead || '');
  const PAYWALLED = [
    'bankroll-manager', 'training', 'training-autopilot', 'training-preflop-charts',
    'training-final-table-sim', 'personal-assistant', 'personal-assistant-leaks',
    'lives', 'pnm-more', 'pnm-roadtrip',
  ];
  for (const key of PAYWALLED) {
    assert.ok(HUB_PAGE_SUMMARIES[key], `${key} entry exists`);
    assert.match(lead(key), /VIP Or A .*Day Pass/, `${key} must disclose the VIP or day pass requirement`);
  }
  assert.match(lead('bankroll-manager'), /Variance/);
  assert.match(lead('bankroll-manager'), /Need VIP/);
});

test('the weekly tournament count comes from the snapshot helper in both copies', () => {
  for (const [rel, src] of SOURCES) {
    assert.match(src, /import \{ WEEKLY_TOURNAMENT_LABEL \} from '[./]+(lib\/)?research\/tournamentDirectoryFacts\.mjs'/, `${rel} imports WEEKLY_TOURNAMENT_LABEL`);
    assert.match(src, /\$\{WEEKLY_TOURNAMENT_LABEL\} Listed Live Events/, `${rel} prints the helper`);
    assert.doesNotMatch(src, /\b\d{3,4}\+ (Weekly|Recurring|Listed Live)/, `${rel} hardcodes no tournament count`);
    assert.doesNotMatch(src, /\b\d{3}\+ (Listed )?(US )?(Cardrooms|Poker Rooms|Rooms|Venues)\b/, `${rel} hardcodes no room count`);
  }
});

test('the law reads real copy', () => {
  assert.ok(Object.keys(HUB_PAGE_SUMMARIES).length > 100, 'summary entries loaded');
  for (const [rel, src] of SOURCES) assert.ok(src.length > 50000, `${rel} read`);
  assert.ok(REMOVED.length > 50, 'phrases listed');
});

test('video library page SEO metadata and JSON-LD never claim unmounted AI tactical analysis and noindex filtered views', () => {
  const vl = fs.readFileSync(path.join(ROOT, 'pages/hub/video-library.js'), 'utf8');
  assert.doesNotMatch(vl, /AI Tactical Analysis|Jarvis Adds Tactical/i, 'pages/hub/video-library.js must not claim AI Tactical Analysis');
  assert.match(vl, /router\.query\.game\s*\|\|\s*router\.query\.stakes\s*\|\|\s*router\.query\.skill/, 'filtered query URLs must set noindex');
});
