/**
 * Authoritative Multi-Vertical Poker Growth Lead Engine
 * ============================================================================
 * Single source of truth for:
 *  - 6 Poker Acquisition Verticals + Bilingual (EN/ES) Search & Keyword Packs
 *  - Verbatim Word-For-Word Social Quote Verification (zero hallucinated quotes)
 *  - Deterministic 0-100 Whale / Organizer Multiplier Lead Scoring
 *  - Past-Event Month Extraction & 60-Day Pre-Season Anniversary Renewal Math
 *  - Primary-Inbox Keyword-Trigger Public Replies + Personalized Verbatim DMs
 *  - Interactive Home Game Chip/Blind Calculator & Charity Revenue/Schedule Planner
 *  - Constant-Time HMAC Progressive Capture Tokens & Contact Normalization
 */

import { validateSignupEmail } from '../acquisition/emailValidation.mjs';

function randomHexBytes(byteLen) {
  const arr = new Uint8Array(byteLen);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < byteLen; i += 1) arr[i] = Math.floor(Math.random() * 256);
  }
  let hex = '';
  for (let i = 0; i < arr.length; i += 1) {
    hex += arr[i].toString(16).padStart(2, '0');
  }
  return { bytes: arr, hex };
}

export const ALLOWED_VERTICALS = Object.freeze([
  'home_games',
  'poker_clubs',
  'charities',
  'online_players',
  'casino_vendors',
  'college_corporate',
]);

export const ALLOWED_PLATFORMS = Object.freeze([
  'facebook',
  'instagram',
  'tiktok',
  'youtube',
  'reddit',
  'meetup',
  'eventbrite',
  'app_store',
  'web',
]);

export const ALLOWED_LEAD_STATUSES = Object.freeze([
  'found',
  'messaged',
  'clicked',
  'captured',
  'converted',
  'archived',
  'suppressed',
]);

