/* ═══════════════════════════════════════════════════════════════════════════
   HUB VANGUARD — 13-ORB MANIFEST (FINAL ORDER)
   premium card registry with official names
   ═══════════════════════════════════════════════════════════════════════════ */

export interface OrbConfig {
  id: string;
  scale?: [number, number];
  color: string;
  label: string;
  gradient: [string, string]; // [top color, bottom color]
  icon?: string;
  description?: string;
  imageUrl?: string; // Full-frame 2:3 artwork; approved cards are 1024x1536
}

export const POKER_IQ_ORBS: OrbConfig[] = [
  {
    id: 'club-arena',
    color: '#38bdf8',
    label: 'Poker Arena',
    gradient: ['#7dd3fc', '#0369a1'],
    imageUrl: '/cards/poker-arena.webp?v=approved-v5-20261201',
    description: 'KINGS CLUB, DIAMOND ARENA AND YOUR JOINED CLUBS',
  },
  {
    id: 'bankroll-manager',
    color: '#1b5e3b',
    label: 'Bankroll Manager',
    gradient: ['#2e8b57', '#0b3d2e'],
    imageUrl: '/cards/bankroll-manager.webp?v=approved-v5-20261201',
    description: 'PROFESSIONAL TRACKING - MANAGE AND GROW YOUR POKER BANKROLL',
  },
  {
    id: 'preflop-charts',
    color: '#00ffff',
    label: 'Preflop Charts',
    gradient: ['#84ffff', '#00bcd4'],
    imageUrl: '/cards/preflop-charts.webp?v=approved-v5-20261201',
    description: 'MASTER GTO RANGES - TRAIN PREFLOP DECISIONS UNDER PRESSURE',
  },
  {
    id: 'poker-near-me',
    color: '#ffffff',
    label: 'Poker Near Me',
    gradient: ['#e0e0e0', '#9e9e9e'],
    imageUrl: '/cards/poker-near-me.webp?v=approved-v5-20261201',
    description: '680 VENUES  ALL TOURNAMENTS REAL TIME DATA',
  },
  {
    id: 'marketplace',
    color: '#bdd0e2',
    label: 'Marketplace',
    gradient: ['#f4f8ff', '#7f9bb3'],
    imageUrl: '/cards/marketplace.webp?v=approved-v5-20261201',
    description: 'PREMIUM POKER GEAR - CARDS, CHIPS, AND EXCLUSIVE MERCH',
  },
  {
    id: 'personal-assistant',
    color: '#0088ff',
    label: 'Personal Assistant',
    gradient: ['#64b5f6', '#1565c0'],
    imageUrl: '/cards/personal-assistant.webp?v=approved-v5-20261201',
    description: 'YOUR AI COACH - FINDS YOUR LEAKS AND LEVELS UP YOUR GAME',
  },
  {
    id: 'training',
    color: '#00ff66',
    label: 'Training',
    gradient: ['#69f0ae', '#00c853'],
    imageUrl: '/cards/training.webp?v=approved-v5-20261201',
    description: '100 GAMES TO MASTER - LEVEL UP YOUR POKER IQ ONE DRILL AT A TIME',
  },
  {
    id: 'poker-academy',
    color: '#86daff',
    label: 'Poker Academy',
    gradient: ['#087cfa', '#002b68'],
    imageUrl: '/cards/poker-academy.webp?v=graduate-black-chips-v1',
    description: 'ZERO TO HERO POKER COURSE - 100 LESSONS, 54 CLUB ARENA VIDEOS & LIVE PRACTICE',
  },
  {
    id: 'news',
    color: '#ff6600',
    label: 'News',
    gradient: ['#ff8c42', '#e55812'],
    imageUrl: '/cards/news.webp?v=approved-v5-20261201',
    description: 'BREAKING POKER NEWS - TOURNAMENTS, DRAMA, AND LEGEND STORIES',
  },
  {
    id: 'trivia',
    color: '#00ccff',
    label: 'Trivia',
    gradient: ['#4dd0e1', '#0097a7'],
    imageUrl: '/cards/trivia.webp?v=approved-v5-20261201',
    description: 'TEST YOUR KNOWLEDGE - POKER HISTORY, STRATEGY, AND FUN FACTS',
  },
  {
    id: 'social-media',
    color: '#ff4d4d',
    label: 'Social Media',
    gradient: ['#ff6b6b', '#c73d3d'],
    imageUrl: '/cards/social-media.webp?v=approved-v5-20261201',
    description: 'STAY CONNECTED TO THE POKER WORLD - SHARE YOUR WINS, FOLLOW YOUR HEROES',
  },
  {
    id: 'video-library',
    color: '#ff4444',
    label: 'Video Library',
    gradient: ['#ff6666', '#cc3333'],
    imageUrl: '/cards/video-library.webp?v=approved-v5-20261201',
    description: 'ENDLESS CONTENT - THOUSANDS OF HOURS OF CASH AND TOURNAMENT PLAY',
  },
  {
    id: 'poker-tools',
    color: '#1877F2',
    label: 'Odds Calculator',
    gradient: ['#4299E1', '#1A56DB'],
    imageUrl: '/cards/poker-tools.webp?v=approved-v5-20261201',
    description: "CALCULATE YOUR EDGE - INSTANT EQUITY FOR HOLD'EM, OMAHA, PLO5, PLO6",
  },
];

