/**
 * WHERE A SIGNED-IN PERSON IS, FOR THEIR CLUB'S PLAYER MANAGEMENT (Dan,
 * 2026-12-31): "for the guys that are just online ... where they are at, like
 * what World Hub page are they on".
 *
 * The World Hub says which page it is showing through
 * fn_report_presence_location(area, page), the same writer Club Arena's
 * heartbeat uses (Club Arena migration 20261231191743). The area is one of a
 * fixed list and the page is a short plain label chosen here from the route,
 * so nothing a person typed and no address is ever sent, stored or shown. A
 * device with Messenger Active Status off says nothing.
 *
 * Since the second version (same day) a report also carries a DETAIL, the
 * kind of thing inside the page ("1v1 Match", "ICM Calculator"), again from a
 * fixed table keyed by the route and never from a dynamic segment; whether the
 * person has gone IDLE (no input for IDLE_AFTER_MS); and only the window the
 * person is looking at reports (FOCUS_KEY, shared with Club Arena on the same
 * origin). The first version let every visible window report, so two windows
 * side by side overwrote each other and the strip flipped between two pages.
 *
 * Who may read it is decided by Club Arena's reader, ca_club_online_locations:
 * the club's owner of record the whole club, everyone else their own downline.
 */

/** Said again at most this often while nothing has changed. */
export const LOCATION_RESEND_MS = 110_000;

/** No pointer, key, touch or scroll for this long reads as idle. */
export const IDLE_AFTER_MS = 180_000;

/**
 * Which window of this browser reports. localStorage, same origin, so Club
 * Arena and the World Hub share it: `{ id: <random per-window id>, at: <ms> }`.
 * A window reports only when the id is its own or the record is older than
 * FOCUS_STALE_MS.
 */
export const FOCUS_KEY = 'sp-presence-location-focus';
export const FOCUS_STALE_MS = 300_000;

/** The labels the database accepts (fn_report_presence_location). */
export const PAGE_LABEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 &.+-]{0,39}$/;
export const DETAIL_LABEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 &.+-]{0,47}$/;

/** PostgREST: no function with that name and those arguments. */
export const FUNCTION_NOT_FOUND = 'PGRST202';

const WORLD_HUB = 'World Hub';
const POKER_ARENA = 'Poker Arena';
const COMMANDER = 'Club Commander';

/** First match wins. [pattern, area, page]. */
export const PAGES = [
  // /commander/* is the staff app, served by its own deployment; this row is
  // only reached if one of its addresses is ever drawn by the World Hub.
  [/^\/(commander|hub\/commander)(\/|$)/, COMMANDER, 'Club Commander'],
  [/^\/hub\/trivia(\/|$)/, WORLD_HUB, 'Trivia'],
  [/^\/hub\/(messenger|notifications)(\/|$)/, WORLD_HUB, 'Messenger'],
  [/^\/hub\/(social-media|social-pages|post|saved-posts|pages|friends|user|profile|profile-edit)(\/|$)/, WORLD_HUB, 'Social'],
  [/^\/hub\/(reels|lives|live|video-library)(\/|$)/, WORLD_HUB, 'Video'],
  [/^\/hub\/(news|article|magazine|wire)(\/|$)/, WORLD_HUB, 'News'],
  [/^\/hub\/(poker-academy|training\/academy)(\/|$)/, POKER_ARENA, 'Poker Academy'],
  [/^\/hub\/(poker-arena|training|gto-trainer|preflop-charts|poker-tools|memory-games|poker)(\/|$)/, POKER_ARENA, 'Training'],
  [/^\/hub\/(diamond-store|marketplace|merch-store|club-shop)(\/|$)/, WORLD_HUB, 'Diamond Store'],
  [/^\/hub\/vip-membership(\/|$)/, WORLD_HUB, 'VIP'],
  [/^\/hub\/(smarter-rewards|daily-rewards|new-player-rewards|promotions|invite)(\/|$)/, WORLD_HUB, 'Rewards'],
  [/^\/hub\/(poker-near-me|near-you|my-venues|venues|take-a-seat|my-poker-nights)(\/|$)/, WORLD_HUB, 'Poker Near Me'],
  [/^\/hub\/(home-games)(\/|$)/, WORLD_HUB, 'Home Games'],
  [/^\/hub\/(tournaments|tours|series|poker-series|poker-tours|daily-tournaments|my-tournaments|events-calendar|weekly-games)(\/|$)/, WORLD_HUB, 'Tournaments'],
  [/^\/hub\/(bankroll|bankroll-manager|session-history|hand-history|toke-tracker)(\/|$)/, WORLD_HUB, 'Bankroll'],
  [/^\/hub\/leaderboards(\/|$)/, WORLD_HUB, 'Leaderboards'],
  [/^\/hub\/personal-assistant(\/|$)/, WORLD_HUB, 'Personal Assistant'],
  [/^\/hub\/(settings|avatars|email-preferences)(\/|$)/, WORLD_HUB, 'Settings'],
  [/^\/hub\/help(\/|$)/, WORLD_HUB, 'Help'],
];