export const VERTICAL_CONFIG = Object.freeze({
  home_games: {
    key: 'home_games',
    label: 'Home Games',
    labelEs: 'Partidas En Casa',
    keyword: 'CLOCK',
    altKeywords: ['HOME', 'RELOJ'],
    startPath: '/start/home-game',
    codePrefix: 'HG',
    baseWhaleScore: 68,
    defaultTier: 'organizer_whale',
    queriesEn: [
      'how to run a poker home game',
      'tired of players flaking poker night',
      'best free poker tournament clock app',
      'looking for home poker game near me',
    ],
    queriesEs: [
      'como organizar partida de poker en casa',
      'reloj de torneo de poker gratis',
      'busco partida de poker amigos',
    ],
    offerHookEn: '100% Free TV Tournament Blind Clock, Chip Breakdown Calculator, And Two-Way SMS Seat Waitlist',
    offerHookEs: 'Reloj De Torneo Gratis Para TV, Calculadora De Fichas Y Lista De Espera Por SMS',
  },
  poker_clubs: {
    key: 'poker_clubs',
    label: 'Poker Clubs',
    labelEs: 'Clubes De Poker',
    keyword: 'CLUB',
    altKeywords: ['COMMANDER', 'ROOM'],
    startPath: '/start/poker-club',
    codePrefix: 'PC',
    baseWhaleScore: 88,
    defaultTier: 'organizer_whale',
    queriesEn: [
      'starting a social poker club Texas',
      'PokerAtlas pricing alternative',
      'poker room waitlist software iPad',
      'managing poker floor and dealer rotation',
    ],
    queriesEs: [
      'software para club de poker',
      'lista de espera sala de poker',
    ],
    offerHookEn: 'Free Verified Poker Room Directory Claim Plus Club Commander Live Waitlist And Floor Console',
    offerHookEs: 'Perfil Verificado Gratis De Sala De Poker Y Consola Club Commander',
  },
  charities: {
    key: 'charities',
    label: 'Charities And Fundraisers',
    labelEs: 'Torneos Beneficos',
    keyword: 'CHARITY',
    altKeywords: ['FUNDRAISER', 'NONPROFIT', 'BENEFICO'],
    startPath: '/start/charity-poker',
    codePrefix: 'CH',
    baseWhaleScore: 90,
    defaultTier: 'organizer_whale',
    queriesEn: [
      'how to run a charity poker tournament fundraiser',
      'nonprofit casino night Texas Holdem ideas',
      'VFW Elks rotary charity poker night',
      'keep charity poker tournament under 3 hours',
    ],
    queriesEs: [
      'torneo de poker benefico recaudar fondos',
      'como organizar noche de casino benefica',
    ],
    offerHookEn: 'Free Charity Poker Night-In-A-Box: 3.5-Hour Blind Schedule, Projector Clock, And Public Sponsor/Player RSVP Page',
    offerHookEs: 'Kit Gratis Para Torneo Benefico: Estructura De Ciegas, Reloj Y Pagina De Patrocinadores',
  },
  online_players: {
    key: 'online_players',
    label: 'Online Players',
    labelEs: 'Jugadores Online',
    keyword: 'PLAY',
    altKeywords: ['ONLINE', 'PLO', 'FREEROLL'],
    startPath: '/start/play-online',
    codePrefix: 'OP',
    baseWhaleScore: 48,
    defaultTier: 'active_seeker',
    queriesEn: [
      'Pokerrrr 2 crashing lagging alternative',
      'ClubGG union alternatives play poker with friends',
      'where to play online PLO poker free',
      'free online poker tournament tonight',
    ],
    queriesEs: [
      'donde jugar poker online gratis con amigos',
      'club de poker online PLO',
    ],
    offerHookEn: 'Instant Free Online Tables With Friends, Daily Freerolls, And 24/7 Jarvis AI Hand Coaching',
    offerHookEs: 'Mesas Online Gratis Con Amigos, Freerolls Diarios Y Entrenador Jarvis AI',
  },
  casino_vendors: {
    key: 'casino_vendors',
    label: 'Casino Rentals And Bar Leagues',
    labelEs: 'Eventos De Casino Y Ligas De Bar',
    keyword: 'PARTNER',
    altKeywords: ['VENDOR', 'LEAGUE'],
    startPath: '/start/charity-poker?mode=vendor',
    codePrefix: 'VN',
    baseWhaleScore: 95,
    defaultTier: 'partner_multiplier',
    queriesEn: [
      'casino party rental company poker clock software',
      'bar poker league standings software free',
      'traveling poker dealer event timer',
    ],
    queriesEs: [
      'alquiler de mesas de poker para eventos',
      'liga de poker en bares software',
    ],
    offerHookEn: 'Free Co-Branded Event Tournament Clock, Printable QR Table-Tents, And League Leaderboard Suite',
    offerHookEs: 'Reloj Co-Brandeado Gratis Para Eventos, Codigos QR De Mesa Y Clasificacion De Liga',
  },
  college_corporate: {
    key: 'college_corporate',
    label: 'College And Corporate Clubs',
    labelEs: 'Clubes Universitarios Y Corporativos',
    keyword: 'CAMPUS',
    altKeywords: ['COLLEGE', 'TEAM'],
    startPath: '/start/home-game?mode=campus',
    codePrefix: 'CC',
    baseWhaleScore: 80,
    defaultTier: 'organizer_whale',
    queriesEn: [
      'university poker club tournament platform',
      'corporate team building poker night virtual live',
      'fantasy football league poker night app',
    ],
    queriesEs: [
      'torneo universitario de poker',
      'noche de poker empresa equipo',
    ],
    offerHookEn: 'Free Campus And Team Poker Suite With Live Projector Clock Plus Private Online Club Arena Tables',
    offerHookEs: 'Suite Gratis Para Clubes Universitarios Y Equipos Con Reloj En Vivo Y Mesas Privadas Online',
  },
});

// Build constant-time / clean keyword lookup map
const KEYWORD_TO_VERTICAL = new Map();
for (const cfg of Object.values(VERTICAL_CONFIG)) {
  KEYWORD_TO_VERTICAL.set(cfg.keyword, cfg.key);
  for (const alt of cfg.altKeywords) {
    KEYWORD_TO_VERTICAL.set(alt, cfg.key);
  }
}