// Club Commander — only shown to users with a Commander account
export const COMMANDER_ORB: OrbConfig = {
  id: 'club-commander',
  color: '#cc0000',
  label: 'Club Commander',
  gradient: ['#991111', '#440000'],
  imageUrl: '/cards/club-commander.webp?v=approved-v5-20261201',
  description: 'MANAGE YOUR POKER ROOM - FULL COMMAND CENTER FOR YOUR VENUE',
};

// Work Schedule & Dealer Downs — only shown to users linked as staff at a venue
export const EMPLOYEE_PORTAL_ORB: OrbConfig = {
  id: 'employee-portal',
  color: '#2374e1',
  label: 'Work Schedule & Dealer Downs',
  gradient: ['#2374e1', '#1a56db'],
  imageUrl: '/cards/employee-portal.webp?v=splash1',
  description: 'YOUR WORK HUB - VIEW SCHEDULE, TRACK DOWNS, AND TIME CLOCK',
};

// Toke Tracker — always shown for ALL authenticated users (traveler/independent dealer access)
export const TOKE_TRACKER_ORB: OrbConfig = {
  id: 'toke-tracker',
  color: '#2dd4bf',
  label: 'Toke Tracker',
  gradient: ['#2dd4bf', '#0f766e'],
  imageUrl: '/cards/toke-tracker.webp?v=approved-v5-20261201',
  description: 'DEALER INCOME ENGINE - TRACK TOKES, DOWNS, EXPENSES & CAREER STATS. Every Player Gets 500+ Free Diamonds When They Sign Up',
};

// Cards that can never be hidden by the user (core identity cards).
// Poker Arena is pinned as well as first (Dan, 2026-10-11: "Poker Arena needs
// to ALWAYS be first card DISPLAYED INSIDE THE WORLD HUB"), so an old saved
// "hidden" preference can never take it off the hub. The ordering itself is
// enforced by orderWorldHubCards (./hubCardOrder) after filtering. The four
// requested neighbors are also pinned so older hidden-card preferences cannot
// break the opening arrangement. Toke Tracker retains its existing pin.
export const PINNED_ORB_IDS: string[] = [
  'club-arena',
  'social-media',
  'bankroll-manager',
  'poker-tools',
  'training',
  'poker-academy',
  'toke-tracker',
];

// The Poker Arena card, exported so the hub can re-insert it at index 0 of any
// list that arrives without it.
export const POKER_ARENA_ORB: OrbConfig = POKER_IQ_ORBS.find((orb) => orb.id === 'club-arena') as OrbConfig;

// Utility exports
export const ORB_COUNT = POKER_IQ_ORBS.length;
export const getOrbById = (id: string) => POKER_IQ_ORBS.find((orb) => orb.id === id);
export const getOrbByIndex = (index: number) => POKER_IQ_ORBS[index % POKER_IQ_ORBS.length];