/** Rows for the static pages directly under one folder. */
const under = (base, labels) => Object.entries(labels).map(([slug, label]) => [`${base}/${slug}`, label]);

/**
 * The kind of thing inside a page. [route, label, exact]. A route is a real
 * static address under pages/ (the law test opens each one); it matches the
 * address itself and, unless `exact`, everything beneath it, so whatever
 * follows (a name, an id, a slug) picks nothing and is never part of a label.
 * First match wins.
 */
export const DETAILS = [
  // Trivia
  ['/hub/trivia/pvp', '1v1 Match'],
  ['/hub/trivia/tournaments', 'Tournament'],
  ['/hub/trivia/quiz', 'Quiz'],
  ['/hub/trivia/group-quiz', 'Group Quiz'],
  ['/hub/trivia/survival', 'Survival'],
  ['/hub/trivia/survival-game', 'Survival'],
  ['/hub/trivia/time-attack', 'Time Attack'],
  ['/hub/trivia/endless', 'Endless'],
  ['/hub/trivia/study', 'Study'],
  ['/hub/trivia/cash', 'Cash Game Trivia'],
  ['/hub/trivia/mtt', 'MTT Trivia'],
  ['/hub/trivia/gto', 'GTO Trivia'],
  ['/hub/trivia/icm', 'ICM Trivia'],
  ['/hub/trivia/mixed', 'Mixed Trivia'],
  ['/hub/trivia/leaderboard', 'Leaderboard'],
  ['/hub/trivia/achievements', 'Achievements'],
  ['/hub/trivia/stats', 'Stats'],
  ['/hub/trivia/settings', 'Settings'],
  // Messenger
  ['/hub/messenger/requests', 'Message Requests'],
  ['/hub/messenger/blocked', 'Blocked Users'],
  ['/hub/messenger', 'Inbox', true],
  ['/hub/notifications', 'Notifications'],
  // Social
  ['/hub/social-media/compose', 'Compose'],
  ['/hub/social-media', 'Feed', true],
  ['/hub/social-pages', 'Pages'],
  ['/hub/pages', 'Pages'],
  ['/hub/post', 'Post'],
  ['/hub/saved-posts', 'Saved Posts'],
  ['/hub/friends', 'Friends'],
  ['/hub/user', 'Profile'],
  ['/hub/profile', 'Profile'],
  ['/hub/profile-edit', 'Profile'],
  // Video
  ['/hub/reels', 'Reels'],
  ['/hub/lives', 'Lives'],
  ['/hub/live', 'Lives'],
  ['/hub/video-library', 'Video Library'],
  // News
  ['/hub/magazine', 'Magazine'],
  ['/hub/wire', 'Wire'],
  ['/hub/article', 'Article'],
  ['/hub/news/sources', 'Sources'],
  ['/hub/news/archive', 'Archive'],
  // Poker Academy
  ['/hub/poker-academy/lessons', 'Lessons'],
  ['/hub/poker-academy/lingo', 'Poker Lingo'],
  ['/hub/poker-academy/placement-test', 'Placement Test'],
  ['/hub/poker-academy/play-within-your-limits', 'Play Within Your Limits'],
  ['/hub/training/academy/exam', 'Exam'],
  ['/hub/training/academy/course-2/exam', 'Exam'],
  ['/hub/training/academy/course-2', 'Course 2'],
  ['/hub/training/academy/duel', 'Duel'],
  ['/hub/training/academy/certificate', 'Certificate'],
  ['/hub/training/academy/verify', 'Certificate'],
  ['/hub/training/academy/felt-lab', 'Felt Lab'],
  ['/hub/training/academy/study-group', 'Study Group'],
  ['/hub/training/academy/first-session-card', 'First Session Card'],
  // Training
  ['/hub/gto-trainer', 'GTO Trainer'],
  ['/hub/preflop-charts', 'Preflop Charts'],
  ['/hub/memory-games', 'Memory Games'],
  ['/hub/poker-tools', 'Poker Tools'],
  ['/hub/poker/table', 'Poker Table'],
  ['/hub/poker/lobby', 'Poker Lobby'],
  ['/hub/training/play', 'Training Game'],
  ['/hub/training/arena', 'Training Game'],
  ['/hub/training/drills', 'Drill'],
  ['/hub/training/clinic', 'Clinic'],
  ['/hub/training/category', 'Category'],
  ['/hub/training/tournament', 'Tournament'],
  ...under('/hub/training', {
    achievements: 'Achievements',
    aggregate: 'Aggregate',
    analyzer: 'Analyzer',
    autopilot: 'Autopilot',
    'bankroll-coach': 'Bankroll Coach',
    'blind-defense': 'Blind Defense',
    'bluff-catcher': 'Bluff Catcher',
    'bounty-trainer': 'Bounty Trainer',
    challenges: 'Challenges',
    'coach-mode': 'Coach Mode',
    'community-leaderboard': 'Community Leaderboard',
    'custom-rake': 'Custom Rake',
    'custom-solve': 'Custom Solve',
    'daily-challenge': 'Daily Challenge',
    'daily-goals': 'Daily Goals',
    diagnostic: 'Diagnostic',
    'drill-builder': 'Drill Builder',
    'equity-calculator': 'Equity Calculator',
    'ev-heatmap': 'EV Heatmap',
    'ev-trainer': 'EV Trainer',
    'famous-finals': 'Famous Finals',
    'final-table-sim': 'Final Table Sim',
    flashcards: 'Flashcards',
    'focus-timer': 'Focus Timer',
    'frequency-locking': 'Frequency Locking',
    glossary: 'Glossary',
    'gto-news': 'GTO News',
    'gto-preloader': 'GTO Preloader',
    'gto-reports': 'GTO Reports',
    'gto-scorecard': 'GTO Scorecard',
    'gto-vs-exploitative': 'GTO Vs Exploitative',
    'hand-comparison': 'Hand Comparison',
    'hand-history-upload': 'Hand History Upload',
    'hand-lab': 'Hand Lab',
    'icm-calculator': 'ICM Calculator',
    'icm-final-table': 'ICM Final Table',
    'icm-simulator': 'ICM Simulator',
    jarvis: 'Jarvis',
    leaderboard: 'Leaderboard',
    'live-hud-sync': 'Live HUD Sync',
    'mental-journal': 'Mental Journal',
    milestones: 'Milestones',
    'mixed-strategy-lab': 'Mixed Strategy Lab',
    'multi-table': 'Multi Table',
    'multiway-postflop': 'Multiway Postflop',
    'multiway-preflop': 'Multiway Preflop',
    'my-playbook': 'My Playbook',
    nodelocking: 'Nodelocking',
    'performance-heatmap': 'Performance Heatmap',
    'play-mode': 'Play Mode',
    'player-profiles': 'Player Profiles',
    'position-mastery': 'Position Mastery',
    'pot-geometry': 'Pot Geometry',
    'preflop-advisor': 'Preflop Advisor',
    'preflop-charts': 'Preflop Charts',
    progress: 'Progress',
    'pvp-lobby': 'PvP Lobby',
    'qre-explorer': 'QRE Explorer',
    'quick-warmup': 'Quick Warmup',
    'quiz-builder': 'Quiz Builder',
    'quiz-gauntlet': 'Quiz Gauntlet',
    'rake-solutions': 'Rake Solutions',
    'range-advisor': 'Range Advisor',
    'range-builder': 'Range Builder',
    'range-explorer': 'Range Explorer',
    'replay-theater': 'Replay Theater',
    reports: 'Reports',
    'risk-analyzer': 'Risk Analyzer',
    'scenario-demo': 'Scenario Demo',
    'session-dashboard': 'Session Dashboard',
    'session-notes': 'Session Notes',
    'session-warmup': 'Session Warmup',
    'short-deck-trainer': 'Short Deck Trainer',
    'skill-tree': 'Skill Tree',
    solutions: 'Solutions',
    'spot-lab': 'Spot Lab',
    'spot-trainer': 'Spot Trainer',
    'spr-trainer': 'SPR Trainer',
    streaks: 'Streaks',
    'study-group-finder': 'Study Group Finder',
    'study-group': 'Study Group',
    'study-plan': 'Study Plan',
    'table-wizard': 'Table Wizard',
    'three-way-postflop': 'Three Way Postflop',
    'tilt-guard': 'Tilt Guard',
    'tournament-prep': 'Tournament Prep',
    tournaments: 'Tournaments',
    'training-calendar': 'Training Calendar',
    'training-feed': 'Training Feed',
    'villain-range': 'Villain Range',
    'weakness-scanner': 'Weakness Scanner',
  }),
  // Diamond Store
  ['/hub/marketplace', 'Marketplace'],
  ['/hub/merch-store', 'Merch Store'],
  ['/hub/club-shop', 'Club Shop'],
  // Rewards
  ['/hub/smarter-rewards', 'Smarter Rewards'],
  ['/hub/daily-rewards', 'Daily Rewards'],
  ['/hub/new-player-rewards', 'New Player Rewards'],
  ['/hub/promotions', 'Promotions'],
  ['/hub/invite', 'Invite'],
  // Poker Near Me
  ['/hub/poker-near-me/compare', 'Compare Venues'],
  ['/hub/poker-near-me/claim-venue', 'Claim Venue'],
  ['/hub/poker-near-me/lobby', 'Lobby'],
  ['/hub/near-you', 'Near You'],
  ['/hub/my-venues', 'My Venues'],
  ['/hub/venues', 'Venue'],
  ['/hub/take-a-seat', 'Take A Seat'],
  ['/hub/my-poker-nights', 'My Poker Nights'],
  // Home Games
  ['/hub/home-games/host-guide', 'Host Guide'],
  ['/hub/home-games/near-me', 'Near Me'],
  // Tournaments
  ['/hub/tournaments/this-weekend', 'This Weekend'],
  ['/hub/series', 'Series'],
  ['/hub/poker-series', 'Series'],
  ['/hub/tours', 'Tours'],
  ['/hub/poker-tours', 'Tours'],
  ['/hub/daily-tournaments', 'Daily Tournaments'],
  ['/hub/my-tournaments', 'My Tournaments'],
  ['/hub/events-calendar', 'Events Calendar'],
  ['/hub/weekly-games', 'Weekly Games'],
  // Bankroll
  ['/hub/bankroll-manager', 'Bankroll Manager'],
  ['/hub/session-history', 'Session History'],
  ['/hub/hand-history', 'Hand History'],
  ['/hub/toke-tracker', 'Toke Tracker'],
  // Personal Assistant
  ['/hub/personal-assistant/leaks', 'Leaks'],
  ['/hub/personal-assistant/review', 'Review'],
  ['/hub/personal-assistant/sandbox', 'Sandbox'],
  // Settings
  ['/hub/settings/notifications', 'Notifications'],
  ['/hub/avatars', 'Avatars'],
  ['/hub/email-preferences', 'Email Preferences'],
  // Club Commander, the player pages this repository serves
  ...under('/hub/commander', {
    'check-in': 'Check In',
    waitlist: 'Waitlist',
    tournaments: 'Tournaments',
    tournament: 'Tournaments',
    'tournament-hub': 'Tournaments',
    leagues: 'Leagues',
    squads: 'Squads',
    rewards: 'Rewards',
    leaderboard: 'Leaderboard',
    'home-games': 'Home Games',
    'hand-history': 'Hand History',
    history: 'History',
    profile: 'Profile',
    venues: 'Venues',
    venue: 'Venues',
    notifications: 'Notifications',
    services: 'Services',
    'tax-center': 'Tax Center',
    'player-card': 'Player Card',
    'rate-table': 'Rate Table',
    'responsible-gaming': 'Responsible Gaming',
    'vip-rsvp': 'VIP RSVP',
    faq: 'FAQ',
  }),
];