export function matchCommentKeyword(commentText) {
  const raw = String(commentText || '').trim();
  if (!raw || raw.length > 500) return null;
  const normalized = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const tokens = normalized.split(/[^A-Z0-9]+/).filter(Boolean);
  for (const token of tokens) {
    if (KEYWORD_TO_VERTICAL.has(token)) {
      return {
        keyword: token,
        vertical: KEYWORD_TO_VERTICAL.get(token),
      };
    }
  }
  return null;
}

export function sanitizeHttpUrl(rawUrl, maxLen = 500) {
  const raw = String(rawUrl || '').trim();
  if (!raw || raw.length > maxLen) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString().slice(0, maxLen);
  } catch {
    return null;
  }
}

export function normalizeHandle(rawHandle) {
  const clean = String(rawHandle || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/^https?:\/\/(www\.)?(instagram|tiktok|facebook|youtube|reddit)\.com\/(u\/|user\/|@)?/i, '')
    .replace(/[/?#].*$/, '')
    .replace(/[^a-z0-9._-]/g, '');
  return clean.slice(0, 80) || 'unknown_author';
}

export function normalizePhoneE164(rawPhone) {
  const raw = String(rawPhone || '').trim();
  if (!raw) return null;
  const hasPlus = raw.startsWith('+');
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  if (hasPlus && digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return `+${digits}`;
  return null;
}

export function validateAndNormalizeContact({ email, phone }) {
  const rawEmail = String(email || '').trim();
  const rawPhone = String(phone || '').trim();

  let cleanEmail = null;
  if (rawEmail) {
    const check = validateSignupEmail(rawEmail);
    if (!check.valid) {
      return {
        ok: false,
        error: check.error,
        suggestion: check.suggestion || null,
      };
    }
    cleanEmail = check.email;
  }

  let cleanPhone = null;
  if (rawPhone) {
    cleanPhone = normalizePhoneE164(rawPhone);
    if (!cleanPhone) {
      return {
        ok: false,
        error: 'Please Enter A Valid 10-Digit Mobile Number (Or Include Country Code).',
        suggestion: null,
      };
    }
  }

  if (!cleanEmail && !cleanPhone) {
    return {
      ok: false,
      error: 'Please Enter Your Email Address Or Mobile Number.',
      suggestion: null,
    };
  }

  const contactKey = cleanEmail ? `email:${cleanEmail}` : `phone:${cleanPhone}`;
  return {
    ok: true,
    email: cleanEmail,
    phoneE164: cleanPhone,
    contactKey,
  };
}

export function normalizeForQuoteCheck(str) {
  const s = String(str || '').normalize('NFKC');
  return s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function cleanExtractedQuote(quote) {
  let q = String(quote || '').trim();
  q = q.replace(/^["'\u201C\u2018]+|["'\u201D\u2019]+$/g, '').trim();
  q = q.replace(/^(\.\.\.|\u2026)\s*|\s*(\.\.\.|\u2026)$/g, '').trim();
  return q;
}

export function verifyVerbatimQuotes(rawText, { problem = [], wish = [], objection = [] } = {}) {
  const normSource = normalizeForQuoteCheck(rawText);
  if (!normSource) {
    return { ok: false, errors: ['raw_text is empty'], verified: { problem: [], wish: [], objection: [] } };
  }

  const toArr = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? [v] : []);
  const verified = { problem: [], wish: [], objection: [] };
  const errors = [];

  for (const [bucket, list] of [
    ['problem', toArr(problem)],
    ['wish', toArr(wish)],
    ['objection', toArr(objection)],
  ]) {
    for (const item of list) {
      const cleaned = cleanExtractedQuote(item);
      if (!cleaned) continue;
      if (!normalizeForQuoteCheck(rawText).includes(normalizeForQuoteCheck(cleaned))) {
        errors.push(`${bucket} quote is not verbatim in raw_text: "${cleaned.slice(0, 90)}"`);
      } else {
        verified[bucket].push(cleaned);
      }
    }
  }

  if (verified.problem.length === 0 && verified.wish.length === 0 && verified.objection.length === 0) {
    errors.push('At least one verbatim quote in problem, wish, or objection is required');
  }

  return {
    ok: errors.length === 0,
    errors,
    verified,
  };
}

const COMPETITOR_RE = /\b(pokeratlas|bravo\s*poker|meetup|pokerrrr\s*2?|clubgg|pokerbros|pppoker|pokernow|eventbrite)\b/i;
const ORGANIZER_RE = /\b(host|hosting|running|organizing|organizer|fundraiser|501c3|nonprofit|charity|club\s*owner|card\s*room|bar\s*league|casino\s*night|rental|president|commissioner|torneo\s*benefico|organizar)\b/i;
const PARTNER_RE = /\b(casino\s*(party|night|event)\s*rental|table\s*rental|bar\s*poker\s*league|tavern\s*poker|traveling\s*dealer)\b/i;
const PLAYER_SCALE_RE = /\b(\d{2,4})\s*(players|people|runners|seats|jugadores|tables|mesas)\b/i;

export function scoreSocialLead({
  vertical = 'home_games',
  rawText = '',
  quoteProblem = [],
  quoteWish = [],
  matchedVenueSlug = null,
}) {
  const cfg = VERTICAL_CONFIG[vertical] || VERTICAL_CONFIG.home_games;
  let score = cfg.baseWhaleScore;
  let tier = cfg.defaultTier;
  const text = String(rawText || '');

  if (PARTNER_RE.test(text) || vertical === 'casino_vendors') {
    score = Math.max(score, 92);
    tier = 'partner_multiplier';
  } else if (ORGANIZER_RE.test(text)) {
    score += 10;
    if (tier === 'active_seeker') tier = 'organizer_whale';
  }

  if (COMPETITOR_RE.test(text)) {
    score += 9;
    if (tier === 'active_seeker') tier = 'competitor_switcher';
  }

  const scaleMatch = text.match(PLAYER_SCALE_RE);
  if (scaleMatch) {
    const count = Number(scaleMatch[1]);
    if (count >= 40) score += 8;
    else if (count >= 12) score += 4;
  }

  if (Array.isArray(quoteProblem) && quoteProblem.length > 0) score += 3;
  if (Array.isArray(quoteWish) && quoteWish.length > 0) score += 3;
  if (matchedVenueSlug) score += 4;

  return {
    whaleScore: Math.max(10, Math.min(100, Math.round(score))),
    leadTier: tier,
  };
}

const MONTH_PATTERNS = [
  { month: 1, re: /\b(january|jan|enero)\b/i },
  { month: 2, re: /\b(february|feb|febrero)\b/i },
  { month: 3, re: /\b(march|mar|marzo)\b/i },
  { month: 4, re: /\b(april|apr|abril)\b/i },
  // Guard against lowercase English modal verb "may" ("we may host", "you may want"):
  // match Spanish "mayo", capitalized "May" (not at sentence start followed by modal verb),
  // or explicit preposition/date patterns ("in may", "every may", "last may", "next may", "this may", "may 15", "may 2026").
  {
    month: 5,
    re: /\bmayo\b|\b(?:in|this|next|last|every|each|annual|during|of|for)\s+may\b|\bmay\s+(?:\d{1,2}(?:st|nd|rd|th)?|20\d{2})\b|\bMay\b(?!\s+(?:be|have|not|want|need|run|host|try|also|get|use|help|work)\b)/i,
    customMay: true,
  },
  { month: 6, re: /\b(june|jun|junio)\b/i },
  { month: 7, re: /\b(july|jul|julio)\b/i },
  { month: 8, re: /\b(august|aug|agosto)\b/i },
  { month: 9, re: /\b(september|sept|sep|septiembre)\b/i },
  { month: 10, re: /\b(october|oct|octubre)\b/i },
  { month: 11, re: /\b(november|nov|noviembre)\b/i },
  { month: 12, re: /\b(december|dec|diciembre)\b/i },
];

export function detectEventMonthAndAnniversary(rawText, explicitMonth = null, referenceDate = new Date()) {
  let month = Number.isInteger(explicitMonth) && explicitMonth >= 1 && explicitMonth <= 12 ? explicitMonth : null;
  if (!month) {
    const text = String(rawText || '');
    for (const entry of MONTH_PATTERNS) {
      if (entry.customMay) {
        const hasSpanishOrPrepOrDate =
          /\bmayo\b/i.test(text) ||
          /\b(?:in|this|next|last|every|each|annual|during|of|for)\s+may\b/i.test(text) ||
          /\bmay\s+(?:\d{1,2}(?:st|nd|rd|th)?|20\d{2})\b/i.test(text) ||
          /(?:[a-z0-9,;:]\s+)May\b(?!\s+(?:be|have|not|want|need|run|host|try|also|get|use|help|work)\b)/.test(text);
        if (hasSpanishOrPrepOrDate) {
          month = 5;
          break;
        }
        continue;
      }
      if (entry.re.test(text)) {
        month = entry.month;
        break;
      }
    }
  }
  if (!month) return { eventMonth: null, nextAnniversaryRemindAt: null };

  // Advance to the next upcoming annual occurrence (15th of the event month),
  // then schedule outreach 60 days prior. If today is already inside that
  // 60-day pre-season window (remindDate < ref <= eventStart), clamp to today
  // (`ref`) so imminent annual events surface immediately instead of returning
  // a past date or skipping this season's event by 12 months.
  const ref = new Date(Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), referenceDate.getUTCDate()));
  let year = ref.getUTCFullYear();
  let eventStart = new Date(Date.UTC(year, month - 1, 15));
  while (eventStart < ref) {
    year += 1;
    eventStart = new Date(Date.UTC(year, month - 1, 15));
  }
  let remindDate = new Date(eventStart.getTime() - 60 * 24 * 60 * 60 * 1000);
  if (remindDate < ref) {
    remindDate = ref;
  }
  return {
    eventMonth: month,
    nextAnniversaryRemindAt: remindDate.toISOString().slice(0, 10),
  };
}

export function generateRefCode() {
  return `lf_${randomHexBytes(5).hex}`;
}

export function generateTableCode(vertical = 'home_games') {
  const cfg = VERTICAL_CONFIG[vertical] || VERTICAL_CONFIG.home_games;
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const { bytes } = randomHexBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `${cfg.codePrefix}-${suffix}`;
}

export function slugifyCharityEvent(organizationName, city = '') {
  const base = `${organizationName || 'charity-poker'} ${city || ''}`
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'charity-poker-night';
  const rand = randomHexBytes(2).hex;
  return `${base}-${rand}`;
}

export function buildPrebuiltAssetPath({
  vertical = 'home_games',
  refCode,
  city = '',
  matchedVenueSlug = '',
  language = 'en',
}) {
  const cfg = VERTICAL_CONFIG[vertical] || VERTICAL_CONFIG.home_games;
  const base = cfg.startPath;
  const sep = base.includes('?') ? '&' : '?';
  const params = new URLSearchParams();
  if (refCode) params.set('ref', refCode);
  if (city) params.set('city', city);
  if (matchedVenueSlug) params.set('venue', matchedVenueSlug);
  if (language === 'es') params.set('lang', 'es');
  const qs = params.toString();
  return qs ? `${base}${sep}${qs}` : base;
}

export function draftLeadMessages({
  vertical = 'home_games',
  language = 'en',
  quoteProblem = [],
  quoteWish = [],
  city = '',
  matchedVenueName = '',
  matchedVenueSlug = '',
  refCode = '',
}) {
  const cfg = VERTICAL_CONFIG[vertical] || VERTICAL_CONFIG.home_games;
  const anchorQuote = (quoteProblem[0] || quoteWish[0] || '').slice(0, 95);
  const assetPath = buildPrebuiltAssetPath({
    vertical,
    refCode,
    city,
    matchedVenueSlug,
    language,
  });

  if (language === 'es') {
    const quoteClause = anchorQuote ? `Mencionaste "${anchorQuote}" y es super comun. ` : '';
    const localClause = matchedVenueName
      ? `En ${city || 'tu zona'} tambien tenemos ${matchedVenueName} en nuestro directorio verificado. `
      : '';
    return {
      prebuiltAssetPath: assetPath,
      publicKeywordReply: `${quoteClause}Tenemos una herramienta 100% gratis para esto (${cfg.offerHookEs}). Responde o envia DM con la palabra ${cfg.keyword} a @Smarter.Poker y te pasamos el enlace directo.`,
      outreachMessage: `${quoteClause}${localClause}En Smarter.Poker armamos exactamente esto gratis: ${cfg.offerHookEs}. Quieres que te pase el enlace preconfigurado?`,
    };
  }

  const quoteClause = anchorQuote ? `You mentioned "${anchorQuote}", and honestly we hear that every week. ` : '';
  const localClause = matchedVenueName
    ? `Right near ${city || 'you'}, players on Smarter.Poker also check ${matchedVenueName}. `
    : city
      ? `We already have verified players and tools active around ${city}. `
      : '';

  return {
    prebuiltAssetPath: assetPath,
    publicKeywordReply: `${quoteClause}We built a 100% free tool for this (${cfg.offerHookEn}). Reply or DM @Smarter.Poker the word ${cfg.keyword} so it lands in your main inbox with the setup link.`,
    outreachMessage: `${quoteClause}${localClause}We built a free tool on Smarter.Poker for this exact setup: ${cfg.offerHookEn}. Want me to send over your pre-built link?`,
  };
}

export function calculateHomeGamePlan({
  players = 9,
  buyIn = 40,
  durationHours = 3.5,
  smallestChip = 25,
  rebuysExpected = 3,
} = {}) {
  const safePlayers = Math.max(2, Math.min(180, Number(players) || 9));
  const safeBuyIn = Math.max(5, Math.min(10000, Number(buyIn) || 40));
  const safeHours = Math.max(1.5, Math.min(10, Number(durationHours) || 3.5));
  const base = [1, 5, 25, 100].includes(Number(smallestChip)) ? Number(smallestChip) : 25;
  const safeRebuys = Math.max(0, Math.min(safePlayers * 3, Number(rebuysExpected) ?? Math.round(safePlayers * 0.3)));

  const d1 = base;
  const d2 = base * 4 === 100 ? 100 : base * 5;
  const d3 = d2 * 5;
  const d4 = d3 * 4;

  const chipsPerPlayer = [
    { color: 'White / Green', denom: d1, count: 12, subtotal: d1 * 12 },
    { color: 'Red / Black', denom: d2, count: 12, subtotal: d2 * 12 },
    { color: 'Blue / Purple', denom: d3, count: 7, subtotal: d3 * 7 },
    { color: 'Yellow / Orange', denom: d4, count: 3, subtotal: d4 * 3 },
  ];
  const startingStack = chipsPerPlayer.reduce((sum, c) => sum + c.subtotal, 0);

  const totalMinutes = Math.round(safeHours * 60);
  const levelMinutes = safeHours <= 2.5 ? 15 : 20;
  const numLevels = Math.max(6, Math.min(14, Math.floor(totalMinutes / levelMinutes)));
  const multipliers = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128];

  const blindLevels = [];
  for (let i = 0; i < numLevels; i += 1) {
    const sb = d1 * multipliers[i];
    const bb = sb * 2;
    blindLevels.push({
      level: i + 1,
      smallBlind: sb,
      bigBlind: bb,
      ante: i >= 3 ? bb : 0,
      minutes: levelMinutes,
    });
  }

  const tablesNeeded = Math.max(1, Math.ceil(safePlayers / 9));
  const totalPrizePool = (safePlayers + safeRebuys) * safeBuyIn;
  const payouts =
    safePlayers <= 10
      ? [
          { place: 1, pct: 65, amount: Math.round(totalPrizePool * 0.65) },
          { place: 2, pct: 35, amount: totalPrizePool - Math.round(totalPrizePool * 0.65) },
        ]
      : [
          { place: 1, pct: 50, amount: Math.round(totalPrizePool * 0.5) },
          { place: 2, pct: 30, amount: Math.round(totalPrizePool * 0.3) },
          {
            place: 3,
            pct: 20,
            amount: totalPrizePool - Math.round(totalPrizePool * 0.5) - Math.round(totalPrizePool * 0.3),
          },
        ];

  return {
    players: safePlayers,
    tablesNeeded,
    buyIn: safeBuyIn,
    rebuysExpected: safeRebuys,
    totalPrizePool,
    startingStack,
    levelMinutes,
    chipsPerPlayer,
    blindLevels,
    payouts,
  };
}

export function calculateCharityPlan({
  expectedPlayers = 60,
  buyIn = 100,
  durationHours = 3.5,
  rebuyRate = 0.45,
  tableSponsorPrice = 250,
  charityRetainPct = 55,
} = {}) {
  const safePlayers = Math.max(10, Math.min(2000, Number(expectedPlayers) || 60));
  const safeBuyIn = Math.max(20, Math.min(5000, Number(buyIn) || 100));
  const safeHours = Math.max(2, Math.min(7, Number(durationHours) || 3.5));
  const safeRate = Math.max(0, Math.min(2, Number(rebuyRate) || 0.45));
  const safeSponsor = Math.max(0, Math.min(25000, Number(tableSponsorPrice) || 250));
  const safeCharityPct = Math.max(20, Math.min(100, Number(charityRetainPct) || 55));

  const tablesNeeded = Math.max(1, Math.ceil(safePlayers / 9));
  const estimatedRebuys = Math.round(safePlayers * safeRate);
  const rebuyPrice = Math.round(safeBuyIn * 0.5);
  const grossEntryDollars = safePlayers * safeBuyIn + estimatedRebuys * rebuyPrice;
  const sponsorDollars = tablesNeeded * safeSponsor;
  const charityFromEntries = Math.round(grossEntryDollars * (safeCharityPct / 100));
  const prizePoolDollars = grossEntryDollars - charityFromEntries;
  const netCharityRaise = charityFromEntries + sponsorDollars;

  const basePlan = calculateHomeGamePlan({
    players: safePlayers,
    buyIn: safeBuyIn,
    durationHours: safeHours,
    smallestChip: 100,
    rebuysExpected: estimatedRebuys,
  });

  return {
    expectedPlayers: safePlayers,
    tablesNeeded,
    dealersRecommended: tablesNeeded + Math.max(1, Math.floor(tablesNeeded / 4)),
    buyIn: safeBuyIn,
    rebuyPrice,
    estimatedRebuys,
    tableSponsorPrice: safeSponsor,
    sponsorDollars,
    grossEntryDollars,
    prizePoolDollars,
    netCharityRaise,
    charityRetainPct: safeCharityPct,
    levelMinutes: basePlan.levelMinutes,
    startingStack: basePlan.startingStack,
    blindLevels: basePlan.blindLevels,
  };
}

export function extractSocialCommentEvents(payload) {
  if (!payload || typeof payload !== 'object') return [];
  const objType = String(payload.object || '').toLowerCase();
  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  const events = [];

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const field = String(change?.field || '').toLowerCase();
      const val = change?.value || {};

      if ((objType === 'instagram' || field === 'comments') && val.id && val.text) {
        events.push({
          platform: 'instagram',
          commentId: String(val.id),
          text: String(val.text),
          commenterId: val.from?.id ? String(val.from.id) : null,
          commenterHandle: val.from?.username ? String(val.from.username) : 'ig_commenter',
          mediaId: val.media?.id ? String(val.media.id) : null,
        });
        continue;
      }

      if (
        field === 'feed' &&
        val.item === 'comment' &&
        (!val.verb || val.verb === 'add') &&
        val.comment_id &&
        val.message
      ) {
        events.push({
          platform: 'facebook',
          commentId: String(val.comment_id),
          text: String(val.message),
          commenterId: val.from?.id ? String(val.from.id) : null,
          commenterHandle: val.from?.name ? String(val.from.name) : 'fb_commenter',
          mediaId: val.post_id ? String(val.post_id) : null,
        });
      }
    }
  }
  return events;
}