function detailOf(path) {
  for (const [route, label, exact] of DETAILS) {
    if (path === route || (!exact && path.startsWith(`${route}/`))) return label;
  }
  return null;
}

/** The area, plain page label and kind-of-thing label of a World Hub route. */
export function hubLocation(pathname) {
  const raw = typeof pathname === 'string' ? pathname.split(/[?#]/)[0] : '';
  const withSlash = raw.startsWith('/') ? raw : `/${raw}`;
  const path = withSlash.length > 1 ? withSlash.replace(/\/+$/, '') : withSlash;
  const detail = detailOf(path);
  for (const [pattern, area, page] of PAGES) if (pattern.test(path)) return { area, page, detail };
  return { area: WORLD_HUB, page: 'Home', detail: null };
}

/** True once there has been no input for IDLE_AFTER_MS. */
export function isIdle(lastInputAt, now, idleAfterMs = IDLE_AFTER_MS) {
  return Number.isFinite(lastInputAt) && Number.isFinite(now) && now - lastInputAt >= idleAfterMs;
}

/** The stored focus record, or null when there is none that can be read. */
export function readFocus(storage) {
  try {
    const record = JSON.parse(storage?.getItem?.(FOCUS_KEY) || 'null');
    if (record && typeof record.id === 'string' && Number.isFinite(record.at)) return { id: record.id, at: record.at };
  } catch {
    // Blocked or damaged storage reads as no record.
  }
  return null;
}

/** This window says it is the one being looked at. `at` 0 gives the claim up. */
export function writeFocus(storage, windowId, at) {
  try {
    storage?.setItem?.(FOCUS_KEY, JSON.stringify({ id: windowId, at }));
    return true;
  } catch {
    return false;
  }
}

/**
 * May this window report? Yes when the record is its own or older than
 * FOCUS_STALE_MS. No record at all (a first visit, storage blocked) is also
 * yes: one window must never be silenced by a browser that keeps nothing.
 */
export function windowMayReport(record, windowId, now) {
  if (!record) return true;
  if (record.id === windowId) return true;
  return now - record.at > FOCUS_STALE_MS;
}

/**
 * Sends one report through `call(args)`, which runs
 * fn_report_presence_location and resolves to `{ error }` the way a Supabase
 * call does. The detail and idle arguments are sent only when they say
 * something, so the two-argument writer production had before the
 * five-argument one keeps working; if the database still answers "function
 * not found" the report is said ONCE more with the area and page alone, and
 * this session uses that short form from then on.
 */
export function createLocationSender(call) {
  let shortFormOnly = false;
  return async function send(area, page, detail = null, idle = false) {
    const short = { p_area: area, p_page: page };
    const args = { ...short };
    if (!shortFormOnly) {
      if (detail) args.p_detail = detail;
      if (idle) args.p_idle = true;
    }
    const result = await call(args);
    const extended = Object.keys(args).length > 2;
    if (extended && result?.error?.code === FUNCTION_NOT_FOUND) {
      shortFormOnly = true;
      return call(short);
    }
    return result;
  };
}

/**
 * A reporter that says a place once, again when the page, the detail or the
 * idle state changes, and otherwise at most once every LOCATION_RESEND_MS.
 * `send(area, page, detail, idle)` resolves to `{ error }`; a report that did
 * not land is said again on the next call. Says nothing with Active Status
 * off, and nothing from a window `mayReport()` refuses.
 */
export function createLocationReporter({
  send,
  activeStatus = () => true,
  mayReport = () => true,
  now = () => Date.now(),
}) {
  let last = null;
  return async function report(userId, pathname, { idle = false } = {}) {
    if (!userId || !activeStatus() || !mayReport()) return false;
    const { area, page, detail } = hubLocation(pathname);
    const isIdleNow = idle === true;
    const at = now();
    if (
      last &&
      last.userId === userId &&
      last.area === area &&
      last.page === page &&
      last.detail === detail &&
      last.idle === isIdleNow &&
      at - last.at < LOCATION_RESEND_MS
    )
      return false;
    const previous = last;
    last = { userId, area, page, detail, idle: isIdleNow, at };
    try {
      const result = await send(area, page, detail, isIdleNow);
      if (result?.error) throw result.error;
      return true;
    } catch {
      // Decorative: a missed report only leaves the person reading "Online".
      last = previous;
      return false;
    }
  };
}
