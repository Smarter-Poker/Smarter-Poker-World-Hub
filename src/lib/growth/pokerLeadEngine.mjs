/**
 * Authoritative Multi-Vertical Poker Growth Lead Engine (Phase 1 + Phase 2)
 * ============================================================================
 * Single isomorphic source of truth (pure browser-safe ESM, zero server imports or secrets) for:
 *  - 6 Poker Acquisition Verticals + Tri-Lingual (EN/ES/PT) Search & Keyword Packs
 *  - Verbatim Word-For-Word Social & App-Store Review Quote Verification
 *  - Deterministic 0-100 Whale / Organizer Multiplier Lead Scoring
 *  - Past-Event Month Extraction (EN/ES/PT) & 60-Day Pre-Season Anniversary Math
 *  - Primary-Inbox Keyword-Trigger Public Replies + Personalized Verbatim DMs
 *  - Interactive Home Game Chip/Blind Calculator & Charity Cash/Prize-In-Kind Planner
 *  - Anti-Bot Honeypot, Timing & Disposable-Domain Validation
 *  - 1-Click Opted-In CSV/Paste Roster Importer
 *  - Group-Chat Native (WhatsApp/SMS/Telegram/Discord), Scan-To-Text & Rainout Rescue Links
 *  - Schema.org Event, SoftwareApplication & FAQPage JSON-LD Builders
 */

import { validateSignupEmail } from '../acquisition/emailValidation.mjs';
import { isHeadlineListing, statedDollars } from './publicCharityListings.mjs';
import disposableEmailDomains from '../disposableEmailDomains.js';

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

export const ALLOWED_LANGUAGES = Object.freeze(['en', 'es', 'pt']);

export function normalizeGrowthLang(raw) {
  const v = String(raw || '').trim().toLowerCase().slice(0, 2);
  if (v === 'es' || v === 'pt') return v;
  return 'en';
}

export const ALLOWED_VERTICALS = Object.freeze([
  'home_games',
  'poker_clubs',
  'charities',
  'online_players',
  'casino_vendors',
  'college_corporate',
  'bar_leagues',
  'creators',
]);

export const ALLOWED_PLATFORMS = Object.freeze([
  'facebook',
  'instagram',
  'tiktok',
  'youtube',
  'twitch',
  'kick',
  'reddit',
  'stackexchange',
  'hackernews',
  'google_news',
  'bing_news',
  'twoplustwo',
  'meetup',
  'eventbrite',
  'app_store',
  'google_play',
  'linkedin',
  'x',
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

export const ALLOWED_SOCIAL_SOURCE_KINDS = Object.freeze([
  'post',
  'comment',
  'group_post',
  'listing',
  'review',
  'qa_question',
  'venue_b2b',
  'news_event',
  'forum_thread',
  'event_schema',
  'state_registry',
  'website_scrape',
  'inbound_comment',
  'inbound_keyword',
  'rss_feed',
  'charity_calendar',
  'event_feed',
  'streamer_directory',
  'bar_prospect',
  'youtube_comment',
  'manual',
]);

export const ALLOWED_OUTREACH_SOURCE_TYPES = Object.freeze([
  'poker_venue_website',
  'social_lead_website',
  'charity_event_website',
  'league_website',
  'vendor_website',
  'club_website',
  'public_web_scrape',
  'poker_series_website',
  'propublica_nonprofit',
  'creator_channel',
  'meetup_event_website',
  'poker_tour_registry',
  'bar_league_network',
  'charitable_gaming_supplier',
  'inbound_referral',
  'facebook_page_rescue',
  'domain_search_rescue',
  'player_demand_trigger',
]);

export const ALLOWED_OUTREACH_STATUSES = Object.freeze([
  'queued',
  'sending',
  'touch1_sent',
  'touch2_sent',
  'touch3_sent',
  'clicked',
  'replied',
  'claimed',
  'converted',
  'bounced',
  'unsubscribed',
  'skipped',
  'failed',
]);

export const CURRENT_OUTREACH_EXTRACTOR_VERSION = 15;

const AGGREGATOR_PUBLISHER_ORG_NAMES = new Set([
  'yahoo',
  'yahoo news',
  'yahoo finance',
  'yahoo sports',
  'yahoo life',
  'yahoo entertainment',
  'msn',
  'msn news',
  'msn money',
  'google',
  'google news',
  'news google',
  'bing',
  'bing news',
  'duckduckgo',
  'patch',
  'eventbrite',
  'meetup',
  'pr newswire',
  'prnewswire',
  'prweb',
  'pr web',
  'business wire',
  'businesswire',
  'globenewswire',
  'globe newswire',
  'ein news',
  'einnews',
  'ein presswire',
  'reddit',
  'youtube',
  'facebook',
  'fb',
  'instagram',
  'tiktok',
  'linkedin',
  'twitter',
  'x',
  'pokeratlas',
  'poker atlas',
  'hendon mob',
  'thehendonmob',
  'bravo poker live',
  'bravopokerlive',
  'pokernews',
  'poker news',
  'card player',
  'cardplayer',
  'twoplustwo',
  'two plus two',
  'yelp',
  'tripadvisor',
  'wikipedia',
]);

export function isAggregatorPublisherOrgName(rawName) {
  const raw = String(rawName ?? '').trim();
  if (!raw) return false;
  const normalized = raw
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/^https?:\/\/(?:www\.)?/, '')
    .replace(/\/.*$/, '')
    .replace(/\.(?:com|org|net|co|io|tv|us|news)\b/g, '')
    .replace(/[®™!?,.:;'"()[\]{}]+/g, ' ')
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return false;
  if (AGGREGATOR_PUBLISHER_ORG_NAMES.has(normalized)) return true;
  const withoutThe = normalized.replace(/^the\s+/, '');
  if (AGGREGATOR_PUBLISHER_ORG_NAMES.has(withoutThe)) return true;
  const collapsed = withoutThe.replace(/\s+/g, '');
  if (AGGREGATOR_PUBLISHER_ORG_NAMES.has(collapsed)) return true;
  return false;
}

export const ALLOWED_QR_SCAN_SURFACES = Object.freeze([
  'qr_tent',
  'tv_bug',
  'obs_overlay',
  'brag_card',
  'direct',
]);

export function normalizeQrScanSurface(rawSurface) {
  const clean = String(rawSurface ?? '').trim().toLowerCase();
  if (ALLOWED_QR_SCAN_SURFACES.includes(clean)) return clean;
  return 'direct';
}

const CIRCUIT_CODE_RE = /^[A-Z0-9-]{4,24}$/;

export function normalizeCircuitCode(raw) {
  const clean = String(raw ?? '').trim().toUpperCase();
  if (!clean || !CIRCUIT_CODE_RE.test(clean) || !/[A-Z0-9]/.test(clean)) {
    return null;
  }
  return clean;
}

const { isDisposableDomain } = disposableEmailDomains;

export const GROWTH_UI_COPY = Object.freeze({
  en: {
    langLabel: 'English',
    switchEs: 'Espanol',
    switchPt: 'Portugues',
    hubBadge: 'No-Cost Poker Host, Club, Charity & Online Tools',
    hubHeadline: 'Run Better Poker Nights, Charity Events, And Private Tables',
    hubSubtitle: 'Pick Your Setup Below To Open Instant Calculators, Live TV Clocks, Printable QR Table-Tents, And Room Demand Signals.',
    saveUnlockLabel: 'Save Preset & Unlock Live QR Table-Tent',
  },
  es: {
    langLabel: 'Espanol',
    switchEn: 'English',
    switchPt: 'Portugues',
    hubBadge: 'Herramientas Sin Costo Para Partidas, Clubes Y Torneos Beneficos',
    hubHeadline: 'Organiza Mejores Partidas En Casa, Torneos Beneficos Y Mesas Online',
    hubSubtitle: 'Elige Tu Modalidad Para Abrir Calculadoras De Fichas, Relojes De Torneo Para TV Y Tarjetas QR De Mesa.',
    saveUnlockLabel: 'Guardar Configuracion Y Crear Codigo QR De Mesa',
  },
  pt: {
    langLabel: 'Portugues',
    switchEn: 'English',
    switchEs: 'Espanol',
    hubBadge: 'Ferramentas Sem Custo Para Home Games, Clubes E Torneios Beneficentes',
    hubHeadline: 'Organize Melhores Home Games, Eventos Beneficentes E Mesas Online',
    hubSubtitle: 'Escolha Seu Formato Para Abrir Calculadoras De Fichas, Relogio De Torneio Na TV E Cartoes QR De Mesa.',
    saveUnlockLabel: 'Salvar Estrutura E Gerar QR Da Mesa',
  },
});

export const VERTICAL_CONFIG = Object.freeze({
  home_games: {
    key: 'home_games',
    label: 'Home Games',
    labelEs: 'Partidas En Casa',
    labelPt: 'Home Games Em Casa',
    keyword: 'CLOCK',
    altKeywords: ['HOME', 'TIMER', 'BLINDS', 'RELOJ', 'RELOGIO'],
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
    queriesPt: [
      'como organizar home game de poker',
      'relogio de torneio de poker gratis',
      'calculadora de fichas home game poker',
    ],
    offerHookEn: 'No-Cost TV Tournament Blind Clock, Chip Breakdown Calculator, And Two-Way SMS Seat Waitlist',
    offerHookEs: 'Reloj De Torneo Gratis Para TV, Calculadora De Fichas Y Lista De Espera Por SMS',
    offerHookPt: 'Relogio De Torneio Gratis Para TV, Calculadora De Fichas E Lista De Espera Por SMS',
  },
  poker_clubs: {
    key: 'poker_clubs',
    label: 'Poker Clubs',
    labelEs: 'Clubes De Poker',
    labelPt: 'Clubes De Poker',
    keyword: 'CLUB',
    altKeywords: ['COMMANDER', 'ROOM', 'WAITLIST', 'CARDHOUSE', 'CLUBE'],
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
    queriesPt: [
      'software para clube de poker ao vivo',
      'lista de espera clube de poker tablet',
    ],
    offerHookEn: 'Listed Poker Room Directory Claim Plus Club Commander Live Waitlist And Floor Console',
    offerHookEs: 'Perfil De Sala De Poker En Nuestro Directorio Y Consola Club Commander',
    offerHookPt: 'Perfil Do Clube De Poker No Diretorio E Console Club Commander Para iPad E TV',
  },
  charities: {
    key: 'charities',
    label: 'Charities And Fundraisers',
    labelEs: 'Torneos Beneficos',
    labelPt: 'Torneios Beneficentes',
    keyword: 'CHARITY',
    altKeywords: ['FUNDRAISER', 'NONPROFIT', 'BENEFICO', 'BENEFICENTE'],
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
    queriesPt: [
      'como organizar torneio de poker beneficente',
      'evento beneficente noite de poker arrecadacao',
    ],
    offerHookEn: 'Free Charity Poker Night-In-A-Box: 3.5-Hour Blind Schedule, Projector Clock, And Public Sponsor/Player RSVP Page',
    offerHookEs: 'Kit Gratis Para Torneo Benefico: Estructura De Ciegas, Reloj Y Pagina De Patrocinadores',
    offerHookPt: 'Kit Gratis Para Torneio Beneficente: Estrutura De Blinds, Relogio E Pagina De Patrocinadores',
  },
  online_players: {
    key: 'online_players',
    label: 'Online Players',
    labelEs: 'Jugadores Online',
    labelPt: 'Jogadores Online',
    keyword: 'PLAY',
    altKeywords: ['ONLINE', 'PLO', 'FREEROLL', 'ARENA', 'JUGAR', 'JOGAR'],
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
    queriesPt: [
      'onde jogar poker online gratis com amigos',
      'alternativa pokerrrr 2 clube privado plo',
    ],
    offerHookEn: 'Instant Free Online Tables With Friends, Daily Freerolls, And 24/7 AI Hand Coaching',
    offerHookEs: 'Mesas Online Gratis Con Amigos, Freerolls Diarios Y Entrenador De Manos',
    offerHookPt: 'Mesas Online Gratis Com Amigos, Freerolls Diarios E Treinador De Maos',
  },
  casino_vendors: {
    key: 'casino_vendors',
    label: 'Casino Rentals And Bar Leagues',
    labelEs: 'Eventos De Casino Y Ligas De Bar',
    labelPt: 'Aluguel De Mesas E Ligas De Bar',
    keyword: 'PARTNER',
    altKeywords: ['VENDOR', 'RENTALS', 'RENTAL', 'LEAGUE', 'CASINONIGHT', 'EVENTOS'],
    startPath: '/start/casino-vendor',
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
    queriesPt: [
      'aluguel de mesas de poker para eventos software',
      'ranking liga de poker em bares gratis',
    ],
    offerHookEn: 'Co-Branded Event Tournament Clock, Printable Fleet QR Table-Tents, And League Leaderboard Suite',
    offerHookEs: 'Reloj Co-Brandeado Para Eventos, Codigos QR De Mesa Y Clasificacion De Liga',
    offerHookPt: 'Relogio Co-Branded Para Eventos, Cartoes QR De Mesa E Ranking De Liga',
  },
  college_corporate: {
    key: 'college_corporate',
    label: 'College And Corporate Clubs',
    labelEs: 'Clubes Universitarios Y Corporativos',
    labelPt: 'Clubes Universitarios E Corporativos',
    keyword: 'CAMPUS',
    altKeywords: ['COLLEGE', 'TEAM', 'OFFICE', 'LIGA', 'FACULDADE', 'ATLETICA'],
    startPath: '/start/campus-league',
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
    queriesPt: [
      'clube de poker universitario torneio',
      'noite de poker confraternizacao empresa',
    ],
    offerHookEn: 'Campus And Team Poker Suite With Semester Leaderboard, Projector Clock, And Online Tables',
    offerHookEs: 'Suite Para Clubes Universitarios Y Equipos Con Ranking Semestral Y Reloj En Vivo',
    offerHookPt: 'Suite Para Clubes Universitarios E Equipes Com Ranking Semestral E Relogio Ao Vivo',
  },
  bar_leagues: {
    key: 'bar_leagues',
    label: 'Free Bar And Pub Leagues',
    labelEs: 'Ligas De Poker En Bares',
    labelPt: 'Ligas De Poker Em Bares',
    keyword: 'BAR',
    altKeywords: ['PUB', 'TAVERN', 'BARES'],
    startPath: '/start/bar-league',
    codePrefix: 'BL',
    baseWhaleScore: 86,
    defaultTier: 'partner_multiplier',
    queriesEn: [
      'start a free bar poker league software',
      'pub poker night tournament timer and standings',
      'tavern poker league points leaderboard app',
      'how to bring poker players to a sports bar Tuesday night',
    ],
    queriesEs: [
      'liga de poker gratis en bares software',
      'ranking y reloj para torneo de poker en bar',
    ],
    queriesPt: [
      'liga de poker em bares ranking gratis',
      'torneio de poker em pub software e relogio',
    ],
    offerHookEn: 'Free 2.5-Hour Pub Poker Blind Clock, Door QR Check-In, And Multi-Week Season Points Leaderboard',
    offerHookEs: 'Reloj De 2.5 Horas Para Poker En Bares, Check-In QR Y Ranking De Temporada',
    offerHookPt: 'Relogio De 2.5 Horas Para Poker Em Bares, Check-In QR E Ranking De Temporada',
  },
  creators: {
    key: 'creators',
    label: 'Poker Creators And Streamers',
    labelEs: 'Creadores Y Streamers De Poker',
    labelPt: 'Criadores E Streamers De Poker',
    keyword: 'CREATOR',
    altKeywords: ['STREAM', 'VLOG', 'YOUTUBE', 'TWITCH', 'CRIADOR', 'CREADOR'],
    startPath: '/start/creator',
    codePrefix: 'CR',
    baseWhaleScore: 84,
    defaultTier: 'partner_multiplier',
    painSignals: [
      'viewer home game app keeps crashing on stream',
      'running subscriber freeroll poker tournament',
      'poker vlog community game night setup',
      'tracking poker stream viewer leaderboard',
    ],
    queriesEn: [
      'poker vlog viewer home game tournament platform',
      'how to host a subscriber poker freeroll on Twitch or YouTube',
      'best poker app for creator community nights',
      'poker streamer private club setup for viewers',
    ],
    queriesEs: [
      'torneo de poker para suscriptores canal youtube twitch',
      'como organizar club privado de poker para seguidores',
    ],
    queriesPt: [
      'torneio de poker para inscritos canal youtube twitch',
      'como criar clube de poker para seguidores e live',
    ],
    offerHookEn: 'Co-Branded Creator Viewer Freeroll Suite, OBS/Stream Blind Clock, And Lifetime Referral Attribution Card',
    offerHookEs: 'Suite Para Creadores Con Freerolls Para Seguidores, Reloj Para Stream Y Codigo De Referido',
    offerHookPt: 'Suite Para Criadores Com Freerolls Para Inscritos, Relogio Para Live E Codigo De Parceiro',
  },
});

// Build constant-time keyword lookup map across EN/ES/PT
const KEYWORD_TO_VERTICAL = new Map();
for (const cfg of Object.values(VERTICAL_CONFIG)) {
  KEYWORD_TO_VERTICAL.set(cfg.keyword, cfg.key);
  for (const alt of cfg.altKeywords) {
    KEYWORD_TO_VERTICAL.set(alt, cfg.key);
  }
}

const GENERIC_CONVERSATIONAL_KEYWORDS = new Set([
  'PLAY',
  'HOME',
  'CLUB',
  'ROOM',
  'BAR',
  'TEAM',
  'ONLINE',
  'PLO',
  'YOUTUBE',
  'TWITCH',
  'STREAM',
  'LEAGUE',
]);

const COMMENT_TRIGGER_VERBS = new Set([
  'COMMENT',
  'REPLY',
  'SEND',
  'DM',
  'NEED',
  'WANT',
  'LINK',
  'KEYWORD',
  'SETUP',
  'TOOL',
]);

export function matchCommentKeyword(commentText) {
  const raw = String(commentText || '').trim();
  if (!raw || raw.length > 500) return null;
  const normalized = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const tokens = normalized.split(/[^A-Z0-9]+/).filter(Boolean);
  const isLongConversational = tokens.length > 5;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (!KEYWORD_TO_VERTICAL.has(token)) continue;
    if (isLongConversational && GENERIC_CONVERSATIONAL_KEYWORDS.has(token)) {
      let hasPrecedingTriggerVerb = false;
      for (let j = 0; j < i; j += 1) {
        if (COMMENT_TRIGGER_VERBS.has(tokens[j])) {
          hasPrecedingTriggerVerb = true;
          break;
        }
      }
      if (!hasPrecedingTriggerVerb) continue;
    }
    return {
      keyword: token,
      vertical: KEYWORD_TO_VERTICAL.get(token),
    };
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
    .replace(/^https?:\/\/(www\.)?(instagram|tiktok|facebook|youtube|twitch|kick|reddit|linkedin|x|twitter)\.com\/(u\/|user\/|in\/|company\/|@)?/i, '')
    .replace(/^https?:\/\/([a-z0-9-]+\.)?stackexchange\.com\/users\/\d+\/?/i, '')
    .replace(/^https?:\/\/news\.ycombinator\.com\/user\?id=/i, '')
    .replace(/^https?:\/\/(www\.)?kick\.com\//i, '')
    .replace(/[/?#].*$/, '')
    .replace(/[^a-z0-9._-]/g, '');
  return clean.slice(0, 80) || 'unknown_author';
}

const TABLE_CODE_NORMALIZE_RE = /^[A-Z]{2,4}-[A-Z0-9]{3,16}$/;

const PREFIX_TO_VERTICAL = Object.freeze({
  HG: 'home_games',
  PC: 'poker_clubs',
  CH: 'charities',
  CP: 'charities',
  OP: 'online_players',
  CV: 'casino_vendors',
  VN: 'casino_vendors',
  CC: 'college_corporate',
  CM: 'college_corporate',
  BL: 'bar_leagues',
  CR: 'creators',
});

export function normalizeTableCode(rawCode) {
  const clean = String(rawCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  if (!clean || clean.length < 4 || clean.length > 20) return null;
  if (TABLE_CODE_NORMALIZE_RE.test(clean) || /^[A-Z0-9-]{4,20}$/.test(clean)) {
    return clean;
  }
  return null;
}

export function inferVerticalFromTableCode(rawCode, fallback = 'home_games') {
  const clean = String(rawCode || '').trim().toUpperCase();
  const dashIdx = clean.indexOf('-');
  if (dashIdx > 0) {
    const prefix = clean.slice(0, dashIdx);
    if (PREFIX_TO_VERTICAL[prefix]) {
      return PREFIX_TO_VERTICAL[prefix];
    }
  }
  return ALLOWED_VERTICALS.includes(fallback) ? fallback : 'home_games';
}

/** Problem gambling helplines. Casino pages print them in the footer. */
const GAMBLING_HELPLINES = new Set([
  '8005224700', '8004262537', '8006973738', '8882364848', '8778467369',
  '8002387633', '8002707117', '8777707867', '8003275050', '8009948448', '8005899966',
]);

/**
 * The first number that belongs to the business. On 2026-12-31 a Dayton club was
 * listed with the National Problem Gambling Helpline as its phone.
 */
export function firstBusinessPhone(rawPhones) {
  for (const raw of rawPhones || []) {
    const phone = normalizePhoneE164(raw);
    if (phone && !GAMBLING_HELPLINES.has(phone.replace(/\D/g, '').slice(-10))) return phone;
  }
  return null;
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

export function evaluateCaptureBotSignals({ honeypot = '', elapsedMs = null, email = '' } = {}) {
  if (typeof honeypot === 'string' && honeypot.trim().length > 0) {
    return {
      ok: false,
      reason: 'honeypot_filled',
      error: 'Automated Form Submissions Are Not Permitted.',
    };
  }
  if (elapsedMs !== null && elapsedMs !== undefined && elapsedMs !== '') {
    const ms = Number(elapsedMs);
    if (Number.isFinite(ms) && ms >= 0 && ms < 450) {
      return {
        ok: false,
        reason: 'interaction_too_fast',
        error: 'Please Review Your Details Before Submitting.',
      };
    }
  }
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (cleanEmail.includes('@')) {
    const domain = cleanEmail.split('@').pop() || '';
    if (isDisposableDomain(domain)) {
      return {
        ok: false,
        reason: 'disposable_email',
        error: 'Disposable Temporary Email Domains Cannot Receive Saved Game Presets. Please Use Your Regular Email.',
      };
    }
  }
  return { ok: true };
}

export function validateAndNormalizeContact({ email, phone }) {
  const rawEmail = String(email || '').trim();
  const rawPhone = String(phone || '').trim();

  let cleanEmail = null;
  if (rawEmail) {
    const botDomainCheck = evaluateCaptureBotSignals({ email: rawEmail });
    if (!botDomainCheck.ok) {
      return {
        ok: false,
        error: botDomainCheck.error,
        suggestion: null,
      };
    }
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

export function parseOptedInRosterText(rawText, maxRows = 200) {
  const lines = String(rawText || '')
    .split(/\r?\n|;/)
    .map((l) => l.trim())
    .filter(Boolean);
  const seen = new Set();
  const rows = [];
  let rejectedCount = 0;

  for (const line of lines) {
    if (rows.length >= maxRows) break;
    if (/^(name|full[ _]?name|player|email|phone)\s*[,|\t]/i.test(line)) continue;

    const emailMatch = line.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    const strippedForPhone = emailMatch ? line.replace(emailMatch[0], ' ') : line;
    const phoneMatch = strippedForPhone.match(/(?:\+?\d{1,3}[\s.-]?)?\(\d{3}\)[\s.-]?\d{3}[\s.-]?\d{4}|(?:\+?\d[\d\s().-]{8,16}\d)/);

    const candidateEmail = emailMatch ? emailMatch[0] : '';
    const candidatePhone = phoneMatch ? phoneMatch[0] : '';
    const validated = validateAndNormalizeContact({
      email: candidateEmail,
      phone: candidatePhone,
    });

    if (!validated.ok) {
      rejectedCount += 1;
      continue;
    }
    if (seen.has(validated.contactKey)) continue;
    seen.add(validated.contactKey);

    let namePart = line;
    if (emailMatch) namePart = namePart.replace(emailMatch[0], ' ');
    if (phoneMatch) namePart = namePart.replace(phoneMatch[0], ' ');
    namePart = namePart
      .replace(/[<>,"()|\t]+/g, ' ')
      .replace(/^[\s:;.-]+|[\s:;.-]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);

    rows.push({
      name: namePart || null,
      email: validated.email,
      phoneE164: validated.phoneE164,
      contactKey: validated.contactKey,
    });
  }

  return { rows, rejectedCount };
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

export const AGILE_PLANNING_POKER_NOISE_RE =
  /\b(planning\s+poker|scrum|jira|sprint\s+planning|story\s+points)\b/i;

export const NON_POKER_HARVEST_NOISE_RE =
  /\b(planning\s+poker|scrum|jira|sprint\s+planning|agile\s+sprint|\bsprint\b|story\s+points|strip\s+poker|beyonce|beyonc\u00e9|cowboy\s+carter|grammy|grammys|billboard\s+hot\s+100|music\s+video|video\s+poker\s+machines?|slot\s+machines?|illegal\s+gambling\s+(?:machines?|devices?|den|ring|raid|arrest)|eight[\s-]?liners?|8[\s-]?liners?|gaming\s+machines?\s+seized|police\s+(?:blotter|raid|seize[ds]?))\b/i;

export function isAgilePlanningPokerNoise(rawText = '') {
  return AGILE_PLANNING_POKER_NOISE_RE.test(String(rawText || ''));
}

const RUNS_A_GAME_RE =
  /\b(?:i|we)(?:['\u2019](?:m|re|ve)|\s+(?:am|are|have|just|also|currently|usually))*\s+(?:host|hosted|hosting|run|ran|running|organi[sz]e|organi[sz]ing|start(?:ed|ing)?)\b|\b(?:hosting|running|organi[sz]ing)\s+(?:a|an|our|my|the|\d+)\b|\b(?:our|my)\s+(?:[\w$/'-]+\s+){0,5}(?:home\s*games?|poker\s+(?:nights?|games?|clubs?|leagues?|tournaments?)|leagues?|game\s+nights?)\b/i;

/**
 * True when the writer runs a game. A player asking who wins a hand, or a reviewer
 * angry at an app, is not a home game host however often they say poker.
 */
export function runsAGame(rawText = '') {
  return RUNS_A_GAME_RE.test(String(rawText || ''));
}

/** A Meetup topic page ("Free Poker groups - Meetup") is a search result, not a group. */
export function isMeetupTopicPage(title = '') {
  const name = /^(.*?)\s+-\s+Meetup$/i.exec(String(title || '').trim())?.[1];
  return name != null && (/\bgroups?$/i.test(name) && !/\b(?:the|club|league)\b/i.test(name)
    && /^(?:(?:free|local|online|no|limit|texas|hold|['\u2019]?em|holdem|poker|tournaments?|games?|training|players?|night|cash|ladies|women'?s?|cards?)\s+)*groups?$/i.test(name)
    || /^poker grupları$/i.test(name)
    || /^(?:free\s+|texas\s+hold\s*['\u2019]?em\s+)?poker(?:\s+(?:tournaments?|games?|players?|nights?|training))?$/i.test(name));
}

/** A poker magazine or a national news desk writes about games. It does not run one. */
export function isPokerNewsDesk(publisher = '') {
  return /^(?:poker ?news|poker\.org|card ?player|pokerstrategy|upswing poker|abc news\b.*|cnn|bbc.*|reuters|associated press|ap news)(?:\.com)?$/i.test(String(publisher || '').trim());
}

export function isNonPokerHarvestNoise(rawText = '') {
  const text = String(rawText || '');
  if (!text.trim()) return true;
  if (AGILE_PLANNING_POKER_NOISE_RE.test(text)) return true;
  if (NON_POKER_HARVEST_NOISE_RE.test(text)) return true;
  if (
    /\btexas\s+hold\s*'?em\b/i.test(text) &&
    /\b(song|single|album|lyrics|choreography|country\s+chart|spotify|radio\s+hit)\b/i.test(text)
  ) {
    return true;
  }
  if (
    /\bvideo\s+poker\b/i.test(text) &&
    /\b(arrest(?:ed|s)?|robbery|burglary|sheriff|felony|charged|suspect|parlor\s+raid)\b/i.test(text)
  ) {
    return true;
  }
  return false;
}

const COMPETITOR_RE = /\b(pokeratlas|bravo\s*poker|meetup|pokerrrr\s*2?|clubgg|pokerbros|pppoker|pokernow|eventbrite)\b/i;
const ORGANIZER_RE = /\b(host|hosting|running|organizing|organizer|fundraiser|501c3|nonprofit|charity|club\s*owner|card\s*room|bar\s*league|casino\s*night|rental|president|commissioner|torneo\s*benefico|torneio\s*beneficente|organizar)\b/i;
const PARTNER_RE = /\b(casino\s*(party|night|event)\s*rental|table\s*rental|bar\s*poker\s*league|tavern\s*poker|traveling\s*dealer|aluguel\s*de\s*mesas)\b/i;
const PLAYER_SCALE_RE = /\b(\d{2,4})\s*(players|people|runners|seats|jugadores|jogadores|tables|mesas)\b/i;

const PAST_TENSE_URGENCY_GUARD_RE =
  /\b(last|past|ago|yesterday|fue|pasado|passado)\s+(night|friday|saturday|sunday|weekend|noche|sabado|fim de semana)\b/gi;
const EXTRA_PAST_TENSE_RE =
  /\b(yesterday|ayer|ontem|\d+\s+(?:days?|weeks?|months?)\s+ago|hace\s+\d+\s+(?:dias?|semanas?)|ha\s+\d+\s+(?:dias?|semanas?))\b/gi;
const RECURRING_CADENCE_STRIP_RE =
  /\b(every|each|all|todos?\s+los|todas?\s+las|todo|toda)\s+(night|friday|saturday|sunday|weekend|noche|viernes|sabado|domingo|fin\s+de\s+semana|fim\s+de\s+semana)\b/gi;

const HOST_URGENCY_INTENT_RE =
  /\b(host|hosting|run|running|organize|organizing|organizer|our\s+game|my\s+game|home\s*game|poker\s+night|game\s+night|cash\s+game|tournament|tourney|freeroll|fundraiser|charity|nonprofit|501c3|club|card\s*room|bar\s*league|pub\s*poker|league|clock|timer|blind|blinds|chip|chips|waitlist|rsvp|seat|seats|table|tables|runners|players|dealer|dealers|buy[\s-]?in|rebuy|bounty|cards\s+in\s+the\s+air|doors\s+open|starting\s+in|starts?\s+in|need\s+\d+\s+more|spots?\s+(?:left|open)|organizar|organizando|partida|torneo|torneio|reloj|relogio|ciegas|fichas|mesa|mesas|assentos|lugares|jugadores|jogadores|liga|benefico|beneficente|clube)\b/i;

const URGENT_TONIGHT_SIGNAL_RE =
  /\b(tonight|this\s+evening|today|starting\s+in\s+\d+\s*(?:h|hr|hrs|hours?|mins?|minutes?)|starts?\s+in\s+\d+\s*(?:h|hr|hrs|hours?|mins?|minutes?)|in\s+\d+\s*(?:hr|hrs|hours?)|doors\s+open\s+(?:at|in)|cards\s+in\s+the\s+air|esta\s+noche|hoy(?:\s+en\s+la\s+noche|\s+por\s+la\s+noche)?|empezamos\s+en\s+\d+\s*horas?|comienza\s+en\s+\d+\s*horas?|hoje(?:\s+a\s+noite)?|esta\s+noite|comeca\s+em\s+\d+\s*horas?)\b/i;

const THIS_WEEKEND_SIGNAL_RE =
  /\b(tomorrow(?:\s+night)?|this\s+(?:friday|saturday|sunday|weekend)|coming\s+weekend|friday\s+night|saturday\s+night|sunday\s+night|manana(?:\s+por\s+la\s+noche)?|este\s+(?:viernes|sabado|domingo|fin\s+de\s+semana)|proximo\s+fin\s+de\s+semana|amanha(?:\s+a\s+noite)?|neste\s+(?:sabado|domingo|fim\s+de\s+semana)|este\s+(?:sabado|domingo|fim\s+de\s+semana)|nessa\s+sexta|nesta\s+sexta)\b/i;

export function detectSocialLeadUrgency({
  text = '',
  publishedAt = null,
  referenceDate = null,
} = {}) {
  const standard = {
    urgencyTier: 'standard',
    urgencyBoost: 0,
    badgeLabel: null,
    adminTag: '',
  };

  const raw = String(text || '').trim();
  if (AGILE_PLANNING_POKER_NOISE_RE.test(raw)) {
    return standard;
  }
  const normalized = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2013\u2014]/g, '-');

  let hadPastTenseFalsePositive = false;
  const stripped = normalized
    .replace(PAST_TENSE_URGENCY_GUARD_RE, () => {
      hadPastTenseFalsePositive = true;
      return ' ';
    })
    .replace(EXTRA_PAST_TENSE_RE, () => {
      hadPastTenseFalsePositive = true;
      return ' ';
    })
    .replace(RECURRING_CADENCE_STRIP_RE, ' ');

  const hasHostIntent = HOST_URGENCY_INTENT_RE.test(stripped);

  if (hasHostIntent && URGENT_TONIGHT_SIGNAL_RE.test(stripped)) {
    return {
      urgencyTier: 'urgent_tonight',
      urgencyBoost: 18,
      badgeLabel: 'Urgent Tonight',
      adminTag: '[URGENT-TONIGHT]',
    };
  }

  if (hasHostIntent && THIS_WEEKEND_SIGNAL_RE.test(stripped)) {
    return {
      urgencyTier: 'this_weekend',
      urgencyBoost: 10,
      badgeLabel: 'This Weekend',
      adminTag: '[THIS-WEEKEND]',
    };
  }

  if (publishedAt && hasHostIntent && !hadPastTenseFalsePositive) {
    const pubMs = publishedAt instanceof Date ? publishedAt.getTime() : Date.parse(String(publishedAt));
    const refMs = referenceDate
      ? referenceDate instanceof Date
        ? referenceDate.getTime()
        : Date.parse(String(referenceDate))
      : Date.now();
    if (Number.isFinite(pubMs) && Number.isFinite(refMs)) {
      const ageMs = refMs - pubMs;
      if (ageMs >= -5 * 60 * 1000 && ageMs <= 12 * 60 * 60 * 1000) {
        return {
          urgencyTier: 'urgent_tonight',
          urgencyBoost: 18,
          badgeLabel: 'Urgent Tonight',
          adminTag: '[URGENT-TONIGHT]',
        };
      }
    }
  }

  return standard;
}

export function scoreSocialLead({
  vertical = 'home_games',
  rawText = '',
  quoteProblem = [],
  quoteWish = [],
  matchedVenueSlug = null,
  publishedAt = null,
  referenceDate = null,
} = {}) {
  const cfg = VERTICAL_CONFIG[vertical] || VERTICAL_CONFIG.home_games;
  let score = cfg.baseWhaleScore;
  let tier = cfg.defaultTier;
  const text = String(rawText || '');

  if (AGILE_PLANNING_POKER_NOISE_RE.test(text)) {
    return {
      whaleScore: 0,
      leadTier: 'rejected_noise',
      urgencyTier: 'standard',
      urgencyBoost: 0,
      isRejectedNoise: true,
    };
  }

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

  const urgency = detectSocialLeadUrgency({
    text,
    publishedAt,
    referenceDate,
  });
  score += urgency.urgencyBoost;

  return {
    whaleScore: Math.max(0, Math.min(100, Math.round(score))),
    leadTier: tier,
    urgencyTier: urgency.urgencyTier,
    urgencyBoost: urgency.urgencyBoost,
  };
}

const MONTH_PATTERNS = [
  { month: 1, re: /\b(january|jan|enero|janeiro)\b/i },
  { month: 2, re: /\b(february|feb|febrero|fevereiro)\b/i },
  { month: 3, re: /\b(march|mar|marzo|marco|março)\b/i },
  { month: 4, re: /\b(april|apr|abril)\b/i },
  {
    month: 5,
    customMay: true,
  },
  { month: 6, re: /\b(june|jun|junio|junho)\b/i },
  { month: 7, re: /\b(july|jul|julio|julho)\b/i },
  { month: 8, re: /\b(august|aug|agosto)\b/i },
  { month: 9, re: /\b(september|sept|sep|septiembre|setiembre|setembro)\b/i },
  { month: 10, re: /\b(october|oct|octubre|outubro)\b/i },
  { month: 11, re: /\b(november|nov|noviembre|novembro)\b/i },
  { month: 12, re: /\b(december|dec|diciembre|dezembro)\b/i },
];

function getChicagoCalendarYmd(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return {
      year: now.getUTCFullYear(),
      month: now.getUTCMonth() + 1,
      day: now.getUTCDate(),
      isoDate: now.toISOString().slice(0, 10),
    };
  }
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Chicago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    const year = Number(map.year);
    const month = Number(map.month);
    const day = Number(map.day);
    if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)) {
      return {
        year,
        month,
        day,
        isoDate: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      };
    }
  } catch {
    /* fall through to UTC */
  }
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    isoDate: d.toISOString().slice(0, 10),
  };
}

export function detectEventMonthAndAnniversary(rawText, explicitMonth = null, referenceDate = new Date()) {
  let month = Number.isInteger(explicitMonth) && explicitMonth >= 1 && explicitMonth <= 12 ? explicitMonth : null;
  if (!month) {
    const text = String(rawText || '');
    for (const entry of MONTH_PATTERNS) {
      if (entry.customMay) {
        const hasValidMay =
          /\b(mayo|maio)\b/i.test(text) ||
          /\b(?:in|this|next|last|every|each|annual|during|of|for|em)\s+may\b/i.test(text) ||
          /\bmay\s+(?:\d{1,2}(?:st|nd|rd|th)?|20\d{2})\b/i.test(text) ||
          /(?:[a-z0-9,;:]\s+)May\b(?!\s+(?:be|have|not|want|need|run|host|try|also|get|use|help|work)\b)/.test(text);
        if (hasValidMay) {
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

  const ct = getChicagoCalendarYmd(referenceDate);
  const ref = new Date(Date.UTC(ct.year, ct.month - 1, ct.day));
  let year = ct.year;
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

export function generateDealerCode() {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const { bytes } = randomHexBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `DEALER-${suffix}`;
}

export function generateCreatorCode() {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const { bytes } = randomHexBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `CREATOR-${suffix}`;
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

const GENERIC_ORG_PLACEHOLDER_RE =
  /^(?:unknown_author|poker_organizer|reddit_poker_host|ig_commenter|fb_commenter|youtube_poker_creator|google_news_[a-z_]+|bing_news_[a-z_]+|hn_[a-z0-9_-]+|poker_se_\d+|.+_reviewer|.+_desk|ksnv|kvue|kxan|wfaa|khou|ktla|wgn|fox\s*\d*|cbs\s*\d*|nbc\s*\d*|abc\s*\d*|associated\s+press|yahoo\s+news|msn|patch|pr\s*newswire|business\s*wire)$/i;

const EXTRACTABLE_ORG_PATTERNS = [
  /\b((?:Rotary|Lions|Kiwanis|Optimist|Exchange)\s+Club\s+of\s+[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,3})\b/,
  /\b(Junior\s+League\s+of\s+[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,3})\b/,
  /\b(Boys\s*(?:&|and)\s*Girls\s+Clubs?\s+of\s+[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,3})\b/,
  /\b(Habitat\s+for\s+Humanity(?:\s+of\s+[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,2})?)\b/,
  /\b(United\s+Way\s+of\s+[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,3})\b/,
  /\b(Knights\s+of\s+Columbus(?:\s+Council\s+#?\d+)?)\b/,
  /\b([A-Z][A-Za-z0-9.'&-]+(?:\s+[A-Z][A-Za-z0-9.'&-]+){0,3}\s+(?:VFW|Elks|American\s+Legion)(?:\s+(?:Post|Lodge)\s+#?\d+)?)\b/,
  /\b([A-Z][A-Za-z0-9.'&-]+(?:\s+[A-Z][A-Za-z0-9.'&-]+){0,4}\s+(?:Foundation|Charities|Nonprofit|Alliance|Association|Society|Coalition|Hospital|Hospice|Ministry|Ministries))\b/,
  /\b([A-Z][A-Za-z0-9.'&-]+(?:\s+[A-Z][A-Za-z0-9.'&-]+){0,3}\s+(?:Bar\s+Poker\s+League|Pub\s+Poker\s+League|Poker\s+League|Poker\s+Club|Card\s+House|Card\s+Room))\b/,
];

export function sanitizeCsvFormulaInjection(raw, maxLen = 160) {
  if (raw === null || raw === undefined) return '';
  let cleaned = String(raw)
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  while (/^[=+\-@\t\r|]/.test(cleaned)) {
    cleaned = cleaned.slice(1).trim();
  }
  return cleaned.slice(0, maxLen);
}

export function extractOrganizationTitleFromLead(arg1 = {}, arg2 = '', arg3 = '') {
  const opts =
    typeof arg1 === 'string'
      ? {
          rawText: arg1,
          authorHandle: typeof arg2 === 'string' ? arg2 : '',
          organizationName: typeof arg3 === 'string' ? arg3 : '',
        }
      : arg1 && typeof arg1 === 'object'
        ? arg1
        : {};
  const {
    organizationName = '',
    authorHandle = '',
    rawText = '',
  } = opts;
  const cleanExplicit = sanitizeCsvFormulaInjection(organizationName, 80);
  if (
    cleanExplicit.length >= 3 &&
    !GENERIC_ORG_PLACEHOLDER_RE.test(cleanExplicit) &&
    !isAggregatorPublisherOrgName(cleanExplicit) &&
    !isSyntheticGrowthRecord({ organization_name: cleanExplicit })
  ) {
    return cleanExplicit;
  }

  const plainText = String(rawText || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

  if (plainText) {
    for (const re of EXTRACTABLE_ORG_PATTERNS) {
      const m = re.exec(plainText);
      if (m && m[1]) {
        const cand = sanitizeCsvFormulaInjection(m[1], 80)
          .replace(/^(?:The|Annual|Upcoming|Local)\s+/i, '')
          .trim();
        if (
          cand.length >= 4 &&
          !GENERIC_ORG_PLACEHOLDER_RE.test(cand) &&
          !isAggregatorPublisherOrgName(cand) &&
          !isSyntheticGrowthRecord({ organization_name: cand })
        ) {
          return cand;
        }
      }
    }
  }

  const cleanHandle = sanitizeCsvFormulaInjection(String(authorHandle || '').replace(/^@+/, ''), 64);
  if (
    cleanHandle.length >= 4 &&
    /\s/.test(cleanHandle) &&
    !GENERIC_ORG_PLACEHOLDER_RE.test(cleanHandle) &&
    !isAggregatorPublisherOrgName(cleanHandle) &&
    !/^(?:http|www\.)/i.test(cleanHandle) &&
    !/\b(?:news|times|herald|tribune|gazette|chronicle|post|journal|tv|radio)\b/i.test(cleanHandle) &&
    !isSyntheticGrowthRecord({ display_name: cleanHandle })
  ) {
    return cleanHandle;
  }

  return '';
}

export function buildPersonalizedStartAssetPath(arg1 = {}, arg2 = {}) {
  const opts =
    typeof arg1 === 'string'
      ? { ...(arg2 && typeof arg2 === 'object' ? arg2 : {}), vertical: arg1 }
      : arg1 && typeof arg1 === 'object'
        ? arg1
        : {};
  const {
    vertical = 'home_games',
    organizationName = '',
    authorHandle = '',
    rawText = '',
    city = '',
    state = '',
    matchedVenueSlug = '',
    language = 'en',
    refCode = '',
  } = opts;
  const cfg = VERTICAL_CONFIG[vertical] || VERTICAL_CONFIG.home_games;
  const base = cfg.startPath;
  const sep = base.includes('?') ? '&' : '?';
  const params = new URLSearchParams();
  const cleanRef = String(refCode || '').trim();
  const cleanCity = sanitizeCsvFormulaInjection(city, 64);
  const cleanState = normalizeUsStateCode(state) || '';
  const cleanOrg = extractOrganizationTitleFromLead({
    organizationName,
    authorHandle,
    rawText,
  });
  const cleanVenue = String(matchedVenueSlug || '').trim();

  if (cleanRef) params.set('ref', cleanRef);
  if (cleanCity) params.set('city', cleanCity);
  if (cleanState) params.set('state', cleanState);
  if (cleanOrg) params.set('org', cleanOrg);
  if (cleanVenue) params.set('venue', cleanVenue);

  const normLang = normalizeGrowthLang(language);
  if (normLang === 'es' || normLang === 'pt') params.set('lang', normLang);

  const qs = params.toString();
  return qs ? `${base}${sep}${qs}` : base;
}

export function buildPrebuiltAssetPath({
  vertical = 'home_games',
  refCode,
  city = '',
  state = '',
  organizationName = '',
  authorHandle = '',
  rawText = '',
  matchedVenueSlug = '',
  language = 'en',
}) {
  return buildPersonalizedStartAssetPath({
    vertical,
    organizationName,
    authorHandle,
    rawText,
    city,
    state,
    matchedVenueSlug,
    language,
    refCode,
  });
}

export function draftLeadMessages({
  vertical = 'home_games',
  language = 'en',
  quoteProblem = [],
  quoteWish = [],
  city = '',
  state = '',
  organizationName = '',
  authorHandle = '',
  rawText = '',
  matchedVenueName = '',
  matchedVenueSlug = '',
  refCode = '',
}) {
  const cfg = VERTICAL_CONFIG[vertical] || VERTICAL_CONFIG.home_games;
  const normLang = normalizeGrowthLang(language);
  const anchorQuote = (quoteProblem[0] || quoteWish[0] || '').slice(0, 95);
  const assetPath = buildPersonalizedStartAssetPath({
    vertical,
    organizationName,
    authorHandle,
    rawText,
    refCode,
    city,
    state,
    matchedVenueSlug,
    language: normLang,
  });

  if (normLang === 'es') {
    const quoteClause = anchorQuote ? `Mencionaste "${anchorQuote}" y es super comun. ` : '';
    const localClause = matchedVenueName
      ? `En ${city || 'tu zona'} tambien tenemos ${matchedVenueName} en nuestro directorio. `
      : '';
    return {
      prebuiltAssetPath: assetPath,
      publicKeywordReply: `${quoteClause}Tenemos una herramienta sin costo para esto (${cfg.offerHookEs}). Responde o envia DM con la palabra ${cfg.keyword} a @Smarter.Poker y te pasamos el enlace directo.`,
      outreachMessage: `${quoteClause}${localClause}En Smarter.Poker armamos exactamente esto sin costo: ${cfg.offerHookEs}. Quieres que te pase el enlace preconfigurado?`,
    };
  }

  if (normLang === 'pt') {
    const quoteClause = anchorQuote ? `Voce mencionou "${anchorQuote}" e ouvimos isso toda semana. ` : '';
    const localClause = matchedVenueName
      ? `Na regiao de ${city || 'sua cidade'} tambem listamos ${matchedVenueName} no diretorio. `
      : '';
    return {
      prebuiltAssetPath: assetPath,
      publicKeywordReply: `${quoteClause}Criamos uma ferramenta gratuita para isso (${cfg.offerHookPt}). Responda ou envie DM com a palavra ${cfg.keyword} para @Smarter.Poker para receber o link direto.`,
      outreachMessage: `${quoteClause}${localClause}No Smarter.Poker montamos exatamente isso sem custo: ${cfg.offerHookPt}. Quer que eu envie o link pronto?`,
    };
  }

  const quoteClause = anchorQuote ? `You mentioned "${anchorQuote}", and honestly we hear that every week. ` : '';
  const localClause = matchedVenueName
    ? `Right near ${city || 'you'}, players on Smarter.Poker also check ${matchedVenueName}. `
    : city
      ? `We already have active players and tools around ${city}. `
      : '';

  return {
    prebuiltAssetPath: assetPath,
    publicKeywordReply: `${quoteClause}We built a no-cost tool for this (${cfg.offerHookEn}). Reply or DM @Smarter.Poker the word ${cfg.keyword} so it lands in your main inbox with the setup link.`,
    outreachMessage: `${quoteClause}${localClause}We built a ready-to-use setup on Smarter.Poker for this (${cfg.offerHookEn}). Want me to send over your pre-built link?`,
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
    { color: 'Blue / Indigo', denom: d3, count: 7, subtotal: d3 * 7 },
    { color: 'Charcoal / Slate', denom: d4, count: 3, subtotal: d4 * 3 },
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
  prizeMode = 'cash_split',
} = {}) {
  const safePlayers = Math.max(10, Math.min(2000, Number(expectedPlayers) || 60));
  const safeBuyIn = Math.max(20, Math.min(5000, Number(buyIn) || 100));
  const safeHours = Math.max(2, Math.min(7, Number(durationHours) || 3.5));
  const safeRate = Math.max(0, Math.min(2, Number(rebuyRate) || 0.45));
  const safeSponsor = Math.max(0, Math.min(25000, Number(tableSponsorPrice) || 250));
  const isPrizeInKind = prizeMode === 'prize_in_kind';
  const safeCharityPct = isPrizeInKind ? 100 : Math.max(20, Math.min(100, Number(charityRetainPct) || 55));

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
    prizeMode: isPrizeInKind ? 'prize_in_kind' : 'cash_split',
    levelMinutes: basePlan.levelMinutes,
    startingStack: basePlan.startingStack,
    blindLevels: basePlan.blindLevels,
  };
}

export function buildGroupChatInviteLinks({
  tableCode,
  title = 'Poker Night',
  seatsTaken = 0,
  maxSeats = 9,
  siteOrigin = 'https://smarter.poker',
  inboundSmsNumber = '',
} = {}) {
  const cleanCode = String(tableCode || 'HG-DEMO01').trim().toUpperCase();
  const safeMax = Math.max(2, Math.min(2000, Number(maxSeats) || 9));
  const safeTaken = Math.max(0, Math.min(safeMax, Number(seatsTaken) || 0));
  const seatsLeft = Math.max(0, safeMax - safeTaken);
  const scanUrl = `${siteOrigin}/table-scan/${encodeURIComponent(cleanCode)}`;
  const ogInviteImageUrl = `${siteOrigin}/api/og/table-invite?code=${encodeURIComponent(cleanCode)}&title=${encodeURIComponent(title)}&taken=${safeTaken}&max=${safeMax}`;
  const seatStatusLine = seatsLeft > 0
    ? `${safeTaken} Of ${safeMax} Seats Claimed (${seatsLeft} Left + Waitlist)`
    : `Table Full (${safeMax}/${safeMax}) - Join Instant Backup Waitlist`;
  const shareCopy = `${title} - ${seatStatusLine}. Claim Your Seat & Pocket Blind Clock: ${scanUrl}`;

  const cleanSmsDest = String(inboundSmsNumber || '').replace(/[^\d+]/g, '');
  const joinBody = encodeURIComponent(`JOIN ${cleanCode}`);
  const scanToTextHref = cleanSmsDest ? `sms:${cleanSmsDest}?&body=${joinBody}` : `sms:?&body=${joinBody}`;

  return {
    tableCode: cleanCode,
    scanUrl,
    ogInviteImageUrl,
    seatsTaken: safeTaken,
    maxSeats: safeMax,
    seatsLeft,
    seatStatusLine,
    shareCopy,
    whatsappUrl: `https://wa.me/?text=${encodeURIComponent(shareCopy)}`,
    telegramUrl: `https://t.me/share/url?url=${encodeURIComponent(scanUrl)}&text=${encodeURIComponent(`${title} - ${seatStatusLine}`)}`,
    smsShareUrl: `sms:?&body=${encodeURIComponent(shareCopy)}`,
    discordCopyText: `**${title}** | ${seatStatusLine}\nClaim Seat & Live Blind Clock: ${scanUrl}`,
    scanToTextHref,
  };
}

const ALLOWED_RESCUE_FORMATS = new Set(['nlh', 'plo4', 'plo5', 'plo6', 'mixed', 'mtt']);

function normalizeRescueGameFormat(rawFormat) {
  const clean = String(rawFormat || 'nlh').trim().toLowerCase();
  if (ALLOWED_RESCUE_FORMATS.has(clean)) return clean;
  if (clean === 'plo') return 'plo4';
  if (clean.includes('plo6') || clean.includes('6-card')) return 'plo6';
  if (clean.includes('plo5') || clean.includes('5-card')) return 'plo5';
  if (clean.includes('plo') || clean.includes('omaha')) return 'plo4';
  if (clean.includes('mix') || clean.includes('horse') || clean.includes('8-game')) return 'mixed';
  if (clean.includes('mtt') || clean.includes('tourn')) return 'mtt';
  return 'nlh';
}

export function buildClubArenaRescueUrl({
  tableCode = '',
  code = '',
  gameFormat,
  format,
  game,
  preferredGame,
  playersConfirmed,
  players,
  expectedPlayers,
  fillWithAiHorses = true,
  horses,
  title = '',
  eventTitle = '',
} = {}) {
  const params = new URLSearchParams();
  params.set('rescue', '1');
  const resolvedTable = String(tableCode || code || '').trim().toUpperCase();
  if (resolvedTable) params.set('table', resolvedTable);
  const resolvedFormat = gameFormat ?? format ?? game ?? preferredGame ?? 'nlh';
  params.set('format', normalizeRescueGameFormat(resolvedFormat));
  const rawPlayers = playersConfirmed ?? players ?? expectedPlayers ?? 4;
  const safePlayers = Math.max(2, Math.min(200, Math.round(Number(rawPlayers) || 4)));
  params.set('players', String(safePlayers));
  const resolvedHorses = horses !== undefined ? Boolean(horses) : Boolean(fillWithAiHorses);
  params.set('horses', resolvedHorses ? '1' : '0');
  params.set('auto', '1');
  const rawTitle = String(title || eventTitle || '')
    .replace(/[\u0000-\u001F\u007F\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (rawTitle) params.set('title', rawTitle);
  return `/hub/club-arena?${params.toString()}`;
}

export function buildClubArenaWarmupUrl({
  tableCode = '',
  code = '',
  format,
  gameFormat,
  game,
  preferredGame,
  maxSeats,
  players,
  expectedPlayers,
  includeHorses = true,
  horses,
  eventTitle = '',
  title = '',
} = {}) {
  const params = new URLSearchParams();
  params.set('warmup', '1');
  params.set('auto', '1');
  const resolvedTable = String(tableCode || code || '').trim().toUpperCase();
  if (resolvedTable) params.set('table', resolvedTable);
  const resolvedFormat = format ?? gameFormat ?? game ?? preferredGame ?? 'nlh';
  params.set('format', normalizeRescueGameFormat(resolvedFormat));
  const rawPlayers = maxSeats ?? players ?? expectedPlayers ?? 9;
  const safePlayers = Math.max(2, Math.min(200, Math.round(Number(rawPlayers) || 9)));
  params.set('players', String(safePlayers));
  const resolvedHorses = horses !== undefined ? Boolean(horses) : Boolean(includeHorses);
  params.set('horses', resolvedHorses ? '1' : '0');
  const rawTitle = String(eventTitle || title || '')
    .replace(/[\u0000-\u001F\u007F\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (rawTitle) params.set('title', rawTitle);
  return `https://smarter.poker/hub/club-arena/?${params.toString()}`;
}

export function buildGrowthToolJsonLd({
  name,
  description,
  canonicalPath,
  faqs = [],
} = {}) {
  const url = `https://smarter.poker${canonicalPath || '/start'}`;
  const graph = [
    {
      '@type': 'SoftwareApplication',
      name: name || 'Smarter.Poker Host & Tournament Planner',
      applicationCategory: 'GameApplication',
      operatingSystem: 'Web Browser, iOS, Android, Smart TV',
      url,
      description: description || 'Interactive Poker Chip Calculator, Full-Screen TV Blind Clock, And Printable QR Table-Tent Suite.',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
    },
  ];
  if (Array.isArray(faqs) && faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: faqs.map((f) => ({
        '@type': 'Question',
        name: f.q || f.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: f.a || f.answer,
        },
      })),
    });
  }
  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

/**
 * What Google is told. Only an event whose organizer stated its date is an Event, and only a stated
 * buy-in is an Offer. Anything else returns null and the page carries no event data (2027-01-02:
 * an empty date used to become the 15th of a guessed month, and an empty buy-in $100 in stock).
 */
export function buildCharityEventJsonLd(event) {
  const startDate = String(event?.event_date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(startDate) || !event.slug || !event.organization_name || isHeadlineListing(event)) {
    return null;
  }
  const buyIn = statedDollars(event.suggested_buyin_dollars);
  const url = `https://smarter.poker/charity/${event.slug}`;
  const locationName = [event.city, event.state].filter(Boolean).join(', ') || 'United States';
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.event_title || `${event.organization_name} Poker Fundraiser`,
    startDate,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
    url,
    description: `Charity Poker Fundraiser Benefiting ${event.organization_name}.${buyIn ? ` Suggested Donation Buy-In $${buyIn}.` : ''}`,
    organizer: {
      '@type': 'Organization',
      name: event.organization_name,
      url,
    },
    location: {
      '@type': 'Place',
      name: locationName,
      address: {
        '@type': 'PostalAddress',
        ...(event.city ? { addressLocality: event.city } : {}),
        ...(event.state ? { addressRegion: event.state } : {}),
        addressCountry: 'US',
      },
    },
    ...(buyIn
      ? {
          offers: {
            '@type': 'Offer',
            url,
            price: String(buyIn),
            priceCurrency: 'USD',
            availability: 'https://schema.org/InStock',
          },
        }
      : {}),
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
          permalinkUrl: sanitizeHttpUrl(val.permalink_url || val.media?.permalink) || null,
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
          permalinkUrl: sanitizeHttpUrl(val.permalink_url || val.post?.permalink_url) || null,
        });
      }
    }
  }
  return events;
}

export const BAR_LEAGUE_POINTS_SCALE = Object.freeze([100, 80, 68, 58, 50, 44, 38, 34, 30, 26]);

export function computeLeaguePlayoffCutline(standings = [], qualifyingSpots = 9) {
  const spots = Math.max(1, Math.min(500, Math.round(Number(qualifyingSpots) || 9)));
  const list = (Array.isArray(standings) ? standings : []).filter(
    (r) => r && typeof r === 'object'
  );
  const getPoints = (r) =>
    Math.max(0, Math.round(Number(r.season_points ?? r.seasonPoints ?? r.points ?? 0) || 0));
  const getWins = (r) =>
    Math.max(0, Math.round(Number(r.wins_count ?? r.winsCount ?? r.wins ?? 0) || 0));
  const getPodiums = (r) =>
    Math.max(0, Math.round(Number(r.podiums_count ?? r.podiumsCount ?? r.podiums ?? 0) || 0));
  const getBounties = (r) =>
    Math.max(0, Math.round(Number(r.bounties_won ?? r.bountiesWon ?? r.bounties ?? 0) || 0));

  const sorted = [...list].sort(
    (a, b) =>
      getPoints(b) - getPoints(a) ||
      getWins(b) - getWins(a) ||
      getPodiums(b) - getPodiums(a) ||
      getBounties(b) - getBounties(a)
  );

  const cutlinePoints = sorted.length >= spots ? getPoints(sorted[spots - 1]) : 0;

  const annotated = sorted.map((row, idx) => {
    const rank = idx + 1;
    const rowPoints = getPoints(row);
    const inPlayoffPosition = rank <= spots;
    const pointsFromCutline = inPlayoffPosition
      ? rowPoints - cutlinePoints
      : cutlinePoints - rowPoints + 1;
    const { claimed_user_id: _omitClaimedUid, claimed_at: _omitClaimedAt, isClaimed: _omitClaimed, ...publicRow } = row;
    void _omitClaimedUid;
    void _omitClaimedAt;
    void _omitClaimed;
    return {
      ...publicRow,
      rank,
      inPlayoffPosition,
      pointsFromCutline,
    };
  });

  Object.defineProperties(annotated, {
    qualifyingSpots: { value: spots, enumerable: false },
    cutlinePoints: { value: cutlinePoints, enumerable: false },
    standings: { value: annotated, enumerable: false },
    rows: { value: annotated, enumerable: false },
  });

  return annotated;
}

export function formatWeeklyLeagueSocialPost({
  leagueCode,
  leagueTitle,
  seasonLabel,
  circuitCode,
  qualifyingSpots = 9,
  standings = [],
} = {}) {
  const cleanCode =
    normalizeTableCode(leagueCode) ||
    String(leagueCode || 'BL-SEASON')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '') ||
    'BL-SEASON';
  const cleanTitle = String(leagueTitle || `Smarter.Poker League (${cleanCode})`)
    .replace(/[\u2013\u2014]/g, '-')
    .trim();
  const cleanSeason = String(seasonLabel || 'Active Season')
    .replace(/[\u2013\u2014]/g, '-')
    .trim();
  const cleanCircuit = normalizeCircuitCode(circuitCode);
  const spots = Math.max(1, Math.min(500, Math.round(Number(qualifyingSpots) || 9)));
  const annotated = computeLeaguePlayoffCutline(standings, spots);
  const top10 = annotated.slice(0, 10);
  const checkInUrl = `https://smarter.poker/table-scan/${cleanCode}`;
  const standingsUrl = `https://smarter.poker/league/${cleanCode}`;

  const headerParts = [cleanTitle, cleanSeason];
  if (cleanCircuit) headerParts.push(`Circuit: ${cleanCircuit}`);

  const lines = [
    `${headerParts.join(' | ')} - Weekly Top-10 Standings`,
    `Championship Playoff Cutline: Top ${spots} Qualify (${annotated.cutlinePoints} pts)`,
    '',
  ];

  if (top10.length === 0) {
    lines.push('Standings Open - Next Game Night Points Up For Grabs!');
  } else {
    for (const row of top10) {
      const playerName = String(
        row.display_name ?? row.displayName ?? row.player_name ?? row.player_key ?? `Player ${row.rank}`
      )
        .replace(/[\u2013\u2014]/g, '-')
        .trim();
      const pts = Math.max(0, Math.round(Number(row.season_points ?? row.seasonPoints ?? row.points ?? 0) || 0));
      const wins = Math.max(0, Math.round(Number(row.wins_count ?? row.winsCount ?? row.wins ?? 0) || 0));
      const bounties = Math.max(0, Math.round(Number(row.bounties_won ?? row.bountiesWon ?? row.bounties ?? 0) || 0));
      const statSuffix = bounties > 0 ? ` (${wins}W, ${bounties} KOs)` : ` (${wins}W)`;
      lines.push(`#${row.rank} ${playerName} - ${pts} pts${statSuffix}`);
      if (row.rank === spots && spots < top10.length) {
        lines.push(`--- TOP ${spots} PLAYOFF CUTLINE (${annotated.cutlinePoints} PTS) ---`);
      }
    }
    if (spots >= top10.length) {
      lines.push(`--- TOP ${spots} PLAYOFF CUTLINE (${annotated.cutlinePoints} PTS) ---`);
    }
  }

  lines.push('');
  lines.push(`Full Season Standings: ${standingsUrl}`);
  lines.push(`Next Game Seat Check-In & Pocket Blind Clock: ${checkInUrl}`);

  return lines.join('\n').replace(/[\u2013\u2014]/g, '-');
}

function escapeLeagueCsvCell(raw) {
  if (raw === null || raw === undefined) return '';
  let str = String(raw).replace(/\r\n|\r|\n/g, ' ').replace(/[\u2013\u2014]/g, '-');
  if (/^[=+\-@\t\r]/.test(str) || /^\s+[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatLeagueStandingsCsv(standings = []) {
  const list = Array.isArray(standings) ? standings : [];
  const hasAnnotatedCutline = list.some(
    (r) => typeof r?.inPlayoffPosition === 'boolean' || typeof r?.in_playoff_position === 'boolean'
  );
  const rows = hasAnnotatedCutline ? list : computeLeaguePlayoffCutline(list, 9);
  const csvLines = [
    'rank,player_name,season_points,wins,podiums,bounties,games_played,in_playoff_position',
  ];

  rows.forEach((r, idx) => {
    if (!r || typeof r !== 'object') return;
    const rank = Number(r.rank) > 0 ? Math.round(Number(r.rank)) : idx + 1;
    const playerName =
      r.player_name ?? r.display_name ?? r.displayName ?? r.player_key ?? r.playerKey ?? `Player ${rank}`;
    const seasonPoints = Math.max(
      0,
      Math.round(Number(r.season_points ?? r.seasonPoints ?? r.points ?? 0) || 0)
    );
    const wins = Math.max(0, Math.round(Number(r.wins_count ?? r.winsCount ?? r.wins ?? 0) || 0));
    const podiums = Math.max(
      0,
      Math.round(Number(r.podiums_count ?? r.podiumsCount ?? r.podiums ?? 0) || 0)
    );
    const bounties = Math.max(
      0,
      Math.round(Number(r.bounties_won ?? r.bountiesWon ?? r.bounties ?? 0) || 0)
    );
    const gamesPlayed = Math.max(
      0,
      Math.round(Number(r.games_played ?? r.gamesPlayed ?? 0) || 0)
    );
    const inPlayoff = Boolean(r.inPlayoffPosition ?? r.in_playoff_position) ? 'true' : 'false';

    csvLines.push(
      [
        escapeLeagueCsvCell(rank),
        escapeLeagueCsvCell(playerName),
        escapeLeagueCsvCell(seasonPoints),
        escapeLeagueCsvCell(wins),
        escapeLeagueCsvCell(podiums),
        escapeLeagueCsvCell(bounties),
        escapeLeagueCsvCell(gamesPlayed),
        escapeLeagueCsvCell(inPlayoff),
      ].join(',')
    );
  });

  return `${csvLines.join('\r\n')}\r\n`;
}

export function calculateLeaguePoints({
  finishPlace = null,
  totalEntrants = 18,
  bountiesWon = 0,
  bountyPointsEach = 5,
  participationPoints = 10,
} = {}) {
  const safeEntrants = Math.max(2, Math.min(2000, Math.round(Number(totalEntrants) || 18)));
  const safeBounties = Math.max(0, Math.min(500, Math.round(Number(bountiesWon) || 0)));
  const safeBountyPts = Math.max(0, Math.min(100, Math.round(Number(bountyPointsEach) || 5)));
  const safePartPts = Math.max(0, Math.min(100, Math.round(Number(participationPoints) || 10)));
  const place = finishPlace !== null && finishPlace !== undefined && Number(finishPlace) >= 1
    ? Math.round(Number(finishPlace))
    : null;

  let placementPoints = 0;
  if (place !== null) {
    if (place <= BAR_LEAGUE_POINTS_SCALE.length) {
      const fieldMultiplier = safeEntrants >= 36 ? 1.25 : safeEntrants >= 20 ? 1.1 : 1.0;
      placementPoints = Math.round(BAR_LEAGUE_POINTS_SCALE[place - 1] * fieldMultiplier);
    } else if (place <= Math.ceil(safeEntrants * 0.5)) {
      placementPoints = 15;
    }
  }

  const bountyPoints = safeBounties * safeBountyPts;
  const totalPoints = safePartPts + placementPoints + bountyPoints;

  return {
    finishPlace: place,
    totalEntrants: safeEntrants,
    participationPoints: safePartPts,
    placementPoints,
    bountiesWon: safeBounties,
    bountyPoints,
    totalPoints,
  };
}

export function calculateBarLeaguePlan({
  venuesCount = 1,
  nightsPerWeek = 2,
  avgPlayersPerNight = 28,
  seasonWeeks = 10,
  nightlyBarGiftCard = 75,
  championshipPrizePool = 1000,
  avgPatronSpendUsd = 28,
} = {}) {
  const safeVenues = Math.max(1, Math.min(100, Math.round(Number(venuesCount) || 1)));
  const safeNights = Math.max(1, Math.min(7, Math.round(Number(nightsPerWeek) || 2)));
  const safePlayers = Math.max(6, Math.min(300, Math.round(Number(avgPlayersPerNight) || 28)));
  const safeWeeks = Math.max(4, Math.min(52, Math.round(Number(seasonWeeks) || 10)));
  const safeGiftCard = Math.max(0, Math.min(5000, Math.round(Number(nightlyBarGiftCard) || 75)));
  const safeChampPool = Math.max(0, Math.min(100000, Math.round(Number(championshipPrizePool) || 1000)));
  const safeSpend = Math.max(10, Math.min(250, Math.round(Number(avgPatronSpendUsd) || 28)));

  const tablesPerNight = Math.max(1, Math.ceil(safePlayers / 9));
  const totalGamesInSeason = safeVenues * safeNights * safeWeeks;
  const totalPlayerCheckIns = totalGamesInSeason * safePlayers;
  const estimatedNightlyBarSales = safePlayers * safeSpend;
  const estimatedSeasonBarRevenue = totalPlayerCheckIns * safeSpend;
  const totalSeasonPrizeCost = totalGamesInSeason * safeGiftCard + safeChampPool;
  const fastPubPlan = calculateHomeGamePlan({
    players: safePlayers,
    buyIn: 20,
    durationHours: 2.5,
    smallestChip: 100,
    rebuysExpected: 0,
  });

  const pointsTable = BAR_LEAGUE_POINTS_SCALE.map((pts, idx) => ({
    place: idx + 1,
    basePoints: pts,
    withParticipation: pts + 10,
  }));

  return {
    venuesCount: safeVenues,
    nightsPerWeek: safeNights,
    avgPlayersPerNight: safePlayers,
    tablesPerNight,
    seasonWeeks: safeWeeks,
    totalGamesInSeason,
    totalPlayerCheckIns,
    nightlyBarGiftCard: safeGiftCard,
    championshipPrizePool: safeChampPool,
    totalSeasonPrizeCost,
    avgPatronSpendUsd: safeSpend,
    estimatedNightlyBarSales,
    estimatedSeasonBarRevenue,
    targetDurationHours: 2.5,
    levelMinutes: fastPubPlan.levelMinutes,
    startingStack: fastPubPlan.startingStack,
    blindLevels: fastPubPlan.blindLevels,
    pointsTable,
  };
}

export function assignAndBalanceMultiTableSeats({
  existingAssignments = [],
  newPlayer = null,
  bustedPlayerKeys = [],
  maxPerTable = 9,
} = {}) {
  const safeMax = Math.max(2, Math.min(10, Math.round(Number(maxPerTable) || 9)));
  const bustedSet = new Set(
    (Array.isArray(bustedPlayerKeys) ? bustedPlayerKeys : [])
      .map((k) => String(k || '').trim().toLowerCase())
      .filter(Boolean)
  );

  const active = [];
  const seenKeys = new Set();
  for (const raw of Array.isArray(existingAssignments) ? existingAssignments : []) {
    if (!raw || typeof raw !== 'object') continue;
    const playerKey = String(raw.playerKey || raw.contactKey || raw.displayName || '')
      .trim()
      .toLowerCase();
    if (!playerKey || bustedSet.has(playerKey) || seenKeys.has(playerKey)) continue;
    seenKeys.add(playerKey);
    active.push({
      playerKey,
      displayName: String(raw.displayName || raw.player || raw.playerKey || 'Player').trim().slice(0, 80),
      tableNumber: Math.max(1, Math.round(Number(raw.tableNumber) || 1)),
      seatNumber: Math.max(1, Math.min(safeMax, Math.round(Number(raw.seatNumber) || 1))),
    });
  }

  let newlySeated = null;
  if (newPlayer && typeof newPlayer === 'object') {
    const newKey = String(newPlayer.playerKey || newPlayer.contactKey || newPlayer.displayName || '')
      .trim()
      .toLowerCase();
    const newName = String(newPlayer.displayName || newPlayer.player || 'Player').trim().slice(0, 80);
    if (newKey && !bustedSet.has(newKey)) {
      const existingMatch = active.find((a) => a.playerKey === newKey);
      if (existingMatch) {
        newlySeated = { ...existingMatch };
      } else {
        const nextTotal = active.length + 1;
        const targetTables = Math.max(1, Math.ceil(nextTotal / safeMax));
        const byTable = new Map();
        for (let t = 1; t <= targetTables; t += 1) byTable.set(t, []);
        for (const a of active) {
          if (!byTable.has(a.tableNumber)) byTable.set(a.tableNumber, []);
          byTable.get(a.tableNumber).push(a);
        }
        let bestTable = 1;
        let minOccupancy = Infinity;
        for (const [tNum, list] of byTable.entries()) {
          if (list.length < safeMax && list.length < minOccupancy) {
            minOccupancy = list.length;
            bestTable = tNum;
          }
        }
        const occupiedSeats = new Set((byTable.get(bestTable) || []).map((p) => p.seatNumber));
        let chosenSeat = 1;
        for (let s = 1; s <= safeMax; s += 1) {
          if (!occupiedSeats.has(s)) {
            chosenSeat = s;
            break;
          }
        }
        newlySeated = {
          playerKey: newKey,
          displayName: newName,
          tableNumber: bestTable,
          seatNumber: chosenSeat,
        };
        active.push(newlySeated);
      }
    }
  }

  if (active.length === 0) {
    return {
      totalSeated: 0,
      maxPerTable: safeMax,
      activeTablesCount: 0,
      newlySeated: null,
      brokenTables: [],
      moves: [],
      assignments: [],
      tables: [],
    };
  }

  const requiredTables = Math.max(1, Math.ceil(active.length / safeMax));
  const tableMap = new Map();
  for (let t = 1; t <= requiredTables; t += 1) tableMap.set(t, []);

  const overflowPool = [];
  const brokenTablesSet = new Set();

  for (const p of active) {
    if (p.tableNumber > requiredTables) {
      brokenTablesSet.add(p.tableNumber);
      overflowPool.push(p);
    } else {
      const bucket = tableMap.get(p.tableNumber);
      const seatTaken = bucket.some((x) => x.seatNumber === p.seatNumber);
      if (bucket.length < safeMax && !seatTaken) {
        bucket.push({ ...p });
      } else {
        overflowPool.push(p);
      }
    }
  }

  const moves = [];
  const placeIntoLeastLoadedTable = (playerObj, fromTable, fromSeat, reason) => {
    let destTable = 1;
    let lowest = Infinity;
    for (let t = 1; t <= requiredTables; t += 1) {
      const list = tableMap.get(t);
      if (list.length < safeMax && list.length < lowest) {
        lowest = list.length;
        destTable = t;
      }
    }
    const list = tableMap.get(destTable);
    const taken = new Set(list.map((x) => x.seatNumber));
    let destSeat = 1;
    for (let s = 1; s <= safeMax; s += 1) {
      if (!taken.has(s)) {
        destSeat = s;
        break;
      }
    }
    const updated = {
      playerKey: playerObj.playerKey,
      displayName: playerObj.displayName,
      tableNumber: destTable,
      seatNumber: destSeat,
    };
    list.push(updated);
    if (fromTable !== destTable || fromSeat !== destSeat) {
      moves.push({
        playerKey: updated.playerKey,
        displayName: updated.displayName,
        fromTable,
        fromSeat,
        toTable: destTable,
        toSeat: destSeat,
        reason,
      });
    }
  };

  for (const p of overflowPool) {
    placeIntoLeastLoadedTable(
      p,
      p.tableNumber,
      p.seatNumber,
      p.tableNumber > requiredTables ? 'table_break' : 'seat_conflict'
    );
  }

  // Balance tables within +-1 player difference
  let guard = 0;
  while (guard < 200) {
    guard += 1;
    let maxT = 1;
    let minT = 1;
    for (let t = 1; t <= requiredTables; t += 1) {
      if (tableMap.get(t).length > tableMap.get(maxT).length) maxT = t;
      if (tableMap.get(t).length < tableMap.get(minT).length) minT = t;
    }
    if (tableMap.get(maxT).length - tableMap.get(minT).length <= 1) break;
    const donorList = tableMap.get(maxT);
    donorList.sort((a, b) => b.seatNumber - a.seatNumber);
    const movedPlayer = donorList.shift();
    placeIntoLeastLoadedTable(movedPlayer, maxT, movedPlayer.seatNumber, 'table_balance');
  }

  const tables = [];
  const assignments = [];
  for (let t = 1; t <= requiredTables; t += 1) {
    const seats = tableMap.get(t).sort((a, b) => a.seatNumber - b.seatNumber);
    tables.push({ tableNumber: t, seats });
    for (const s of seats) assignments.push(s);
  }

  if (newlySeated) {
    const finalNew = assignments.find((a) => a.playerKey === newlySeated.playerKey);
    if (finalNew) newlySeated = { ...finalNew };
  }

  return {
    totalSeated: assignments.length,
    maxPerTable: safeMax,
    activeTablesCount: requiredTables,
    newlySeated,
    brokenTables: [...brokenTablesSet].sort((a, b) => a - b),
    moves,
    assignments,
    tables,
  };
}

export function resolveGrowthAttributionUtms({
  query = {},
  firstTouch = null,
  defaultSource = '',
  defaultMedium = '',
  defaultCampaign = '',
} = {}) {
  const q = query && typeof query === 'object' ? query : {};
  const ft = firstTouch && typeof firstTouch === 'object' ? firstTouch : {};
  const pick = (qVal, ftVal, fallback = '') => {
    const a = typeof qVal === 'string' ? qVal.trim() : '';
    if (a) return a.slice(0, 120);
    const b = typeof ftVal === 'string' ? ftVal.trim() : '';
    if (b) return b.slice(0, 120);
    return fallback ? String(fallback).trim().slice(0, 120) : undefined;
  };
  return {
    utmSource: pick(q.utm_source, ft.acquisition_utm_source || ft.utm_source, defaultSource),
    utmMedium: pick(q.utm_medium, ft.acquisition_utm_medium || ft.utm_medium, defaultMedium),
    utmCampaign: pick(q.utm_campaign, ft.acquisition_utm_campaign || ft.utm_campaign, defaultCampaign),
    utmContent: pick(q.utm_content, ft.acquisition_utm_content || ft.utm_content, ''),
  };
}

export function buildPoweredByOrganizerUrl({
  surface = 'artifact',
  vertical = 'home_games',
  code = '',
  siteOrigin = 'https://smarter.poker',
} = {}) {
  const cleanSurface = String(surface || 'artifact').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'artifact';
  const cleanVert = String(vertical || 'home_games').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'home_games';
  const params = new URLSearchParams({
    utm_source: 'powered_by',
    utm_medium: cleanSurface,
    utm_campaign: cleanVert,
  });
  if (code) params.set('utm_content', String(code).trim().toUpperCase().slice(0, 24));
  return `${siteOrigin}/start/hub?${params.toString()}`;
}

export function buildViralUnlockRewardPack({
  tableCode = 'HG-LIVE01',
  hostName = 'Poker Night',
  gameFormat = 'NLH',
} = {}) {
  const cleanCode = String(tableCode || 'HG-LIVE01').trim().toUpperCase();
  const fmt = String(gameFormat || 'NLH').toUpperCase();
  return {
    tableCode: cleanCode,
    hostName,
    gameFormat: fmt,
    headline: '2-Invite Host & Player Table Pack Unlocked',
    tdaHouseRules: [
      'Big Blind Ante Posts First: Big Blind Covers Its Blind Before The Ante If All-In Short.',
      'Verbal Declarations In Turn Are Binding; Chips Released Without Declaration Must Meet Minimum Raise Threshold (50% Rule).',
      'One Player To A Hand: No Showing Or Discussing Folded Cards While Action Remains Live.',
      'String Bets Are Not Permitted: Announce Raise Amount Clearly Or Move Chips Forward In One Clean Motion.',
      'Odd Chips On Split Pots Go To First Seat Left Of The Button (Or High Card By Suit Only On Color-Ups).',
      'Phones Off The Felt Once Hole Cards Are Looked At; Show All Cards Promptly To Claim The Pot At Showdown.',
    ],
    preflopQuickRanges: {
      earlyPosition9Max: '77+, ATs+, KQs, AJo+ (~11% Opening Frequency)',
      cutoff6Max: '22+, A2s+, K8s+, Q9s+, J9s+, T8s+, 98s, 87s, 76s, A9o+, KTo+, QJo (~27%)',
      button6Max: '22+, A2s+, K2s+, Q5s+, J7s+, T7s+, 97s+, 86s+, 75s+, 65s, 54s, A2o+, K8o+, Q9o+, J9o+, T9o (~44%)',
      shortStack15BbPushHint: 'Any Pocket Pair, Any suited Ace, A7o+, K9s+, KJo+, QTs+, JTs From Late Position Unopened',
    },
    ecosystemLinks: {
      bankrollPrefillUrl: `/hub/bankroll-manager?source=table_scan&code=${encodeURIComponent(cleanCode)}&game=${encodeURIComponent(fmt)}`,
      pokerAcademyUrl: '/hub/poker-academy',
      feltLabUrl: '/hub/training/academy/felt-lab',
      dailyFreerollsUrl: '/freerolls',
      preflopChartsUrl: '/hub/preflop-charts',
    },
  };
}

const FREEMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.uk',
  'yahoo.es',
  'yahoo.com.br',
  'ymail.com',
  'rocketmail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'outlook.com',
  'hotmail.com',
  'hotmail.co.uk',
  'live.com',
  'msn.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'comcast.net',
  'att.net',
  'verizon.net',
  'sbcglobal.net',
  'cox.net',
  'charter.net',
  'gmx.com',
  'zoho.com',
  'fastmail.com',
]);

const FREEMAIL_ROOT_LABELS = new Set([
  'gmail',
  'googlemail',
  'yahoo',
  'ymail',
  'icloud',
  'outlook',
  'hotmail',
  'aol',
  'proton',
  'protonmail',
  'live',
  'msn',
  'me',
]);

const WHALE_ALERT_VERTICALS = new Set([
  'poker_clubs',
  'charities',
  'casino_vendors',
  'bar_leagues',
  'creators',
]);

const ORGANIZER_ROLE_TYPES = new Set([
  'host',
  'club_manager',
  'charity_organizer',
  'vendor_operator',
  'campus_organizer',
  'bar_league_host',
  'bar_league_director',
  'bar_owner',
  'dealer_ambassador',
  'creator_partner',
  'sponsor',
]);

const B2B_TIER_RANKS = Object.freeze({
  freemail: 0,
  corporate_custom: 1,
  b2b_club: 1,
  education_edu: 2,
  nonprofit_edu: 2,
  nonprofit_org: 3,
  government_gov: 4,
});

const SYNTHETIC_TOKEN_RE = /(?:^|[^a-z0-9])probe-|postdeploy|crest_cert/i;
const SYNTHETIC_GROWTH_RECORD_RE =
  /(?:^|[-_\s:@.+])(?:e2e|postdeploy|synthetic|crest[-_]?cert|playwright|cypress|audit[-_]?probe|qa[\s_-]?(?:walkthrough|table|test)|smoke[\s_-]?test)(?:$|[-_\s:0-9@.+])/i;
const SYNTHETIC_RECORD_EMAIL_DOMAIN_RE =
  /@(?:audit\.smarter\.poker|example\.(?:com|org|net)|test\.local|[^@\s]+\.(?:local|invalid))$/i;

export function isSyntheticGrowthRecord(rec = {}) {
  if (!rec || typeof rec !== 'object') return false;
  const tc =
    rec.tool_config && typeof rec.tool_config === 'object' && !Array.isArray(rec.tool_config)
      ? rec.tool_config
      : rec.toolConfig && typeof rec.toolConfig === 'object' && !Array.isArray(rec.toolConfig)
        ? rec.toolConfig
        : null;

  if (
    rec.isSyntheticProbe === true ||
    rec.is_synthetic_probe === true ||
    tc?.isSyntheticProbe === true
  ) {
    return true;
  }

  const cleanEmail = String(rec.email || tc?.email || '').trim().toLowerCase();
  if (cleanEmail) {
    if (
      cleanEmail.includes('@audit.smarter.poker') ||
      cleanEmail.includes('@example.com') ||
      cleanEmail.includes('@test.local') ||
      SYNTHETIC_RECORD_EMAIL_DOMAIN_RE.test(cleanEmail)
    ) {
      return true;
    }
  }

  const fieldsToScan = [
    rec.slug,
    rec.tableCode,
    rec.table_code,
    rec.league_code,
    rec.leagueCode,
    rec.organizationName,
    rec.organization_name,
    rec.venueName,
    rec.venue_name,
    rec.eventTitle,
    rec.event_title,
    rec.title,
    rec.displayName,
    rec.display_name,
    rec.contact_name,
    rec.contactName,
    rec.hostName,
    rec.cobrandVendorName,
    rec.cobrand_vendor_name,
    rec.vendorName,
    rec.circuitCode,
    rec.circuit_code,
    rec.email,
    rec.contactKey,
    rec.contact_key,
    rec.playerKey,
    rec.player_key,
    rec.name,
    rec.notes,
    tc?.eventTitle,
    tc?.cobrandVendorName,
    tc?.circuitCode,
    tc?.vendorRfpNotes,
  ];

  for (const val of fieldsToScan) {
    if (typeof val !== 'string' || !val.trim()) continue;
    const str = val.trim();
    if (SYNTHETIC_GROWTH_RECORD_RE.test(str) || SYNTHETIC_TOKEN_RE.test(str)) {
      return true;
    }
  }

  return false;
}

export function isSyntheticOrInternalEmailDomain(rawDomain = '') {
  const d = String(rawDomain || '').trim().toLowerCase().replace(/\.+$/, '');
  if (!d) return false;
  if (d === 'smarter.poker' || d.endsWith('.smarter.poker')) return true;
  if (d === 'hydra.bot' || d.endsWith('.hydra.bot')) return true;
  if (d === 'mail.tm' || d.endsWith('.mail.tm')) return true;
  if (d.startsWith('example.') || d.includes('.example.')) return true;
  if (d.endsWith('.invalid') || d.endsWith('.local')) return true;
  return false;
}

export function isSyntheticOrInternalLeadContact({
  email = '',
  displayName = '',
  organizationName = '',
  notes = '',
  slug = '',
  tableCode = '',
  userId = null,
  ownerUserId = null,
} = {}) {
  if (
    userId &&
    ownerUserId &&
    String(userId).trim() &&
    String(userId).trim() === String(ownerUserId).trim()
  ) {
    return true;
  }
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (cleanEmail) {
    if (
      cleanEmail.includes('@smarter.poker') ||
      cleanEmail.includes('.smarter.poker') ||
      cleanEmail.includes('@audit.smarter.poker') ||
      cleanEmail.includes('@example.') ||
      cleanEmail.endsWith('.invalid') ||
      cleanEmail.endsWith('.local') ||
      cleanEmail.includes('@hydra.bot') ||
      cleanEmail.includes('@mail.tm')
    ) {
      return true;
    }
    const atIdx = cleanEmail.lastIndexOf('@');
    const domain = atIdx > 0 ? cleanEmail.slice(atIdx + 1) : '';
    if (isSyntheticOrInternalEmailDomain(domain)) return true;
    if (SYNTHETIC_TOKEN_RE.test(cleanEmail) || SYNTHETIC_GROWTH_RECORD_RE.test(cleanEmail)) {
      return true;
    }
  }
  if (
    isSyntheticGrowthRecord({
      displayName,
      organizationName,
      notes,
      slug,
      tableCode,
    })
  ) {
    return true;
  }
  return false;
}

export function rankB2BDomainTier(tier) {
  return B2B_TIER_RANKS[String(tier || '').trim().toLowerCase()] ?? 0;
}

export function classifyEmailDomainTier(email = '') {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const atIdx = cleanEmail.lastIndexOf('@');
  const emailDomain =
    atIdx > 0 && atIdx < cleanEmail.length - 1
      ? cleanEmail.slice(atIdx + 1).trim().replace(/\.+$/, '')
      : null;

  let b2bDomainTier = 'freemail';
  if (emailDomain && emailDomain.includes('.')) {
    const rootLabel = emailDomain.split('.')[0] || '';
    if (isSyntheticOrInternalEmailDomain(emailDomain)) {
      b2bDomainTier = 'freemail';
    } else if (/\.(gov|mil)(\.[a-z]{2})?$/i.test(emailDomain) || /\.gob\.[a-z]{2}$/i.test(emailDomain)) {
      b2bDomainTier = 'government_gov';
    } else if (/\.edu(\.[a-z]{2})?$/i.test(emailDomain) || /\.ac\.[a-z]{2}$/i.test(emailDomain)) {
      b2bDomainTier = 'education_edu';
    } else if (/\.org(\.[a-z]{2})?$/i.test(emailDomain)) {
      b2bDomainTier = 'nonprofit_org';
    } else if (FREEMAIL_DOMAINS.has(emailDomain) || FREEMAIL_ROOT_LABELS.has(rootLabel)) {
      b2bDomainTier = 'freemail';
    } else if (!isDisposableDomain(emailDomain)) {
      b2bDomainTier = 'corporate_custom';
    }
  }
  return { emailDomain, b2bDomainTier };
}

export function classifyB2BDomainAndScore({
  email = '',
  vertical = 'home_games',
  roleType = 'player',
  organizationName = '',
  displayName = '',
  expectedPlayers = null,
  tableCount = null,
  stepCompleted = 1,
  matchedVenue = null,
} = {}) {
  const { emailDomain, b2bDomainTier } = classifyEmailDomainTier(email);
  const isSynthetic =
    isSyntheticOrInternalEmailDomain(emailDomain) ||
    isSyntheticOrInternalLeadContact({ email, displayName, organizationName });

  const cfg = VERTICAL_CONFIG[vertical] || VERTICAL_CONFIG.home_games;
  let score = cfg.baseWhaleScore || 55;

  if (!isSynthetic) {
    if (b2bDomainTier === 'nonprofit_org') score += 14;
    else if (b2bDomainTier === 'corporate_custom') score += 12;
    else if (b2bDomainTier === 'education_edu' || b2bDomainTier === 'government_gov') score += 10;
  }

  const cleanRole = String(roleType || '').trim().toLowerCase();
  const isOrganizerRole = ORGANIZER_ROLE_TYPES.has(cleanRole);
  if (cleanRole === 'host') score += 4;
  else if (isOrganizerRole) score += 6;

  const cleanOrg = String(organizationName || '').trim();
  if (cleanOrg.length >= 2) score += 4;

  const hasMatchedVenue = Boolean(
    matchedVenue &&
      typeof matchedVenue === 'object' &&
      (matchedVenue.id || matchedVenue.slug || matchedVenue.name)
  );
  if (hasMatchedVenue) score += 8;

  const numPlayers = Number(expectedPlayers);
  if (Number.isFinite(numPlayers) && numPlayers > 0) {
    if (numPlayers >= 100) score += 10;
    else if (numPlayers >= 40) score += 7;
    else if (numPlayers >= 20) score += 4;
  }

  const numTables = Number(tableCount);
  if (Number.isFinite(numTables) && numTables > 0) {
    if (numTables >= 5) score += 5;
    else if (numTables >= 2) score += 3;
  }

  const safeStep = Number(stepCompleted) >= 2 ? 2 : 1;
  if (safeStep >= 2) score += 5;

  const whaleScore = Math.max(0, Math.min(100, Math.round(score)));
  const isNonFreemailB2B = Boolean(emailDomain && b2bDomainTier !== 'freemail' && !isSynthetic);
  const isWhaleAlertEligible = isSynthetic
    ? false
    : Boolean(
        WHALE_ALERT_VERTICALS.has(vertical) ||
          isNonFreemailB2B ||
          hasMatchedVenue ||
          (Number.isFinite(numPlayers) && numPlayers >= 20) ||
          (safeStep >= 2 && (isOrganizerRole || cleanOrg.length >= 2))
      );

  return {
    emailDomain,
    b2bDomainTier,
    whaleScore,
    isWhaleAlertEligible,
  };
}

export function buildGovernanceSafeSocialDraft(lead = {}) {
  const vertical = ALLOWED_VERTICALS.includes(lead.vertical) ? lead.vertical : 'home_games';
  const cfg = VERTICAL_CONFIG[vertical] || VERTICAL_CONFIG.home_games;
  const problems = Array.isArray(lead.quote_problem)
    ? lead.quote_problem
    : Array.isArray(lead.quoteProblem)
      ? lead.quoteProblem
      : [];
  const wishes = Array.isArray(lead.quote_wish)
    ? lead.quote_wish
    : Array.isArray(lead.quoteWish)
      ? lead.quoteWish
      : [];
  const rawQuote = String(problems[0] || wishes[0] || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);

  const city = String(lead.city || '').replace(/[\u2013\u2014]/g, '-').trim();
  const venueName = String(lead.matched_venue_name || lead.matchedVenueName || '')
    .replace(/[\u2013\u2014]/g, '-')
    .trim();
  const venueSlug = String(lead.matched_venue_slug || lead.matchedVenueSlug || '').trim();
  const refCode = String(lead.ref_code || lead.refCode || '').trim();
  const assetPath =
    lead.prebuilt_asset_path ||
    lead.prebuiltAssetPath ||
    buildPrebuiltAssetPath({
      vertical,
      refCode,
      city,
      matchedVenueSlug: venueSlug,
      language: lead.language || 'en',
    });
  const fullUrl = assetPath.startsWith('http') ? assetPath : `https://smarter.poker${assetPath}`;

  const quoteSentence = rawQuote
    ? `You mentioned "${rawQuote}", which is one of the exact headaches we built this to solve. `
    : '';
  const venueSentence = venueName
    ? `Players around ${city || 'your area'} also track ${venueName} in our live directory. `
    : '';

  return (
    `Full Disclosure: I Work With Smarter.Poker. ` +
    `${quoteSentence}${venueSentence}` +
    `We offer a free browser tool for this (${cfg.offerHookEn}) with zero app install required: ${fullUrl}`
  ).replace(/[\u2013\u2014]/g, '-');
}

function escapeVcardText(raw) {
  return String(raw ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
    .trim();
}

export function buildTableVipVcard({
  tableCode = 'HG-LIVE01',
  eventTitle = '',
  smsPhone = '',
  scanUrl = '',
} = {}) {
  const cleanCode =
    String(tableCode || 'HG-LIVE01')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 24) || 'HG-LIVE01';
  const cleanTitle =
    String(eventTitle || `Smarter.Poker Table ${cleanCode}`)
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || `Smarter.Poker Table ${cleanCode}`;
  const resolvedUrl =
    sanitizeHttpUrl(scanUrl, 300) ||
    `https://smarter.poker/table-scan/${encodeURIComponent(cleanCode)}`;
  const normalizedSms = normalizePhoneE164(smsPhone);
  const noteText = normalizedSms
    ? `Live Pocket Blind Clock And Seat Waitlist: ${resolvedUrl} | Text JOIN ${cleanCode} to ${normalizedSms} for instant seat alerts.`
    : `Live Pocket Blind Clock And Seat Waitlist: ${resolvedUrl} | Text JOIN ${cleanCode} for instant seat alerts.`;

  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${escapeVcardText(`Table ${cleanCode}`)};Smarter.Poker;;;`,
    `FN:${escapeVcardText(`${cleanTitle} (${cleanCode})`)}`,
    'ORG:Smarter.Poker Live Table',
    normalizedSms ? `TEL;TYPE=CELL,VOICE,PREF:${normalizedSms}` : '',
    `URL:${resolvedUrl}`,
    `NOTE:${escapeVcardText(noteText)}`,
    'END:VCARD',
  ].filter(Boolean);

  return `${lines.join('\r\n')}\r\n`;
}

const DB_ALLOWED_VERTICALS = new Set([
  'home_games',
  'poker_clubs',
  'charities',
  'online_players',
  'casino_vendors',
  'college_corporate',
  'bar_leagues',
  'creators',
]);

const DB_ALLOWED_ROLES = new Set([
  'host',
  'club_manager',
  'charity_organizer',
  'online_player',
  'table_player',
  'vendor_operator',
  'campus_organizer',
  'bar_league_host',
  'creator_partner',
  'dealer_ambassador',
  'sponsor',
  'player',
]);

export const DB_ALLOWED_PLATFORMS = new Set([
  'facebook',
  'instagram',
  'tiktok',
  'youtube',
  'reddit',
  'stackexchange',
  'hackernews',
  'google_news',
  'bing_news',
  'twoplustwo',
  'meetup',
  'eventbrite',
  'app_store',
  'google_play',
  'linkedin',
  'x',
  'twitch',
  'kick',
  'web',
]);

export const DB_ALLOWED_SOURCE_KINDS = new Set([
  'post',
  'comment',
  'group_post',
  'listing',
  'review',
  'qa_question',
  'venue_b2b',
  'news_event',
  'forum_thread',
  'event_schema',
  'state_registry',
  'website_scrape',
  'inbound_comment',
  'inbound_keyword',
  'rss_feed',
  'charity_calendar',
  'event_feed',
  'streamer_directory',
  'bar_prospect',
  'youtube_comment',
  'manual',
]);

export function toDbGrowthVertical(vertical) {
  if (DB_ALLOWED_VERTICALS.has(vertical)) return vertical;
  return 'home_games';
}

export function toDbGrowthRoleType(roleType, vertical = 'home_games') {
  if (roleType === 'creator_partner' || vertical === 'creators') return 'creator_partner';
  if (roleType === 'bar_league_director' || roleType === 'bar_owner') return 'bar_league_host';
  if (DB_ALLOWED_ROLES.has(roleType)) return roleType;
  return 'player';
}

export function toDbSocialPlatform(platform) {
  const clean = String(platform || '').trim().toLowerCase();
  if (clean === 'twitter') return 'x';
  if (DB_ALLOWED_PLATFORMS.has(clean)) return clean;
  return 'web';
}

export function toDbSocialSourceKind(sourceKind) {
  const clean = String(sourceKind || '').trim().toLowerCase();
  if (DB_ALLOWED_SOURCE_KINDS.has(clean)) return clean;
  return 'post';
}

export function parseSocialLeadMeta(adminNotesRaw) {
  const raw = typeof adminNotesRaw === 'string' ? adminNotesRaw.trim() : '';
  if (!raw) return { note: '' };
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          ...parsed,
          note: typeof parsed.note === 'string' ? parsed.note : '',
          originalPlatform: typeof parsed.originalPlatform === 'string' ? parsed.originalPlatform : null,
          verticalSubtype: typeof parsed.verticalSubtype === 'string' ? parsed.verticalSubtype : null,
          approvalDraftText: typeof parsed.approvalDraftText === 'string' ? parsed.approvalDraftText : null,
          urgencyTier: typeof parsed.urgencyTier === 'string' ? parsed.urgencyTier : null,
          hourlyDigestIncludedAt:
            typeof parsed.hourlyDigestIncludedAt === 'string' ? parsed.hourlyDigestIncludedAt : null,
          morningPlaybookIncludedAt:
            typeof parsed.morningPlaybookIncludedAt === 'string' ? parsed.morningPlaybookIncludedAt : null,
          triageStatus: typeof parsed.triageStatus === 'string' ? parsed.triageStatus : null,
          triageSnoozedUntil: typeof parsed.triageSnoozedUntil === 'string' ? parsed.triageSnoozedUntil : null,
          nonprofitName: typeof parsed.nonprofitName === 'string' ? parsed.nonprofitName : null,
          nonprofitEin: typeof parsed.nonprofitEin === 'string' ? parsed.nonprofitEin : null,
          nonprofitRevenueDollars:
            Number.isFinite(Number(parsed.nonprofitRevenueDollars)) &&
            Number(parsed.nonprofitRevenueDollars) >= 0
              ? Math.round(Number(parsed.nonprofitRevenueDollars))
              : null,
        };
      }
    } catch {
      /* treat non-JSON string as plain operator note */
    }
  }
  let verticalSubtype = null;
  let originalPlatform = null;
  let urgencyTier = null;
  let cleanedNote = raw;
  if (/\[URGENT-TONIGHT\]/i.test(cleanedNote)) {
    urgencyTier = 'urgent_tonight';
  } else if (/\[THIS-WEEKEND\]/i.test(cleanedNote)) {
    urgencyTier = 'this_weekend';
  }
  if (/\[CREATORS\]/i.test(cleanedNote)) {
    verticalSubtype = 'creators';
    cleanedNote = cleanedNote.replace(/\[CREATORS\]\s*/gi, '').trim();
  }
  const platTag = /\[PLATFORM:\s*([a-z0-9_-]+)\]/i.exec(cleanedNote);
  if (platTag) {
    const candidatePlat = platTag[1].toLowerCase() === 'twitter' ? 'x' : platTag[1].toLowerCase();
    if (ALLOWED_PLATFORMS.includes(candidatePlat)) {
      originalPlatform = candidatePlat;
    }
    cleanedNote = cleanedNote.replace(platTag[0], '').trim();
  }
  return {
    note: cleanedNote,
    ...(verticalSubtype ? { verticalSubtype } : {}),
    ...(originalPlatform ? { originalPlatform } : {}),
    ...(urgencyTier ? { urgencyTier } : {}),
  };
}

export function serializeSocialLeadMeta(existingAdminNotes, patch = {}) {
  const base = parseSocialLeadMeta(existingAdminNotes);
  const merged = { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v !== undefined) merged[k] = v;
  }
  // Remove null/empty optional keys to keep admin_notes compact
  for (const k of Object.keys(merged)) {
    if (merged[k] === null || (k !== 'note' && merged[k] === '')) {
      delete merged[k];
    }
  }
  if (Object.keys(merged).length === 1 && Object.hasOwn(merged, 'note')) {
    return String(merged.note || '').slice(0, 2000);
  }
  return JSON.stringify(merged).slice(0, 3800);
}

export function projectCapturedLeadRow(row) {
  if (!row || typeof row !== 'object') return row;
  const tc = row.tool_config && typeof row.tool_config === 'object' && !Array.isArray(row.tool_config)
    ? row.tool_config
    : {};
  const resolvedVertical = tc.verticalSubtype === 'creators' ? 'creators' : row.vertical;
  const resolvedRole =
    tc.roleSubtype === 'creator_partner' || resolvedVertical === 'creators'
      ? 'creator_partner'
      : row.role_type;
  const cfg = VERTICAL_CONFIG[resolvedVertical] || VERTICAL_CONFIG.home_games;
  const creatorCode =
    tc.creatorCode ||
    (typeof row.dealer_referral_code === 'string' && row.dealer_referral_code.toUpperCase().startsWith('CREATOR-')
      ? row.dealer_referral_code.toUpperCase()
      : null);

  const rawColTriage = typeof row.triage_status === 'string' ? row.triage_status.trim() : '';
  const normalizedColTriage = rawColTriage === 'snooze_7d' ? 'snoozed' : rawColTriage;
  const normalizedTcTriage = tc.triageStatus === 'snooze_7d' ? 'snoozed' : (tc.triageStatus || '');
  const resolvedTriageStatus =
    normalizedColTriage === 'suppressed' || normalizedTcTriage === 'suppressed'
      ? 'suppressed'
      : normalizedColTriage === 'converted' ||
          normalizedTcTriage === 'converted' ||
          (row.converted_user_id && (!normalizedTcTriage || normalizedTcTriage === 'new'))
        ? 'converted'
        : (normalizedColTriage && normalizedColTriage !== 'new' ? normalizedColTriage : '') ||
          normalizedTcTriage ||
          normalizedColTriage ||
          'new';

  return {
    ...row,
    vertical: resolvedVertical,
    role_type: resolvedRole,
    email_domain: tc.emailDomain ?? null,
    b2b_domain_tier: tc.b2bDomainTier ?? 'freemail',
    whale_score: Number.isFinite(Number(tc.whaleScore ?? row.whale_score))
      ? Number(tc.whaleScore ?? row.whale_score)
      : cfg.baseWhaleScore,
    matched_venue_id: tc.matchedVenueId ?? null,
    matched_venue_name: tc.matchedVenueName ?? null,
    creator_referral_code: creatorCode,
    calculator_payload: tc.calculatorPayload ?? null,
    triage_status: resolvedTriageStatus,
    triage_snoozed_until: tc.triageSnoozedUntil ?? null,
    demo_preferred_window: tc.demoPreferredWindow ?? null,
    demo_requested_at: tc.demoRequestedAt ?? null,
    owner_alerted_at: tc.ownerAlertedAt ?? null,
    hourly_digest_included_at: tc.hourlyDigestIncludedAt ?? null,
    nurture_d2_sent_at: tc.nurtureD2SentAt ?? null,
    nurture_d7_sent_at: tc.nurtureD7SentAt ?? null,
    guest_recap_sent_at: tc.guestRecapSentAt ?? null,
    last_reengaged_at: tc.lastReengagedAt ?? null,
    reengage_count: Number(tc.reengageCount || 0),
    reengage_alerted_at: tc.reengageAlertedAt ?? null,
    first_touch_utm: tc.firstTouchUtm ?? null,
    circuit_code: normalizeCircuitCode(tc.circuitCode) || null,
    is_public_league: Boolean(tc.isPublicLeague),
    league_city: tc.leagueCity ?? null,
    league_state: tc.leagueState ?? null,
    qualifying_spots: Number.isFinite(Number(tc.qualifyingSpots))
      ? Math.max(1, Math.min(500, Math.round(Number(tc.qualifyingSpots))))
      : 9,
    championship_date: tc.championshipDate ?? null,
    step1_recovery_sent_at: row.step1_recovery_sent_at ?? tc.step1RecoverySentAt ?? null,
    vendor_rfp_requested: Boolean(row.vendor_rfp_requested || tc.requestVendorRfp),
    vendor_rfp_matched_at: row.vendor_rfp_matched_at ?? tc.vendorRfpMatchedAt ?? null,
    merged_into_lead_id: tc.mergedIntoLeadId ?? null,
    merged_lead_ids: Array.isArray(tc.mergedLeadIds) ? tc.mergedLeadIds : [],
    merged_table_codes: Array.isArray(tc.mergedTableCodes) ? tc.mergedTableCodes : [],
    is_autonomous_scraped: isAutonomousScraperCapturedRow(row),
    inbound_sms_replies: Array.isArray(tc.inboundSmsReplies) ? tc.inboundSmsReplies : [],
    inbound_email_replies: Array.isArray(tc.inboundEmailReplies) ? tc.inboundEmailReplies : [],
    outbound_followups: Array.isArray(tc.outboundFollowups) ? tc.outboundFollowups : [],
  };
}

export function calculateCasinoVendorPlan({
  tablesInFleet = 10,
  eventsPerMonth = 6,
  avgGuestsPerTable = 9,
  eventDurationHours = 3.5,
  rentalRatePerTableUsd = 275,
} = {}) {
  const safeTables = Math.max(1, Math.min(200, Math.round(Number(tablesInFleet) || 10)));
  const safeEvents = Math.max(1, Math.min(120, Math.round(Number(eventsPerMonth) || 6)));
  const safeGuestsPerTable = Math.max(4, Math.min(10, Math.round(Number(avgGuestsPerTable) || 9)));
  const safeHours = Math.max(2, Math.min(8, Number(eventDurationHours) || 3.5));
  const safeRate = Math.max(50, Math.min(5000, Math.round(Number(rentalRatePerTableUsd) || 275)));

  const playersPerEvent = safeTables * safeGuestsPerTable;
  const dealersNeededPerEvent = safeTables + Math.max(1, Math.floor(safeTables / 5));
  const monthlyPlayerScans = playersPerEvent * safeEvents;
  const estimatedMonthlyRentalGrossUsd = safeTables * safeRate * safeEvents;
  const basePlan = calculateHomeGamePlan({
    players: Math.min(180, playersPerEvent),
    buyIn: 100,
    durationHours: safeHours,
    smallestChip: 100,
    rebuysExpected: 0,
  });

  return {
    tablesInFleet: safeTables,
    eventsPerMonth: safeEvents,
    playersPerEvent,
    dealersNeededPerEvent,
    monthlyPlayerScans,
    rentalRatePerTableUsd: safeRate,
    estimatedMonthlyRentalGrossUsd,
    eventDurationHours: safeHours,
    levelMinutes: basePlan.levelMinutes,
    startingStack: basePlan.startingStack,
    blindLevels: basePlan.blindLevels,
  };
}

export function calculateCampusLeaguePlan({
  activeMembers = 36,
  eventsPerSemester = 8,
  durationHours = 2.5,
  championshipSeats = 9,
} = {}) {
  const safeMembers = Math.max(6, Math.min(1000, Math.round(Number(activeMembers) || 36)));
  const safeEvents = Math.max(2, Math.min(40, Math.round(Number(eventsPerSemester) || 8)));
  const safeHours = Math.max(1.5, Math.min(6, Number(durationHours) || 2.5));
  const safeFinalSeats = Math.max(2, Math.min(27, Math.round(Number(championshipSeats) || 9)));

  const tablesPerEvent = Math.max(1, Math.ceil(safeMembers / 9));
  const totalSemesterEntries = safeMembers * safeEvents;
  const firstPlaceSamplePoints = Math.round(100 * Math.sqrt(safeMembers / 1));
  const thirdPlaceSamplePoints = Math.round(100 * Math.sqrt(safeMembers / 3));
  const basePlan = calculateHomeGamePlan({
    players: Math.min(180, safeMembers),
    buyIn: 20,
    durationHours: safeHours,
    smallestChip: 25,
    rebuysExpected: 0,
  });

  return {
    activeMembers: safeMembers,
    tablesPerEvent,
    eventsPerSemester: safeEvents,
    totalSemesterEntries,
    championshipSeats: safeFinalSeats,
    pointsFormula: '100 * sqrt(Field / Finish)',
    firstPlaceSamplePoints,
    thirdPlaceSamplePoints,
    durationHours: safeHours,
    levelMinutes: basePlan.levelMinutes,
    startingStack: basePlan.startingStack,
    blindLevels: basePlan.blindLevels,
  };
}

const MARKDOWN_PAGE_KEY_ALIASES = Object.freeze({
  hub: 'hub',
  '/start/hub': 'hub',
  home_games: 'home_games',
  'home-game': 'home_games',
  '/start/home-game': 'home_games',
  poker_clubs: 'poker_clubs',
  'poker-club': 'poker_clubs',
  '/start/poker-club': 'poker_clubs',
  charities: 'charities',
  'charity-poker': 'charities',
  '/start/charity-poker': 'charities',
  online_players: 'online_players',
  'play-online': 'online_players',
  '/start/play-online': 'online_players',
  casino_vendors: 'casino_vendors',
  'casino-vendor': 'casino_vendors',
  '/start/casino-vendor': 'casino_vendors',
  college_corporate: 'college_corporate',
  'campus-league': 'college_corporate',
  '/start/campus-league': 'college_corporate',
  bar_leagues: 'bar_leagues',
  'bar-league': 'bar_leagues',
  '/start/bar-league': 'bar_leagues',
  creators: 'creators',
  creator: 'creators',
  '/start/creator': 'creators',
  charity_directory: 'charity_directory',
  charity: 'charity_directory',
  '/charity': 'charity_directory',
  leagues_directory: 'leagues_directory',
  leagues: 'leagues_directory',
  '/leagues': 'leagues_directory',
  league_standings: 'league_standings',
  league: 'league_standings',
  '/league': 'league_standings',
});

function sanitizeMdText(raw) {
  return String(raw ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/100%\s*free/gi, 'No-Cost')
    .replace(/\|/g, '/')
    .replace(/\r?\n+/g, ' ')
    .trim();
}

export function renderGrowthPageMarkdown({
  pageKey = 'hub',
  lang = 'en',
  events = [],
  leagues = [],
  stateFilter = '',
  leagueCode = '',
  leagueTitle = '',
  standings = [],
} = {}) {
  const normLang = normalizeGrowthLang(lang);
  const rawKey = String(pageKey || 'hub').trim().toLowerCase();
  const resolvedKey = MARKDOWN_PAGE_KEY_ALIASES[rawKey] || 'hub';
  const site = 'https://smarter.poker';
  const tr = (enStr, esStr, ptStr) => (normLang === 'es' ? esStr : normLang === 'pt' ? ptStr : enStr);

  if (resolvedKey === 'hub') {
    const title = tr(
      'Smarter.Poker Organizer & Player Growth Suite Directory',
      'Directorio De Herramientas Sin Costo Smarter.Poker Para Organizadores Y Jugadores',
      'Diretorio De Ferramentas Sem Custo Smarter.Poker Para Organizadores E Jogadores'
    );
    const intro = tr(
      'No-Cost browser-based poker calculators, 4K Smart TV tournament and bomb-pot clocks, printable QR table-tent cards, season points leaderboards, and live room demand tools across all 8 poker verticals.',
      'Calculadoras de poker sin costo en el navegador, relojes 4K para TV, tarjetas QR imprimibles, rankings de temporada y demanda de salas en vivo en 8 verticales.',
      'Calculadoras de poker sem custo no navegador, relogios 4K para Smart TV, cartoes QR de mesa, rankings de temporada e demanda de clubes ao vivo em 8 verticais.'
    );
    const rows = ALLOWED_VERTICALS.map((vKey) => {
      const cfg = VERTICAL_CONFIG[vKey];
      const vLabel = normLang === 'es' ? cfg.labelEs : normLang === 'pt' ? cfg.labelPt : cfg.label;
      const hook = normLang === 'es' ? cfg.offerHookEs : normLang === 'pt' ? cfg.offerHookPt : cfg.offerHookEn;
      const prefix = vKey === 'casino_vendors' ? 'VN- / CV-' : `${cfg.codePrefix}-`;
      const keywords = [cfg.keyword, ...cfg.altKeywords.slice(0, 3)].join(', ');
      return `| ${sanitizeMdText(vLabel)} | ${site}${cfg.startPath} | \`${prefix}\` | \`${keywords}\` | ${sanitizeMdText(hook)} |`;
    });

    const lines = [
      `# ${title}`,
      '',
      `Canonical URL: ${site}/start/hub`,
      `AI & Developer 86-Tool MCP Endpoint: ${site}/api/mcp`,
      `Language: ${normLang.toUpperCase()}`,
      '',
      intro,
      '',
      `## ${tr('All 8 Smarter.Poker Organizer & Player Verticals', 'Las 8 Verticales De Smarter.Poker', 'As 8 Verticais Do Smarter.Poker')}`,
      '',
      '| Vertical | Canonical Funnel URL | Table Code Prefix | Comment-DM Keywords | No-Cost Capability Summary |',
      '| --- | --- | --- | --- | --- |',
      ...rows,
      '',
      `## ${tr('Live QR Table Check-In, Two-Way SMS & MCP Integration', 'Check-In QR En Mesa, SMS Bidireccional E Integracion MCP', 'Check-In QR Na Mesa, SMS Bidirecional E Integracao MCP')}`,
      '',
      `- **4K TV Spectator Display**: \`${site}/tv/<code>\` synchronizes tournament blind levels, cash bomb-pot timers, table-sponsor signage, and seat assignments.`,
      `- **Mobile Pocket Clock & Seat Check-In**: \`${site}/table-scan/<code>\` delivers 1-tap player check-in, balanced multi-table seat draws, rebuy/add-on/bounty requests, and VAPID Web Push blind alerts.`,
      `- **Two-Way SMS Commands**: Players can text \`JOIN <code>\`, \`IN <code>\`, \`OUT <code>\`, or \`STOP\` across all 8 prefixes (\`HG-\`, \`PC-\`, \`CH-\`, \`OP-\`, \`CV-\`, \`CC-\`, \`BL-\`, \`CR-\`).`,
      `- **Model Context Protocol (MCP)**: Connect LLM agents directly to \`${site}/api/mcp\` (86 deterministic poker math, tournament structure, seat-rebalancing, and charity planning tools).`,
      '',
      `## ${tr('Frequently Asked Questions', 'Preguntas Frecuentes', 'Perguntas Frequentes')}`,
      '',
      `### ${tr('Do hosts or players need to download an app to use the TV blind clock or QR seat check-in?', 'Se necesita descargar una aplicacion para usar el reloj de TV o el check-in QR?', 'Precisa baixar aplicativo para usar o relogio de TV ou check-in QR?')}`,
      tr(
        'No. Every Smarter.Poker organizer clock, printable QR table-tent, pocket blind timer, and season standings page runs at No-Cost in any mobile, tablet, laptop, or Smart TV browser.',
        'No. Todos los relojes de torneo, tarjetas QR de mesa y rankings de temporada funcionan sin costo directamente en cualquier navegador movil o Smart TV.',
        'Nao. Todos os relogios de torneio, cartoes QR de mesa e rankings de temporada funcionam sem custo direto no navegador do celular ou Smart TV.'
      ),
      '',
      `### ${tr('How do multi-table seat balancing and waitlist promotions work?', 'Como funcionan el balanceo de mesas y la lista de espera?', 'Como funcionam o balanceamento de mesas e a fila de espera?')}`,
      tr(
        'When confirmed seats reach the host seat cap, additional RSVPs enter the ordered waitlist and are automatically promoted with a balanced Table and Seat assignment whenever a player replies OUT.',
        'Cuando se llena el cupo de asientos, los registros adicionales entran en lista de espera y suben automaticamente cuando un jugador libera su asiento.',
        'Quando a capacidade de assentos lota, novos check-ins entram na fila de espera e sao promovidos automaticamente quando uma vaga abre.'
      ),
      '',
    ];
    return lines.join('\n').replace(/[\u2013\u2014]/g, '-');
  }

  if (resolvedKey === 'charity_directory') {
    const cleanState = String(stateFilter || '').trim().toUpperCase();
    const list = (Array.isArray(events) ? events : []).filter((ev) => {
      if (!ev || typeof ev !== 'object') return false;
      if (!cleanState) return true;
      return String(ev.state || '').trim().toUpperCase() === cleanState;
    });

    const heading = cleanState
      ? `${tr('Upcoming Public Charity Poker Fundraisers & Pub League Nights', 'Proximos Torneos Beneficos Y Ligas De Bar', 'Proximos Torneios Beneficentes E Ligas De Bar')} (${cleanState})`
      : tr(
          'Upcoming Public Charity Poker Fundraisers & No-Cost Bar Poker League Directory',
          'Directorio De Torneos De Poker Beneficos Y Ligas De Bar Sin Costo',
          'Diretorio De Torneios De Poker Beneficentes E Ligas De Bar Sem Custo'
        );

    const eventLines =
      list.length > 0
        ? [
            '| Event Title | Organization / Host | Location | Date | Format / Buy-In | Public RSVP URL |',
            '| --- | --- | --- | --- | --- | --- |',
            ...list.slice(0, 100).map((ev) => {
              const title = sanitizeMdText(ev.event_title || ev.title || 'Charity Poker Night');
              const org = sanitizeMdText(ev.organization_name || ev.hostName || 'Community Organizer');
              const loc = sanitizeMdText([ev.city, ev.state].filter(Boolean).join(', ') || 'United States');
              const dt = sanitizeMdText(ev.event_date || 'Upcoming');
              const fmt =
                ev.prize_mode === 'prize_in_kind'
                  ? 'Non-Cash Donated Prizes'
                  : ev.suggested_buyin_dollars
                    ? `$${Number(ev.suggested_buyin_dollars)} Suggested Donation`
                    : 'No-Cost Pub League / RSVP';
              const url = ev.slug
                ? `${site}/charity/${encodeURIComponent(String(ev.slug))}`
                : ev.table_code
                  ? `${site}/table-scan/${encodeURIComponent(String(ev.table_code))}`
                  : `${site}/charity`;
              return `| ${title} | ${org} | ${loc} | ${dt} | ${sanitizeMdText(fmt)} | ${url} |`;
            }),
          ]
        : [
            tr(
              'No public charity fundraisers or bar league nights are currently listed for this filter. Organizers can publish a No-Cost public RSVP and table-sponsor page in 60 seconds below.',
              'No hay torneos beneficos publicos listados para este filtro actualmente. Los organizadores pueden publicar una pagina de RSVP sin costo abajo.',
              'Nenhum torneio beneficente publico listado para este filtro no momento. Organizadores podem publicar uma pagina de RSVP sem custo abaixo.'
            ),
          ];

    return [
      `# ${heading}`,
      '',
      `Canonical URL: ${site}/charity${cleanState ? `?state=${encodeURIComponent(cleanState)}` : ''}`,
      `50-State Charity Poker Compliance Guide: ${site}/guides/charity-poker-by-state`,
      '',
      ...eventLines,
      '',
      '## Host A Charity Poker Fundraiser Or Bar League Night',
      '',
      `- **Charity Poker Night-In-A-Box (No-Cost)**: ${site}/start/charity-poker`,
      `- **No-Cost Bar & Pub Poker League Suite**: ${site}/start/bar-league`,
      `- **50-State + DC Charity Poker Regulatory Directory**: ${site}/guides/charity-poker-by-state`,
      '',
    ]
      .join('\n')
      .replace(/[\u2013\u2014]/g, '-');
  }

  if (resolvedKey === 'leagues_directory') {
    const cleanState = String(stateFilter || '').trim().toUpperCase();
    const rawLeagues = Array.isArray(leagues) && leagues.length > 0 ? leagues : events;
    const filteredLeagues = (Array.isArray(rawLeagues) ? rawLeagues : []).filter((lg) => {
      if (!lg || typeof lg !== 'object') return false;
      if (!cleanState) return true;
      const st = String(lg.leagueState ?? lg.league_state ?? lg.state ?? '').trim().toUpperCase();
      return st === cleanState;
    });

    const heading = cleanState
      ? `${tr(
          'Active Smarter.Poker Bar, Campus & Creator Poker Leagues & Regional Circuits',
          'Directorio De Ligas De Poker En Bares, Campus Y Circuitos Regionales',
          'Diretorio De Ligas De Poker Em Bares, Campus E Circuitos Regionais'
        )} (${cleanState})`
      : tr(
          'Smarter.Poker Bar, Campus & Creator Poker Leagues & Regional Circuits Directory',
          'Directorio De Ligas De Poker En Bares, Campus Y Circuitos Regionales De Smarter.Poker',
          'Diretorio De Ligas De Poker Em Bares, Campus E Circuitos Regionais Do Smarter.Poker'
        );

    const leagueRows =
      filteredLeagues.length > 0
        ? [
            '| League / Event Title | Table Code | Regional Circuit | Location | Playoff Cutline | Standings & QR Check-In |',
            '| --- | --- | --- | --- | --- | --- |',
            ...filteredLeagues.slice(0, 120).map((lg) => {
              const code = sanitizeMdText(lg.tableCode || lg.table_code || 'BL-SEASON');
              const title = sanitizeMdText(lg.eventTitle || lg.event_title || lg.title || 'Public Poker League');
              const circuit = sanitizeMdText(normalizeCircuitCode(lg.circuitCode || lg.circuit_code) || 'Single-Venue');
              const city = lg.leagueCity || lg.league_city || lg.city || '';
              const st = lg.leagueState || lg.league_state || lg.state || '';
              const loc = sanitizeMdText([city, st].filter(Boolean).join(', ') || 'United States');
              const spots = Math.min(500, Math.round(Number(lg.qualifyingSpots ?? lg.qualifying_spots) || 0));
              const champDate = lg.championshipDate || lg.championship_date;
              const cutlineText = [spots > 0 && `Top ${spots} Qualify`, champDate && `Final: ${sanitizeMdText(champDate)}`].filter(Boolean).join(', ') || 'Ask The League';
              return `| ${title} | \`${code}\` | \`${circuit}\` | ${loc} | ${cutlineText} | ${site}/league/${encodeURIComponent(code)} |`;
            }),
          ]
        : [
            tr(
              'No active public poker leagues or regional circuits match this filter yet. Bar directors, campus clubs, and creators can launch a No-Cost season leaderboard and 4K TV blind clock in 60 seconds below.',
              'No hay ligas publicas ni circuitos regionales listados para este filtro todavia. Los organizadores pueden lanzar un ranking de temporada sin costo abajo.',
              'Nenhuma liga publica ou circuito regional listado para este filtro no momento. Organizadores podem criar um ranking de temporada sem custo abaixo.'
            ),
          ];

    return [
      `# ${heading}`,
      '',
      `Canonical URL: ${site}/leagues${cleanState ? `?state=${encodeURIComponent(cleanState)}` : ''}`,
      `Live Public Leagues Feed API: ${site}/api/growth/clock-sync?public_leagues=1${cleanState ? `&state=${encodeURIComponent(cleanState)}` : ''}`,
      `AI & Developer MCP Endpoint: ${site}/api/mcp`,
      '',
      tr(
        'Public directory of active Smarter.Poker Bar & Pub Leagues, University & Corporate Poker Clubs, Creator Community Leagues, and Multi-Venue Regional Circuits with verified QR check-in and automatic Championship Playoff Cutlines.',
        'Directorio publico de ligas de poker en bares, clubes universitarios, comunidades de creadores y circuitos regionales multi-sede con check-in QR y corte de playoffs.',
        'Diretorio publico de ligas de poker em bares, clubes universitarios, comunidades de criadores e circuitos regionais multi-sede com check-in QR e linha de corte para playoffs.'
      ),
      '',
      ...leagueRows,
      '',
      '## Launch A Public League Or Multi-Venue Regional Circuit',
      '',
      `- **No-Cost Bar & Pub Poker League Suite**: ${site}/start/bar-league`,
      `- **Campus & Corporate Semester League Suite**: ${site}/start/campus-league`,
      `- **Poker Creator & Streamer Community League Suite**: ${site}/start/creator`,
      `- **Casino Party & Multi-Venue Fleet Suite**: ${site}/start/casino-vendor`,
      '',
    ]
      .join('\n')
      .replace(/[\u2013\u2014]/g, '-');
  }

  if (resolvedKey === 'league_standings') {
    const cleanCode = normalizeTableCode(leagueCode) || 'BL-SEASON';
    const cleanTitle = sanitizeMdText(leagueTitle || `Smarter.Poker Season League (${cleanCode})`);
    const rows = Array.isArray(standings) ? standings : [];
    const scaleLine = BAR_LEAGUE_POINTS_SCALE.map((pts, idx) => `#${idx + 1}: ${pts}`).join(', ');

    const tableLines =
      rows.length > 0
        ? [
            '| Rank | Player | Season Points | Wins | Podiums | Bounties | Games |',
            '| --- | --- | --- | --- | --- | --- | --- |',
            ...rows.slice(0, 200).map((r, idx) => {
              const rank = Number(r.rank) > 0 ? Number(r.rank) : idx + 1;
              const player = sanitizeMdText(r.display_name || r.displayName || r.player_key || `Player ${rank}`);
              const pts = Number(r.season_points ?? r.seasonPoints ?? 0);
              const wins = Number(r.wins_count ?? r.winsCount ?? 0);
              const podiums = Number(r.podiums_count ?? r.podiumsCount ?? 0);
              const bounties = Number(r.bounties_won ?? r.bountiesWon ?? 0);
              const games = Number(r.games_played ?? r.gamesPlayed ?? 0);
              return `| ${rank} | ${player} | ${pts} | ${wins} | ${podiums} | ${bounties} | ${games} |`;
            }),
          ]
        : [
            '| Rank | Player | Season Points | Wins | Podiums | Bounties | Games |',
            '| --- | --- | --- | --- | --- | --- | --- |',
            '| - | Season Standings Open - First Game Night Pending | 0 | 0 | 0 | 0 | 0 |',
          ];

    return [
      `# ${cleanTitle} - Season Points Standings`,
      '',
      `Canonical URL: ${site}/league/${encodeURIComponent(cleanCode)}`,
      `Live Seat Check-In & Pocket Blind Clock: ${site}/table-scan/${encodeURIComponent(cleanCode)}`,
      `4K TV Spectator Display: ${site}/tv/${encodeURIComponent(cleanCode)}`,
      `Embeddable League Standings Widget: ${site}/embed/league-standings?code=${encodeURIComponent(cleanCode)}`,
      '',
      '## Season Standings Leaderboard',
      '',
      ...tableLines,
      '',
      '## Points Scale & Multiplier Formula (`BAR_LEAGUE_POINTS_SCALE`)',
      '',
      `- **Base Top-10 Placement Scale**: ${scaleLine} points.`,
      '- **Field-Size Multiplier**: 1.0x for 2-19 entrants, 1.1x for 20-35 entrants, and 1.25x for 36+ entrants (top half outside top 10 earns 15 placement points).',
      '- **Total Nightly Score**: `Total Points = Participation Points (10) + round(Base Placement * Field Multiplier) + (Bounties Won * 5)`.',
      '',
    ]
      .join('\n')
      .replace(/[\u2013\u2014]/g, '-');
  }

  // Individual Vertical Reference Twin (all 8 verticals)
  const cfg = VERTICAL_CONFIG[resolvedKey] || VERTICAL_CONFIG.home_games;
  const vLabel = normLang === 'es' ? cfg.labelEs : normLang === 'pt' ? cfg.labelPt : cfg.label;
  const offerHook = sanitizeMdText(
    normLang === 'es' ? cfg.offerHookEs : normLang === 'pt' ? cfg.offerHookPt : cfg.offerHookEn
  );
  const canonicalUrl = `${site}${cfg.startPath}`;
  const sampleCode = `${cfg.codePrefix}-SAMPLE`;

  let calcSection = [];
  if (resolvedKey === 'home_games') {
    const sample = calculateHomeGamePlan({ players: 18, buyIn: 40, durationHours: 3.5, smallestChip: 25, rebuysExpected: 5 });
    calcSection = [
      '## Concrete Sample Calculation (`calculateHomeGamePlan` - 18 Players, $40 Buy-In, 3.5 Hours)',
      '',
      `- **Tables Needed**: ${sample.tablesNeeded} (9-max balanced)`,
      `- **Starting Stack**: ${sample.startingStack.toLocaleString()} chips (${sample.chipsPerPlayer.map((c) => `${c.count}x ${c.denom}`).join(', ')})`,
      `- **Blind Interval**: ${sample.levelMinutes}-minute levels (${sample.blindLevels.length} scheduled levels starting at ${sample.blindLevels[0].smallBlind}/${sample.blindLevels[0].bigBlind})`,
      `- **Projected Prize Pool (With ${sample.rebuysExpected} Rebuys)**: $${sample.totalPrizePool} (${sample.payouts.map((p) => `#${p.place}: $${p.amount} [${p.pct}%]`).join(', ')})`,
    ];
  } else if (resolvedKey === 'charities') {
    const sample = calculateCharityPlan({ expectedPlayers: 72, buyIn: 100, durationHours: 3.5, tableSponsorPrice: 300, charityRetainPct: 55, prizeMode: 'cash_split' });
    calcSection = [
      '## Concrete Sample Calculation (`calculateCharityPlan` - 72 Players, $100 Donation, $300 Table Sponsors)',
      '',
      `- **Tables & Recommended Dealers**: ${sample.tablesNeeded} tables / ${sample.dealersRecommended} dealers`,
      `- **Table Sponsorship Revenue**: $${sample.sponsorDollars.toLocaleString()} (${sample.tablesNeeded} tables x $${sample.tableSponsorPrice})`,
      `- **Gross Entry & Rebuy Pool**: $${sample.grossEntryDollars.toLocaleString()} (Est. ${sample.estimatedRebuys} rebuys at $${sample.rebuyPrice})`,
      `- **Projected Net Charity Proceeds**: $${sample.netCharityRaise.toLocaleString()} (supports both \`cash_split\` and 100% donated \`prize_in_kind\` state compliance modes; see ${site}/guides/charity-poker-by-state)`,
    ];
  } else if (resolvedKey === 'bar_leagues') {
    const sample = calculateBarLeaguePlan({ venuesCount: 2, nightsPerWeek: 2, avgPlayersPerNight: 28, seasonWeeks: 10, nightlyBarGiftCard: 75, championshipPrizePool: 1000, avgPatronSpendUsd: 28 });
    calcSection = [
      '## Concrete Sample Calculation (`calculateBarLeaguePlan` - 2 Venues, 2 Nights/Week, 10-Week Season)',
      '',
      `- **Tables Per Night**: ${sample.tablesPerNight} tables (${sample.avgPlayersPerNight} avg players, ${sample.targetDurationHours}-hour pub turbo clock at ${sample.levelMinutes}m levels)`,
      `- **Total Season Check-Ins**: ${sample.totalPlayerCheckIns.toLocaleString()} across ${sample.totalGamesInSeason} league nights`,
      `- **Estimated Bar Food & Tab Revenue**: $${sample.estimatedNightlyBarSales.toLocaleString()}/night ($${sample.estimatedSeasonBarRevenue.toLocaleString()} per season at $${sample.avgPatronSpendUsd} avg tab)`,
      `- **Points Scale**: Top-10 base points \`${BAR_LEAGUE_POINTS_SCALE.join('/')}\` + 10 participation + 5 per knockout bounty`,
    ];
  } else if (resolvedKey === 'casino_vendors') {
    const sample = calculateCasinoVendorPlan({ tablesInFleet: 12, eventsPerMonth: 8, avgGuestsPerTable: 9, eventDurationHours: 3.5, rentalRatePerTableUsd: 275 });
    calcSection = [
      '## Concrete Sample Calculation (`calculateCasinoVendorPlan` - 12-Table Fleet, 8 Events/Month)',
      '',
      `- **Seated Capacity Per Event**: ${sample.playersPerEvent} guests (${sample.dealersNeededPerEvent} dealers recommended including break rotation)`,
      `- **Monthly Co-Branded QR Player Scans**: ${sample.monthlyPlayerScans.toLocaleString()} guest check-ins`,
      `- **Estimated Monthly Fleet Rental Gross**: $${sample.estimatedMonthlyRentalGrossUsd.toLocaleString()} ($${sample.rentalRatePerTableUsd}/table across ${sample.eventsPerMonth} events)`,
      `- **Standard Event Structure**: ${sample.startingStack.toLocaleString()} starting stack with ${sample.levelMinutes}-minute blind levels`,
    ];
  } else if (resolvedKey === 'college_corporate') {
    const sample = calculateCampusLeaguePlan({ activeMembers: 45, eventsPerSemester: 8, durationHours: 2.5, championshipSeats: 9 });
    calcSection = [
      '## Concrete Sample Calculation (`calculateCampusLeaguePlan` - 45 Active Members, 8-Event Semester)',
      '',
      `- **Tables Per Meeting**: ${sample.tablesPerEvent} balanced 9-max tables (${sample.totalSemesterEntries} semester entries)`,
      `- **Points Formula**: \`${sample.pointsFormula}\` (1st place in 45-runner field = ${sample.firstPlaceSamplePoints} pts; 3rd place = ${sample.thirdPlaceSamplePoints} pts)`,
      `- **Championship Final Table**: Top ${sample.championshipSeats} semester point earners qualify automatically`,
      `- **Campus Evening Structure**: ${sample.startingStack.toLocaleString()} chips, ${sample.levelMinutes}-minute levels (${sample.durationHours}-hour target finish)`,
    ];
  } else if (resolvedKey === 'poker_clubs') {
    const sample = calculateHomeGamePlan({ players: 54, buyIn: 150, durationHours: 4.5, smallestChip: 100, rebuysExpected: 16 });
    calcSection = [
      '## Concrete Sample Floor Structure (6-Table Daily Club Guaranteed Tournament, $150 Entry)',
      '',
      `- **Active Floor Footprint**: ${sample.tablesNeeded} tables (54 seats + automated SMS overflow waitlist)`,
      `- **Starting Stack & Blind Pace**: ${sample.startingStack.toLocaleString()} chips with ${sample.levelMinutes}-minute levels`,
      `- **Projected Prize Pool (With ${sample.rebuysExpected} Re-Entries)**: $${sample.totalPrizePool.toLocaleString()}`,
      `- **Live Directory & Club Commander Floor Sandbox**: Real-time local player demand signals, iPad waitlist paging, and 4K lobby TV display`,
    ];
  } else if (resolvedKey === 'creators') {
    const sample = calculateHomeGamePlan({ players: 36, buyIn: 25, durationHours: 2.5, smallestChip: 25, rebuysExpected: 9 });
    calcSection = [
      '## Concrete Sample Viewer Sub-Game Structure (4 Private Tables, 2.5-Hour Stream Sprint)',
      '',
      `- **Seated Capacity**: 36 active seats across ${sample.tablesNeeded} tables + automatic viewer waitlist queue`,
      `- **Stream-Friendly Blind Pace**: ${sample.levelMinutes}-minute levels, ${sample.startingStack.toLocaleString()} starting stack`,
      `- **Live Chat Bot Commands**: Nightbot and StreamElements endpoints for \`!poker\`, \`!odds\`, \`!hand\`, and \`!join\``,
      `- **Partner Attribution**: Dedicated \`CREATOR-XXXXXX\` lifetime referral card and \`/tv/CR-XXXXXX\` 4K OBS browser-source overlay`,
    ];
  } else {
    const sample = calculateHomeGamePlan({ players: 9, buyIn: 25, durationHours: 2.0, smallestChip: 25, rebuysExpected: 2 });
    calcSection = [
      '## Concrete Sample Private Online & Home Hybrid Structure (9-Max Table, 2-Hour Sprint)',
      '',
      `- **Table Capacity**: 9-max NLH or PLO4/PLO5 private table (${sample.startingStack.toLocaleString()} starting stack, ${sample.levelMinutes}-minute levels)`,
      `- **Rainout Rescue Bridge**: 1-click transition to \`${site}/hub/club-arena\` when live crews move online`,
      `- **Daily Freerolls & GTO Spot Training**: Instant browser access to EV spot quizzes, preflop charts, and bankroll tracking`,
    ];
  }

  return [
    `# Smarter.Poker - ${sanitizeMdText(vLabel)} Suite`,
    '',
    `Canonical URL: ${canonicalUrl}`,
    `All-Vertical Hub: ${site}/start/hub`,
    `Table Code Prefix: \`${cfg.codePrefix}-\` (Sample: \`${sampleCode}\`)`,
    `Comment-DM Trigger Keywords: \`${[cfg.keyword, ...cfg.altKeywords].join('`, `')}\``,
    '',
    `**No-Cost Organizer Offer**: ${offerHook}.`,
    '',
    ...calcSection,
    '',
    '## QR Table Check-In, 4K TV Clock & Pocket Sync Architecture',
    '',
    `- **Full-Screen 4K TV & Projector Display**: \`${site}/tv/${sampleCode}\` with Web Audio level chimes, spoken blind callouts (EN/ES/PT), and rotating sponsor banners.`,
    `- **Printable QR Table-Tent Card**: \`${site}/table-tent/${sampleCode}\` for instant smartphone camera seat check-in.`,
    `- **Player Mobile Pocket Clock & Seat Pass**: \`${site}/table-scan/${sampleCode}\` with balanced \`Table # - Seat #\`, 1-tap rebuy/add-on/knockout bounty requests, ICM chop calculator, and \`.vcf\` VIP contact card.`,
    `- **Season League Standings & Embeds**: \`${site}/league/${sampleCode}\` and \`${site}/embed/league-standings?code=${sampleCode}\`.`,
    '',
    '## Frequently Asked Questions',
    '',
    `### How do players join a ${sanitizeMdText(vLabel)} table without installing an app?`,
    `Players scan the table QR code (\`${site}/table-scan/${sampleCode}\`) or text \`JOIN ${sampleCode}\` via SMS to claim a confirmed seat or automatic waitlist spot and open the live synchronized pocket blind clock.`,
    '',
    '### Can organizers run both tournament blind schedules and cash-game bomb-pot timers?',
    'Yes. Every Smarter.Poker live clock switches seamlessly between multi-level tournament blinds (with big blind antes, rebuys, add-ons, and knockout bounties) and cash-game recurring bomb-pot countdowns.',
    '',
  ]
    .join('\n')
    .replace(/[\u2013\u2014]/g, '-');
}

export function projectSocialLeadRow(row) {
  if (!row || typeof row !== 'object') return row;
  const meta = parseSocialLeadMeta(row.admin_notes);
  const resolvedVertical = meta.verticalSubtype || row.vertical;
  const resolvedPlatform = meta.originalPlatform || row.platform;
  const rawNoteStr = String(meta.note || '');
  const detectedUrgency = detectSocialLeadUrgency({
    text: row.raw_text || '',
    publishedAt: row.created_at || null,
  });
  const urgencyTier =
    meta.urgencyTier ||
    (/\[URGENT-TONIGHT\]/i.test(rawNoteStr)
      ? 'urgent_tonight'
      : /\[THIS-WEEKEND\]/i.test(rawNoteStr)
        ? 'this_weekend'
        : detectedUrgency.urgencyTier);
  const urgencyBadgeLabel =
    urgencyTier === 'urgent_tonight'
      ? 'Urgent Tonight'
      : urgencyTier === 'this_weekend'
        ? 'This Weekend'
        : null;
  const urgencyTag =
    urgencyTier === 'urgent_tonight'
      ? '[URGENT-TONIGHT]'
      : urgencyTier === 'this_weekend'
        ? '[THIS-WEEKEND]'
        : '';

  const enrichedBase = {
    ...row,
    vertical: resolvedVertical,
    platform: resolvedPlatform,
  };
  return {
    ...enrichedBase,
    urgency_tier: urgencyTier,
    urgencyTier,
    urgency_badge: urgencyBadgeLabel,
    urgencyBadgeLabel,
    urgency_tag: urgencyTag,
    approval_draft_text: meta.approvalDraftText || buildGovernanceSafeSocialDraft(enrichedBase),
    hourly_digest_included_at: row.hourly_digest_included_at || meta.hourlyDigestIncludedAt || null,
    morning_playbook_included_at: row.morning_playbook_included_at || meta.morningPlaybookIncludedAt || null,
    triage_status:
      meta.triageStatus ||
      (row.status === 'suppressed'
        ? 'suppressed'
        : row.status === 'converted'
          ? 'converted'
          : row.status === 'messaged'
            ? 'contacted'
            : 'new'),
    triage_snoozed_until: meta.triageSnoozedUntil || null,
    nonprofit_name: meta.nonprofitName || null,
    nonprofit_ein: row.nonprofit_ein || meta.nonprofitEin || null,
    nonprofit_revenue_dollars:
      row.nonprofit_revenue_dollars !== null && row.nonprofit_revenue_dollars !== undefined
        ? Number(row.nonprofit_revenue_dollars)
        : (meta.nonprofitRevenueDollars ?? null),
    admin_notes: meta.note || '',
  };
}

// ============================================================================
// Phase 9: Competitor Standings Migration Parser & Multi-Vertical Harvesters
// ============================================================================

function splitDelimitedStandingsLine(line, delimiter) {
  if (delimiter === '\t') return line.split('\t').map((c) => c.trim());
  if (delimiter === '|') {
    const rawCells = line.split('|').map((c) => c.trim());
    if (line.startsWith('|') && rawCells[0] === '') rawCells.shift();
    if (line.endsWith('|') && rawCells[rawCells.length - 1] === '') rawCells.pop();
    return rawCells;
  }
  const sep = delimiter === ';' ? ';' : ',';
  const cells = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === sep && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function detectStandingsDelimiter(line) {
  if (line.includes('\t')) return '\t';
  if (line.includes('|')) return '|';
  let commasOutsideQuotes = 0;
  let semisOutsideQuotes = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === ',') commasOutsideQuotes += 1;
    else if (!inQuotes && ch === ';') semisOutsideQuotes += 1;
  }
  if (semisOutsideQuotes > 0 && semisOutsideQuotes >= commasOutsideQuotes) return ';';
  return ',';
}

function sanitizeImportedPlayerName(rawName) {
  const cleaned = String(rawName ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/^["'\s]+|["'\s]+$/g, '')
    .replace(/^[=+\-@]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (cleaned.length < 2 || !/[A-Za-z]/.test(cleaned)) return null;
  return cleaned;
}

function normalizeStandingsPlayerKey(displayName) {
  return String(displayName || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._ -]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

function parseStandingsIntegerCell(rawCell, { required = false, max = 10_000_000 } = {}) {
  if (rawCell === undefined || rawCell === null) {
    return required ? null : 0;
  }
  const str = String(rawCell)
    .replace(/^["'\s]+|["'\s]+$/g, '')
    .replace(/,/g, '')
    .replace(/\s*(?:pts?|points?|kos?|wins?|games?)\s*$/i, '')
    .trim();
  if (!str) return required ? null : 0;
  const num = Number(str);
  if (!Number.isFinite(num)) return required ? null : 0;
  return Math.max(0, Math.min(max, Math.round(num)));
}

const STANDINGS_HEADER_PATTERNS = Object.freeze({
  rank: /^(?:rank|pos|position|place|standing|#)$/i,
  name: /^(?:name|player|player[ _-]?name|display[ _-]?name|member|handle|competitor)$/i,
  points: /^(?:points|pts|score|season[ _-]?points|total[ _-]?points|total[ _-]?pts)$/i,
  games: /^(?:games|played|events|games[ _-]?played|events[ _-]?played|sessions|nights|gp)$/i,
  wins: /^(?:wins|1st|first|wins[ _-]?count|victories|1sts)$/i,
  podiums: /^(?:podiums|cashes|top[ _-]?3|top3|final[ _-]?tables|itm|podiums[ _-]?count)$/i,
  bounties: /^(?:bounties|ko|kos|knockouts|bounties[ _-]?won|bounty)$/i,
});

function detectStandingsHeaderMapping(cells) {
  if (!Array.isArray(cells) || cells.length < 2) return null;
  const map = {};
  let matchedCount = 0;
  cells.forEach((rawCell, idx) => {
    const token = String(rawCell || '')
      .replace(/^["'\s]+|["'\s]+$/g, '')
      .trim();
    if (!token) return;
    for (const [field, re] of Object.entries(STANDINGS_HEADER_PATTERNS)) {
      if (map[field] === undefined && re.test(token)) {
        map[field] = idx;
        matchedCount += 1;
        break;
      }
    }
  });
  if (map.name !== undefined && (map.points !== undefined || matchedCount >= 2)) {
    return map;
  }
  return null;
}

export function parseCompetitorStandingsImport(rawInput, options = {}) {
  const maxRows = Math.max(1, Math.min(250, Math.round(Number(options?.maxRows) || 250)));
  const rejectedLines = [];
  const byPlayerKey = new Map();

  const upsertParsedRow = (candidate) => {
    const existing = byPlayerKey.get(candidate.player_key);
    if (!existing) {
      if (byPlayerKey.size >= maxRows) return false;
      byPlayerKey.set(candidate.player_key, candidate);
      return true;
    }
    const mergedPoints = Math.max(existing.season_points, candidate.season_points);
    const mergedGames = Math.max(existing.games_played, candidate.games_played);
    const mergedWins = Math.max(existing.wins_count, candidate.wins_count);
    const mergedPodiums = Math.max(existing.podiums_count, candidate.podiums_count);
    const mergedBounties = Math.max(existing.bounties_won, candidate.bounties_won);
    byPlayerKey.set(candidate.player_key, {
      player_key: existing.player_key,
      playerKey: existing.player_key,
      display_name: existing.display_name,
      displayName: existing.display_name,
      season_points: mergedPoints,
      seasonPoints: mergedPoints,
      games_played: mergedGames,
      gamesPlayed: mergedGames,
      wins_count: mergedWins,
      winsCount: mergedWins,
      podiums_count: mergedPodiums,
      podiumsCount: mergedPodiums,
      bounties_won: mergedBounties,
      bountiesWon: mergedBounties,
    });
    return true;
  };

  if (Array.isArray(rawInput)) {
    rawInput.forEach((item, idx) => {
      if (byPlayerKey.size >= maxRows) return;
      if (!item || typeof item !== 'object') {
        rejectedLines.push({ lineNumber: idx + 1, raw: String(item ?? ''), reason: 'invalid_row' });
        return;
      }
      const rawName =
        item.display_name ?? item.displayName ?? item.name ?? item.player ?? item.member ?? '';
      const displayName = sanitizeImportedPlayerName(rawName);
      const playerKey = normalizeStandingsPlayerKey(item.player_key ?? item.playerKey ?? displayName);
      const points = parseStandingsIntegerCell(
        item.season_points ?? item.seasonPoints ?? item.points ?? item.pts ?? item.score,
        { required: true }
      );
      if (!displayName || !playerKey || points === null) {
        rejectedLines.push({
          lineNumber: idx + 1,
          raw: JSON.stringify(item).slice(0, 160),
          reason: 'missing_name_or_points',
        });
        return;
      }
      const games = parseStandingsIntegerCell(
        item.games_played ?? item.gamesPlayed ?? item.games ?? item.played ?? item.events,
        { max: 100_000 }
      );
      const wins = parseStandingsIntegerCell(
        item.wins_count ?? item.winsCount ?? item.wins ?? item['1st'],
        { max: 100_000 }
      );
      const podiums = parseStandingsIntegerCell(
        item.podiums_count ?? item.podiumsCount ?? item.podiums ?? item.cashes ?? item.top3,
        { max: 100_000 }
      );
      const bounties = parseStandingsIntegerCell(
        item.bounties_won ?? item.bountiesWon ?? item.bounties ?? item.ko,
        { max: 100_000 }
      );
      upsertParsedRow({
        player_key: playerKey,
        playerKey,
        display_name: displayName,
        displayName,
        season_points: points,
        seasonPoints: points,
        games_played: games,
        gamesPlayed: games,
        wins_count: wins,
        winsCount: wins,
        podiums_count: podiums,
        podiumsCount: podiums,
        bounties_won: bounties,
        bountiesWon: bounties,
      });
    });

    const rows = [...byPlayerKey.values()];
    return {
      ok: rows.length > 0,
      importedCount: rows.length,
      rejectedCount: rejectedLines.length,
      rejectedLines,
      rows,
    };
  }

  const text = String(rawInput ?? '');
  const rawLines = text.split(/\r?\n/);
  let headerMap = null;
  let checkedFirstNonEmpty = false;
  let preferredDelimiter = null;

  for (let i = 0; i < rawLines.length; i += 1) {
    const trimmed = rawLines[i].trim();
    if (!trimmed) continue;
    // Skip markdown separator lines like | --- | --- |
    if (/^\|?[\s:-]+\|[\s|:-]+$/.test(trimmed)) continue;

    const delimiter = preferredDelimiter || detectStandingsDelimiter(trimmed);
    const cells = splitDelimitedStandingsLine(trimmed, delimiter);

    if (!checkedFirstNonEmpty) {
      checkedFirstNonEmpty = true;
      preferredDelimiter = delimiter;
      const maybeHeader = detectStandingsHeaderMapping(cells);
      if (maybeHeader) {
        headerMap = maybeHeader;
        continue;
      }
    }

    if (byPlayerKey.size >= maxRows) break;

    if (cells.length < 2) {
      rejectedLines.push({
        lineNumber: i + 1,
        raw: trimmed.slice(0, 160),
        reason: 'insufficient_columns',
      });
      continue;
    }

    let rawNameCell;
    let rawPointsCell;
    let rawGamesCell;
    let rawWinsCell;
    let rawPodiumsCell;
    let rawBountiesCell;

    if (headerMap) {
      rawNameCell = headerMap.name !== undefined ? cells[headerMap.name] : undefined;
      rawPointsCell = headerMap.points !== undefined ? cells[headerMap.points] : cells[1];
      rawGamesCell = headerMap.games !== undefined ? cells[headerMap.games] : undefined;
      rawWinsCell = headerMap.wins !== undefined ? cells[headerMap.wins] : undefined;
      rawPodiumsCell = headerMap.podiums !== undefined ? cells[headerMap.podiums] : undefined;
      rawBountiesCell = headerMap.bounties !== undefined ? cells[headerMap.bounties] : undefined;
    } else {
      const firstIsLeadingRank =
        cells.length >= 3 &&
        /^#?\d{1,4}\.?$/.test(String(cells[0] || '').trim()) &&
        /[A-Za-z]{2,}/.test(String(cells[1] || '')) &&
        parseStandingsIntegerCell(cells[2], { required: true }) !== null;
      const offset = firstIsLeadingRank ? 1 : 0;
      rawNameCell = cells[offset];
      rawPointsCell = cells[offset + 1];
      rawGamesCell = cells[offset + 2];
      rawWinsCell = cells[offset + 3];
      rawPodiumsCell = cells[offset + 4];
      rawBountiesCell = cells[offset + 5];
    }

    const displayName = sanitizeImportedPlayerName(rawNameCell);
    const playerKey = normalizeStandingsPlayerKey(displayName);
    const points = parseStandingsIntegerCell(rawPointsCell, { required: true });

    if (!displayName || !playerKey || points === null) {
      rejectedLines.push({
        lineNumber: i + 1,
        raw: trimmed.slice(0, 160),
        reason: !displayName || !playerKey ? 'invalid_player_name' : 'invalid_points',
      });
      continue;
    }

    const games = parseStandingsIntegerCell(rawGamesCell, { max: 100_000 });
    const wins = parseStandingsIntegerCell(rawWinsCell, { max: 100_000 });
    const podiums = parseStandingsIntegerCell(rawPodiumsCell, { max: 100_000 });
    const bounties = parseStandingsIntegerCell(rawBountiesCell, { max: 100_000 });

    upsertParsedRow({
      player_key: playerKey,
      playerKey,
      display_name: displayName,
      displayName,
      season_points: points,
      seasonPoints: points,
      games_played: games,
      gamesPlayed: games,
      wins_count: wins,
      winsCount: wins,
      podiums_count: podiums,
      podiumsCount: podiums,
      bounties_won: bounties,
      bountiesWon: bounties,
    });
  }

  const rows = [...byPlayerKey.values()];
  return {
    ok: rows.length > 0,
    importedCount: rows.length,
    rejectedCount: rejectedLines.length,
    rejectedLines,
    rows,
  };
}

export const NEWS_ORGANIZER_HARVEST_QUERIES = Object.freeze([
  {
    defaultVertical: 'charities',
    query: '"charity poker tournament" OR "poker fundraiser"',
    bingQuery: 'charity poker tournament fundraiser',
  },
  {
    defaultVertical: 'bar_leagues',
    query: '"bar poker league" OR "pub poker night"',
    bingQuery: 'bar poker league night',
  },
  {
    defaultVertical: 'college_corporate',
    query: '"college poker club" OR "corporate poker night"',
    bingQuery: 'college poker club tournament',
  },
  {
    defaultVertical: 'casino_vendors',
    query: '"casino night fundraiser" OR "poker table rental"',
    bingQuery: 'casino night poker fundraiser',
  },
  {
    defaultVertical: 'creators',
    query: '"poker streamer" OR "poker vlog" OR "twitch poker"',
    bingQuery: 'poker vlog youtube streamer',
  },
]);

export const CREATOR_YOUTUBE_HARVEST_CHANNELS = Object.freeze([
  {
    channelId: 'yt_poker_vlog_discovery',
    feedUrl:
      'https://news.google.com/rss/search?q=%22poker+vlog%22+OR+%22youtube+poker%22+OR+%22poker+vlogger%22&hl=en-US&gl=US&ceid=US:en',
    handle: 'PokerVlogCreators',
    displayName: 'YouTube Poker Vlog Creators',
  },
  {
    channelId: 'yt_poker_stream_discovery',
    feedUrl:
      'https://news.google.com/rss/search?q=%22poker+streamer%22+OR+%22twitch+poker%22+OR+%22poker+livestream%22&hl=en-US&gl=US&ceid=US:en',
    handle: 'PokerLiveStreamers',
    displayName: 'Live Poker Streamers',
  },
  {
    channelId: 'rec_poker_creators',
    feedUrl: 'https://rec.poker/feed/',
    handle: 'RecPokerCommunity',
    displayName: 'Rec.Poker Creator & Home Game Community',
  },
  {
    channelId: 'thinking_poker_creators',
    feedUrl: 'https://www.thinkingpoker.net/feed/',
    handle: 'ThinkingPokerPodcast',
    displayName: 'Thinking Poker Creator Podcast',
  },
  {
    channelId: 'vegas_advantage_poker',
    feedUrl: 'https://vegasadvantage.com/feed/',
    handle: 'VegasAdvantagePoker',
    displayName: 'Vegas Advantage Live Poker Survey',
  },
]);

const HARVEST_GENUINE_POKER_SIGNAL_RE =
  /\b(poker|holdem|hold\s*'?em|plo|omaha|casino\s+night|blind\s*(?:clock|timer|structure)|card\s*room)\b/i;

const NAMED_XML_HTML_ENTITIES = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  ndash: '-',
  mdash: '-',
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  SBQUO: "'",
  sbquo: "'",
  bdquo: '"',
  hellip: '...',
  bull: '*',
  middot: ' ',
  copy: '(c)',
  reg: '(r)',
  trade: 'TM',
});

function decodeXmlOrHtmlEntitiesPass(raw) {
  return String(raw || '').replace(
    /&(?:#(\d{1,7})|#x([0-9a-fA-F]{1,6})|([a-zA-Z][a-zA-Z0-9]{1,15}));/g,
    (full, decStr, hexStr, named) => {
      if (decStr !== undefined) {
        const cp = Number.parseInt(decStr, 10);
        if (
          !Number.isFinite(cp) ||
          cp <= 0 ||
          cp > 0x10ffff ||
          (cp >= 0xd800 && cp <= 0xdfff)
        ) {
          return ' ';
        }
        if (cp < 32 && cp !== 9 && cp !== 10 && cp !== 13) return ' ';
        try {
          return String.fromCodePoint(cp);
        } catch {
          return ' ';
        }
      }
      if (hexStr !== undefined) {
        const cp = Number.parseInt(hexStr, 16);
        if (
          !Number.isFinite(cp) ||
          cp <= 0 ||
          cp > 0x10ffff ||
          (cp >= 0xd800 && cp <= 0xdfff)
        ) {
          return ' ';
        }
        if (cp < 32 && cp !== 9 && cp !== 10 && cp !== 13) return ' ';
        try {
          return String.fromCodePoint(cp);
        } catch {
          return ' ';
        }
      }
      if (named) {
        const key = named.toLowerCase();
        if (Object.hasOwn(NAMED_XML_HTML_ENTITIES, key)) {
          return NAMED_XML_HTML_ENTITIES[key];
        }
      }
      return full;
    }
  );
}

function stripHtmlCommentsScriptsAndTags(str) {
  return String(str || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\s*(?:script|style)\b[^>]*>[\s\S]*?<\s*\/\s*(?:script|style)\s*>/gi, ' ')
    .replace(/<\s*(?:br|\/p|\/div|\/li|\/tr|\/h[1-6])\b[^>]*>/gi, '. ')
    .replace(/<[^>]+>/g, ' ');
}

export function cleanXmlOrHtmlToPlainText(raw) {
  if (raw === null || raw === undefined) return '';
  let text = String(raw).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1');
  // Pass 1: decode XML/HTML entities BEFORE tag stripping so entity-encoded `<a href="...">` tags are exposed
  text = decodeXmlOrHtmlEntitiesPass(text);
  // Strip comments, scripts, styles, and tags
  text = stripHtmlCommentsScriptsAndTags(text);
  // Pass 2: decode double-encoded entities (e.g. `&amp;nbsp;` or `&amp;lt;`) and strip any residual tags
  text = decodeXmlOrHtmlEntitiesPass(text);
  text = stripHtmlCommentsScriptsAndTags(text);
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*\.\s*\.(?:\s*\.)*/g, (m) => (m.replace(/\s+/g, '') === '...' ? '...' : '.'))
    .trim();
}

function decodeXmlEntitiesSimple(raw) {
  const unwrapped = String(raw || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1');
  return decodeXmlOrHtmlEntitiesPass(unwrapped).replace(/\u00a0/g, ' ');
}

export function stripXmlHtmlToText(raw) {
  return cleanXmlOrHtmlToPlainText(raw);
}

function unwrapHarvestFeedLink(rawLink) {
  const cleaned = decodeXmlEntitiesSimple(rawLink).trim();
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (
      /(?:^|\.)bing\.com$/i.test(parsed.hostname) &&
      /apiclick\.aspx/i.test(parsed.pathname)
    ) {
      const targetParam = parsed.searchParams.get('url') || parsed.searchParams.get('u');
      if (targetParam) {
        let candidate = targetParam.trim();
        if (/^https?%3a/i.test(candidate)) {
          try {
            candidate = decodeURIComponent(candidate);
          } catch {
            /* keep raw */
          }
        }
        const targetUrl = new URL(candidate);
        if (targetUrl.protocol === 'http:') {
          targetUrl.protocol = 'https:';
        }
        if (targetUrl.protocol === 'https:') {
          return sanitizeHttpUrl(targetUrl.toString(), 500);
        }
      }
    }
  } catch {
    /* fall through to sanitizeHttpUrl */
  }
  return sanitizeHttpUrl(cleaned, 500);
}

function combineFeedTitleAndDescription(title, description, publisher = '') {
  const cleanTitle = cleanXmlOrHtmlToPlainText(title);
  const cleanDesc = cleanXmlOrHtmlToPlainText(description);
  if (!cleanDesc) return cleanTitle;
  if (!cleanTitle) return cleanDesc;

  const tokenize = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2);

  const knownWords = new Set(tokenize(`${cleanTitle} ${publisher || ''}`));
  const descWords = tokenize(cleanDesc);
  const novelWords = descWords.filter((w) => !knownWords.has(w));
  if (novelWords.length === 0) {
    return cleanTitle;
  }
  return `${cleanTitle}. ${cleanDesc}`;
}

export const VALID_US_STATE_CODES = new Set([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL',
  'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME',
  'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH',
  'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI',
  'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
]);

export const US_STATE_NAME_OR_AP_TO_CODE = Object.freeze({
  alabama: 'AL', 'ala.': 'AL', ala: 'AL',
  alaska: 'AK',
  arizona: 'AZ', 'ariz.': 'AZ', ariz: 'AZ',
  arkansas: 'AR', 'ark.': 'AR', ark: 'AR',
  california: 'CA', 'calif.': 'CA', calif: 'CA',
  colorado: 'CO', 'colo.': 'CO', colo: 'CO',
  connecticut: 'CT', 'conn.': 'CT', conn: 'CT',
  delaware: 'DE', 'del.': 'DE',
  'district of columbia': 'DC', 'd.c.': 'DC',
  florida: 'FL', 'fla.': 'FL', fla: 'FL',
  georgia: 'GA', 'ga.': 'GA',
  hawaii: 'HI',
  idaho: 'ID',
  illinois: 'IL', 'ill.': 'IL',
  indiana: 'IN', 'ind.': 'IN',
  iowa: 'IA',
  kansas: 'KS', 'kan.': 'KS', 'kans.': 'KS',
  kentucky: 'KY', 'ky.': 'KY',
  louisiana: 'LA', 'la.': 'LA',
  maine: 'ME',
  maryland: 'MD', 'md.': 'MD',
  massachusetts: 'MA', 'mass.': 'MA',
  michigan: 'MI', 'mich.': 'MI', mich: 'MI',
  minnesota: 'MN', 'minn.': 'MN', minn: 'MN',
  mississippi: 'MS', 'miss.': 'MS',
  missouri: 'MO', 'mo.': 'MO',
  montana: 'MT', 'mont.': 'MT',
  nebraska: 'NE', 'neb.': 'NE', neb: 'NE',
  nevada: 'NV', 'nev.': 'NV', nev: 'NV',
  'new hampshire': 'NH', 'n.h.': 'NH',
  'new jersey': 'NJ', 'n.j.': 'NJ',
  'new mexico': 'NM', 'n.m.': 'NM',
  'new york': 'NY', 'n.y.': 'NY',
  'north carolina': 'NC', 'n.c.': 'NC',
  'north dakota': 'ND', 'n.d.': 'ND',
  ohio: 'OH',
  oklahoma: 'OK', 'okla.': 'OK', okla: 'OK',
  oregon: 'OR', 'ore.': 'OR',
  pennsylvania: 'PA', 'pa.': 'PA', 'penn.': 'PA',
  'rhode island': 'RI', 'r.i.': 'RI',
  'south carolina': 'SC', 's.c.': 'SC',
  'south dakota': 'SD', 's.d.': 'SD',
  tennessee: 'TN', 'tenn.': 'TN', tenn: 'TN',
  texas: 'TX', 'tex.': 'TX', tex: 'TX',
  utah: 'UT',
  vermont: 'VT', 'vt.': 'VT',
  virginia: 'VA', 'va.': 'VA',
  washington: 'WA', 'wash.': 'WA',
  'west virginia': 'WV', 'w.va.': 'WV',
  wisconsin: 'WI', 'wis.': 'WI', 'wisc.': 'WI',
  wyoming: 'WY', 'wyo.': 'WY',
});

export function normalizeUsStateCode(rawState) {
  const raw = String(rawState || '').trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (VALID_US_STATE_CODES.has(upper)) return upper;
  const lower = raw.toLowerCase().replace(/\s+/g, ' ');
  if (Object.hasOwn(US_STATE_NAME_OR_AP_TO_CODE, lower)) {
    return US_STATE_NAME_OR_AP_TO_CODE[lower];
  }
  const noPeriod = lower.replace(/\./g, '');
  if (Object.hasOwn(US_STATE_NAME_OR_AP_TO_CODE, noPeriod)) {
    return US_STATE_NAME_OR_AP_TO_CODE[noPeriod];
  }
  return null;
}

export const US_STATE_IANA_TIMEZONES = Object.freeze({
  // Eastern Time (21 states + DC)
  CT: 'America/New_York',
  DC: 'America/New_York',
  DE: 'America/New_York',
  FL: 'America/New_York',
  GA: 'America/New_York',
  IN: 'America/New_York',
  KY: 'America/New_York',
  MA: 'America/New_York',
  MD: 'America/New_York',
  ME: 'America/New_York',
  MI: 'America/New_York',
  NC: 'America/New_York',
  NH: 'America/New_York',
  NJ: 'America/New_York',
  NY: 'America/New_York',
  OH: 'America/New_York',
  PA: 'America/New_York',
  RI: 'America/New_York',
  SC: 'America/New_York',
  VA: 'America/New_York',
  VT: 'America/New_York',
  WV: 'America/New_York',
  // Central Time (16 states)
  AL: 'America/Chicago',
  AR: 'America/Chicago',
  IA: 'America/Chicago',
  IL: 'America/Chicago',
  KS: 'America/Chicago',
  LA: 'America/Chicago',
  MN: 'America/Chicago',
  MO: 'America/Chicago',
  MS: 'America/Chicago',
  ND: 'America/Chicago',
  NE: 'America/Chicago',
  OK: 'America/Chicago',
  SD: 'America/Chicago',
  TN: 'America/Chicago',
  TX: 'America/Chicago',
  WI: 'America/Chicago',
  // Mountain Time (6 states + AZ no-DST)
  CO: 'America/Denver',
  ID: 'America/Denver',
  MT: 'America/Denver',
  NM: 'America/Denver',
  UT: 'America/Denver',
  WY: 'America/Denver',
  AZ: 'America/Phoenix',
  // Pacific Time (4 states)
  CA: 'America/Los_Angeles',
  NV: 'America/Los_Angeles',
  OR: 'America/Los_Angeles',
  WA: 'America/Los_Angeles',
  // Alaska & Hawaii
  AK: 'America/Anchorage',
  HI: 'Pacific/Honolulu',
});

export function resolveProspectTimezoneFromState(stateCode) {
  const code = normalizeUsStateCode(stateCode);
  if (code && Object.hasOwn(US_STATE_IANA_TIMEZONES, code)) {
    return US_STATE_IANA_TIMEZONES[code];
  }
  return 'America/Chicago';
}

export const UNAMBIGUOUS_US_POKER_LOCATIONS = Object.freeze([
  // Multi-word campuses & poker hubs first (longest-match precedence)
  { phrase: 'purdue fort wayne', city: 'Fort Wayne', state: 'IN' },
  { phrase: 'fort wayne', city: 'Fort Wayne', state: 'IN' },
  { phrase: 'west lafayette', city: 'West Lafayette', state: 'IN' },
  { phrase: 'notre dame', city: 'South Bend', state: 'IN' },
  { phrase: 'south bend', city: 'South Bend', state: 'IN' },
  { phrase: 'north las vegas', city: 'North Las Vegas', state: 'NV' },
  { phrase: 'las vegas', city: 'Las Vegas', state: 'NV' },
  { phrase: 'ormond beach', city: 'Ormond Beach', state: 'FL' },
  { phrase: 'daytona beach', city: 'Daytona Beach', state: 'FL' },
  { phrase: 'west palm beach', city: 'West Palm Beach', state: 'FL' },
  { phrase: 'pompano beach', city: 'Pompano Beach', state: 'FL' },
  { phrase: 'fort lauderdale', city: 'Fort Lauderdale', state: 'FL' },
  { phrase: 'fort myers', city: 'Fort Myers', state: 'FL' },
  { phrase: 'boca raton', city: 'Boca Raton', state: 'FL' },
  { phrase: 'miami beach', city: 'Miami Beach', state: 'FL' },
  { phrase: 'santa monica', city: 'Santa Monica', state: 'CA' },
  { phrase: 'bell gardens', city: 'Bell Gardens', state: 'CA' },
  { phrase: 'commerce casino', city: 'Commerce', state: 'CA' },
  { phrase: 'los angeles', city: 'Los Angeles', state: 'CA' },
  { phrase: 'san francisco', city: 'San Francisco', state: 'CA' },
  { phrase: 'san diego', city: 'San Diego', state: 'CA' },
  { phrase: 'san jose', city: 'San Jose', state: 'CA' },
  { phrase: 'huntington beach', city: 'Huntington Beach', state: 'CA' },
  { phrase: 'san antonio', city: 'San Antonio', state: 'TX' },
  { phrase: 'fort worth', city: 'Fort Worth', state: 'TX' },
  { phrase: 'el paso', city: 'El Paso', state: 'TX' },
  { phrase: 'round rock', city: 'Round Rock', state: 'TX' },
  { phrase: 'college station', city: 'College Station', state: 'TX' },
  { phrase: 'corpus christi', city: 'Corpus Christi', state: 'TX' },
  { phrase: 'atlantic city', city: 'Atlantic City', state: 'NJ' },
  { phrase: 'new york city', city: 'New York', state: 'NY' },
  { phrase: 'new orleans', city: 'New Orleans', state: 'LA' },
  { phrase: 'baton rouge', city: 'Baton Rouge', state: 'LA' },
  { phrase: 'ann arbor', city: 'Ann Arbor', state: 'MI' },
  { phrase: 'grand rapids', city: 'Grand Rapids', state: 'MI' },
  { phrase: 'colorado springs', city: 'Colorado Springs', state: 'CO' },
  { phrase: 'black hawk', city: 'Black Hawk', state: 'CO' },
  { phrase: 'salt lake city', city: 'Salt Lake City', state: 'UT' },
  { phrase: 'oklahoma city', city: 'Oklahoma City', state: 'OK' },
  { phrase: 'kansas city', city: 'Kansas City', state: 'MO' },
  { phrase: 'st. louis', city: 'St. Louis', state: 'MO' },
  { phrase: 'saint louis', city: 'St. Louis', state: 'MO' },
  { phrase: 'national harbor', city: 'National Harbor', state: 'MD' },
  { phrase: 'virginia beach', city: 'Virginia Beach', state: 'VA' },
  // Unambiguous single-word US cities
  { phrase: 'henderson', city: 'Henderson', state: 'NV' },
  { phrase: 'reno', city: 'Reno', state: 'NV' },
  { phrase: 'savannah', city: 'Savannah', state: 'GA' },
  { phrase: 'atlanta', city: 'Atlanta', state: 'GA' },
  { phrase: 'beaumont', city: 'Beaumont', state: 'TX' },
  { phrase: 'austin', city: 'Austin', state: 'TX' },
  { phrase: 'dallas', city: 'Dallas', state: 'TX' },
  { phrase: 'houston', city: 'Houston', state: 'TX' },
  { phrase: 'lubbock', city: 'Lubbock', state: 'TX' },
  { phrase: 'miami', city: 'Miami', state: 'FL' },
  { phrase: 'tampa', city: 'Tampa', state: 'FL' },
  { phrase: 'orlando', city: 'Orlando', state: 'FL' },
  { phrase: 'sarasota', city: 'Sarasota', state: 'FL' },
  { phrase: 'tallahassee', city: 'Tallahassee', state: 'FL' },
  { phrase: 'hialeah', city: 'Hialeah', state: 'FL' },
  { phrase: 'sacramento', city: 'Sacramento', state: 'CA' },
  { phrase: 'anaheim', city: 'Anaheim', state: 'CA' },
  { phrase: 'fresno', city: 'Fresno', state: 'CA' },
  { phrase: 'bakersfield', city: 'Bakersfield', state: 'CA' },
  { phrase: 'indianapolis', city: 'Indianapolis', state: 'IN' },
  { phrase: 'chicago', city: 'Chicago', state: 'IL' },
  { phrase: 'naperville', city: 'Naperville', state: 'IL' },
  { phrase: 'detroit', city: 'Detroit', state: 'MI' },
  { phrase: 'cleveland', city: 'Cleveland', state: 'OH' },
  { phrase: 'cincinnati', city: 'Cincinnati', state: 'OH' },
  { phrase: 'toledo', city: 'Toledo', state: 'OH' },
  { phrase: 'philadelphia', city: 'Philadelphia', state: 'PA' },
  { phrase: 'pittsburgh', city: 'Pittsburgh', state: 'PA' },
  { phrase: 'boston', city: 'Boston', state: 'MA' },
  { phrase: 'baltimore', city: 'Baltimore', state: 'MD' },
  { phrase: 'shreveport', city: 'Shreveport', state: 'LA' },
  { phrase: 'nashville', city: 'Nashville', state: 'TN' },
  { phrase: 'memphis', city: 'Memphis', state: 'TN' },
  { phrase: 'knoxville', city: 'Knoxville', state: 'TN' },
  { phrase: 'charlotte', city: 'Charlotte', state: 'NC' },
  { phrase: 'raleigh', city: 'Raleigh', state: 'NC' },
  { phrase: 'denver', city: 'Denver', state: 'CO' },
  { phrase: 'phoenix', city: 'Phoenix', state: 'AZ' },
  { phrase: 'scottsdale', city: 'Scottsdale', state: 'AZ' },
  { phrase: 'tempe', city: 'Tempe', state: 'AZ' },
  { phrase: 'tucson', city: 'Tucson', state: 'AZ' },
  { phrase: 'seattle', city: 'Seattle', state: 'WA' },
  { phrase: 'spokane', city: 'Spokane', state: 'WA' },
  { phrase: 'minneapolis', city: 'Minneapolis', state: 'MN' },
  { phrase: 'milwaukee', city: 'Milwaukee', state: 'WI' },
  { phrase: 'tulsa', city: 'Tulsa', state: 'OK' },
  { phrase: 'albuquerque', city: 'Albuquerque', state: 'NM' },
  { phrase: 'honolulu', city: 'Honolulu', state: 'HI' },
  { phrase: 'anchorage', city: 'Anchorage', state: 'AK' },
]);

const CITY_LEADING_STOP_WORDS = new Set([
  'in', 'at', 'near', 'from', 'around', 'across', 'outside', 'downtown', 'greater',
  'the', 'a', 'an', 'of', 'for', 'to', 'by', 'on', 'with', 'and', 'or',
  'annual', 'weekly', 'monthly', 'charity', 'poker', 'tournament', 'fundraiser',
  'gala', 'night', 'casino', 'club', 'league', 'pub', 'bar', 'home', 'game',
  'host', 'hosting', 'hosts', 'hosted', 'live', 'free', 'open', 'classic', 'series',
]);

const NON_CITY_NOUN_RE =
  /\b(?:county|parish|poker|tournament|fundraiser|casino|night|league|club|charity|nonprofit|rotary|elks|vfw|university|college|hotel|resort|news|times|herald|tribune|chronicle|gazette)\b/i;

function cleanCandidateCityPrefix(rawCandidate) {
  const words = String(rawCandidate || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  while (words.length > 0 && CITY_LEADING_STOP_WORDS.has(words[0].toLowerCase())) {
    words.shift();
  }
  if (words.length === 0 || words.length > 3) return null;
  const candidate = words.join(' ');
  if (candidate.length < 3 || candidate.length > 44) return null;
  if (NON_CITY_NOUN_RE.test(candidate)) return null;
  if (!/^[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,2}$/.test(candidate)) return null;
  return candidate;
}

function matchVenueFromGeoOrText(scrubbedText, city, state, venueIndex) {
  if (!venueIndex) return null;
  const list = Array.isArray(venueIndex)
    ? venueIndex
    : Array.isArray(venueIndex?.venues)
      ? venueIndex.venues
      : [];
  if (list.length === 0) return null;

  const lowerText = String(scrubbedText || '').toLowerCase();
  for (const v of list) {
    if (!v || typeof v !== 'object') continue;
    const vName = String(v.name || '').trim();
    const vSlug = String(v.slug || '').trim();
    if (vName.length < 6 || /^room-\d+$/i.test(vSlug)) continue;
    const nameLower = vName.toLowerCase();
    const idx = lowerText.indexOf(nameLower);
    if (idx !== -1) {
      const before = idx === 0 ? ' ' : lowerText[idx - 1];
      const after = idx + nameLower.length >= lowerText.length ? ' ' : lowerText[idx + nameLower.length];
      if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) {
        return v;
      }
    }
  }

  if (city && state) {
    const cLower = city.toLowerCase();
    const sUpper = state.toUpperCase();
    const hit = list.find(
      (v) =>
        v &&
        !/^room-\d+$/i.test(String(v.slug || '')) &&
        String(v.city || '').trim().toLowerCase() === cLower &&
        String(v.state || '').trim().toUpperCase() === sUpper
    );
    if (hit) return hit;
  }
  return null;
}

export function extractGeoFromPokerText(rawText, venueIndex = null) {
  const empty = {
    city: null,
    state: null,
    matchedVenueSlug: null,
    matchedVenueName: null,
    matched_venue_slug: null,
    matched_venue_name: null,
  };
  const cleaned = cleanXmlOrHtmlToPlainText(rawText);
  if (!cleaned) return empty;

  // Scrub poker variant names ("Texas Hold'em", "Pot Limit Omaha", "Omaha Hi-Lo") so they never trigger TX or Omaha, NE
  const scrubbed = cleaned
    .replace(/\btexas\s+hold\s*['\u2019]?em\b/gi, 'holdem')
    .replace(/\bpot[\s-]?limit\s+omaha\b/gi, 'plo')
    .replace(/\bomaha\s+(?:poker|hi[\s/-]?lo|eight|8|plo|cash|tourney|tournament)\b/gi, 'plo');

  let city = null;
  let state = null;

  // 1) Explicit `<City>, <2-letter UPPERCASE ST>` (e.g. "Ormond Beach, FL", "Columbus, OH")
  const commaAbbrRe = /\b([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,3}),\s*([A-Z]{2})\b/g;
  let m;
  while ((m = commaAbbrRe.exec(scrubbed)) !== null) {
    const st = VALID_US_STATE_CODES.has(m[2]) ? m[2] : null;
    if (!st) continue;
    const candCity = cleanCandidateCityPrefix(m[1]);
    if (candCity) {
      city = candCity;
      state = st;
      break;
    }
  }

  // 2) Explicit `<City>, <Full State Name | AP Abbr>` (e.g. "Ormond Beach, Fla.", "Savannah, Georgia", "Santa Monica, Calif.")
  if (!city || !state) {
    const stateNamesAlternation = Object.keys(US_STATE_NAME_OR_AP_TO_CODE)
      .sort((a, b) => b.length - a.length)
      .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|');
    const commaFullRe = new RegExp(
      `\\b([A-Z][A-Za-z.'-]+(?:\\s+[A-Z][A-Za-z.'-]+){0,3}),\\s*(${stateNamesAlternation})(?=$|[^A-Za-z])`,
      'gi'
    );
    while ((m = commaFullRe.exec(scrubbed)) !== null) {
      const st = normalizeUsStateCode(m[2]);
      if (!st) continue;
      const candCity = cleanCandidateCityPrefix(m[1]);
      if (candCity) {
        city = candCity;
        state = st;
        break;
      }
    }
  }

  // 3) Preposition `<in|at|near> <City> <UPPERCASE_ST>` without comma (e.g. "in Dallas TX")
  if (!city || !state) {
    const prepCityStRe = /\b(?:in|at|near|around)\s+([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,2})\s+([A-Z]{2})\b/g;
    while ((m = prepCityStRe.exec(scrubbed)) !== null) {
      const st = VALID_US_STATE_CODES.has(m[2]) ? m[2] : null;
      if (!st || st === 'IN' || st === 'OR' || st === 'ME' || st === 'OK' || st === 'HI') continue;
      const candCity = cleanCandidateCityPrefix(m[1]);
      if (candCity) {
        city = candCity;
        state = st;
        break;
      }
    }
  }

  // 4) Unambiguous US poker cities & university campuses (never guessing ambiguous bare counties)
  if (!city || !state) {
    const lowerScrubbed = scrubbed.toLowerCase();
    for (const loc of UNAMBIGUOUS_US_POKER_LOCATIONS) {
      const idx = lowerScrubbed.indexOf(loc.phrase);
      if (idx === -1) continue;
      const before = idx === 0 ? ' ' : lowerScrubbed[idx - 1];
      const afterIdx = idx + loc.phrase.length;
      const after = afterIdx >= lowerScrubbed.length ? ' ' : lowerScrubbed[afterIdx];
      if (/[a-z0-9]/.test(before) || /[a-z0-9]/.test(after)) continue;
      // Do not match if immediately followed by " County" or " Parish" (e.g. "Wayne County", "Miami County")
      const tail = lowerScrubbed.slice(afterIdx, afterIdx + 12);
      if (/^\s+(?:county|parish)\b/.test(tail)) continue;
      city = loc.city;
      state = loc.state;
      break;
    }
  }

  // 5) Check explicit venue match or `(city, state)` venue directory match
  const matchedVenue = matchVenueFromGeoOrText(scrubbed, city, state, venueIndex);
  if (matchedVenue) {
    if (!city && matchedVenue.city) city = String(matchedVenue.city).trim();
    if (!state && matchedVenue.state) state = normalizeUsStateCode(matchedVenue.state);
  }
  const cleanSlug =
    matchedVenue?.slug && !/^room-\d+$/i.test(String(matchedVenue.slug).trim())
      ? String(matchedVenue.slug).trim()
      : null;
  const cleanVenueName =
    cleanSlug && matchedVenue?.name ? String(matchedVenue.name).trim() : null;

  return {
    city: city || null,
    state: state || null,
    matchedVenueSlug: cleanSlug,
    matchedVenueName: cleanVenueName,
    matched_venue_slug: cleanSlug,
    matched_venue_name: cleanVenueName,
  };
}

export function parsePublicFeedXmlItems(rawXml, maxItems = 25) {
  const xml = String(rawXml || '');
  if (!xml.trim()) return [];
  const blocks = [];
  const itemRe = /<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match;
  while ((match = itemRe.exec(xml)) !== null && blocks.length < maxItems) {
    blocks.push(match[2]);
  }
  const extractTag = (block, tagNames) => {
    for (const tag of tagNames) {
      const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
      const m = re.exec(block);
      if (m && m[1]) return m[1].trim();
    }
    return '';
  };
  const extractAtomHref = (block) => {
    const alt = /<link\b[^>]*\brel=["']alternate["'][^>]*\bhref=["']([^"']+)["'][^>]*>/i.exec(block);
    if (alt && alt[1]) return alt[1].trim();
    const any = /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i.exec(block);
    return any ? any[1].trim() : '';
  };

  const items = [];
  for (const block of blocks) {
    const title = stripXmlHtmlToText(extractTag(block, ['title']));
    const videoId = stripXmlHtmlToText(extractTag(block, ['yt:videoId']));
    const rawExtractedLink =
      extractAtomHref(block) ||
      extractTag(block, ['link', 'guid']) ||
      (videoId ? `https://www.youtube.com/watch?v=${videoId}` : '');
    const unwrappedLink = unwrapHarvestFeedLink(rawExtractedLink) || decodeXmlEntitiesSimple(rawExtractedLink).trim();
    const description = stripXmlHtmlToText(
      extractTag(block, ['media:description', 'description', 'summary', 'content:encoded', 'content'])
    );
    const authorBlock = extractTag(block, ['author']);
    const authorName =
      stripXmlHtmlToText(
        extractTag(authorBlock, ['name']) ||
          extractTag(block, ['News:Source', 'news:source', 'dc:creator', 'source']) ||
          authorBlock
      ) || '';
    const authorUri = decodeXmlEntitiesSimple(extractTag(authorBlock, ['uri'])).trim();
    const pubDate = stripXmlHtmlToText(extractTag(block, ['pubDate', 'published', 'updated']));
    if (title || description) {
      items.push({
        title,
        link: unwrappedLink,
        description,
        author: authorName,
        authorUri,
        pubDate,
        videoId,
      });
    }
  }
  return items;
}

function extractVerbatimHarvestQuote(rawText) {
  const clean = String(rawText || '').trim();
  if (!clean) return null;
  const sentences = clean
    .split(/(?<=[.!?])\s+|\r?\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 10);
  const hit =
    sentences.find((s) => HARVEST_GENUINE_POKER_SIGNAL_RE.test(s)) || sentences[0] || clean;
  if (hit.length <= 140) return hit;
  const cut = hit.slice(0, 140);
  const sp = cut.lastIndexOf(' ');
  return (sp > 36 ? cut.slice(0, sp) : cut).trim();
}

export function inferOrganizerHarvestVertical(rawText, defaultVertical = 'home_games') {
  const text = String(rawText || '');
  const verticalMatches = {
    casino_vendors: /\b(casino\s+(?:night|party|event)s?|poker\s+table\s+rentals?|table\s+rentals?|casino\s+rentals?)\b/i.test(text),
    college_corporate: /\b(college\s+poker|university\s+poker|campus\s+poker|student\s+poker|corporate\s+poker|team\s+building\s+poker|office\s+poker)\b/i.test(text),
    bar_leagues: /\b(bar\s+poker|pub\s+poker|tavern\s+poker|bar\s+league|brewery\s+poker)\b/i.test(text),
    charities: /\b(charity\s+poker|poker\s+fundraiser|fundraiser|nonprofit|501\(?c\)?3|vfw|rotary|elks|knights\s+of\s+columbus)\b/i.test(text),
    creators: /\b(poker\s+vlog|youtube|twitch|streamer|viewer\s+(?:home\s+)?game|subscriber\s+freeroll)\b/i.test(text),
    poker_clubs: /\b(pokeratlas|card\s+room|poker\s+room|social\s+poker\s+club|floor\s+manager)\b/i.test(text),
  };

  if (ALLOWED_VERTICALS.includes(defaultVertical) && verticalMatches[defaultVertical]) {
    return defaultVertical === 'casino_vendors'
      ? resolveCommercialOrCharityVertical({ vertical: 'casino_vendors', text })
      : defaultVertical;
  }
  for (const key of [
    'casino_vendors',
    'college_corporate',
    'bar_leagues',
    'charities',
    'creators',
    'poker_clubs',
  ]) {
    if (verticalMatches[key]) {
      return key === 'casino_vendors'
        ? resolveCommercialOrCharityVertical({ vertical: 'casino_vendors', text })
        : key;
    }
  }
  return ALLOWED_VERTICALS.includes(defaultVertical) ? defaultVertical : 'home_games';
}

function delayIfRealNetwork(fetchImpl, ms) {
  if (fetchImpl !== globalThis.fetch || !(ms > 0)) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchXmlFeedSafe(fetchImpl, url, timeoutMs = 4000) {
  const started = Date.now();
  if (typeof fetchImpl !== 'function') {
    return {
      ok: false,
      httpStatus: null,
      status: 'error',
      error: 'fetch_unavailable',
      text: '',
      durationMs: 0,
    };
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const signal =
        typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(timeoutMs)
          : undefined;
      const resp = await fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
          'User-Agent': 'SmarterPokerGrowthHarvester/3.0 (+https://smarter.poker)',
        },
        ...(signal ? { signal } : {}),
      });
      const durationMs = Date.now() - started;
      if (!resp) {
        return { ok: false, httpStatus: null, status: 'error', error: 'empty_response', text: '', durationMs };
      }
      const httpStatus = Number(resp.status) || (resp.ok ? 200 : 500);
      if (!resp.ok) {
        if ((httpStatus === 429 || httpStatus === 503) && attempt === 0) {
          await delayIfRealNetwork(fetchImpl, 450);
          continue;
        }
        return {
          ok: false,
          httpStatus,
          status:
            httpStatus === 403
              ? 'blocked_403'
              : httpStatus === 404
                ? 'not_found_404'
                : httpStatus === 429
                  ? 'rate_limited_429'
                  : 'error',
          error: `http_${httpStatus}`,
          text: '',
          durationMs,
        };
      }
      const text = String((typeof resp.text === 'function' ? await resp.text() : '') || '');
      const trimmed = text.trimStart();
      if (/^(?:<!doctype\s+html\b|<html\b)/i.test(trimmed)) {
        return {
          ok: false,
          httpStatus,
          status: 'invalid_html_response',
          error: 'invalid_html_response',
          text: '',
          durationMs,
        };
      }
      return { ok: true, httpStatus, status: 'ok', error: null, text, durationMs };
    } catch (err) {
      if (attempt === 0 && /429|503/.test(String(err?.message || ''))) {
        await delayIfRealNetwork(fetchImpl, 450);
        continue;
      }
      return {
        ok: false,
        httpStatus: null,
        status: 'error',
        error: String(err?.message || 'fetch_failed').slice(0, 160),
        text: '',
        durationMs: Date.now() - started,
      };
    }
  }

  return {
    ok: false,
    httpStatus: null,
    status: 'error',
    error: 'fetch_exhausted',
    text: '',
    durationMs: Date.now() - started,
  };
}

function buildHarvestedLeadRecord({
  platform,
  sourceKind,
  vertical,
  authorHandle,
  authorUrl = null,
  postUrl,
  rawText,
  quoteProblem,
  whyFit,
  searchQuery,
  publishedAt = null,
  referenceDate = new Date(),
  venueIndex = null,
  fallbackCity = null,
  fallbackState = null,
}) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const dbVertical = toDbGrowthVertical(vertical);
  const dbPlatform = toDbSocialPlatform(platform);
  const dbSourceKind = toDbSocialSourceKind(sourceKind);
  const normalizedHandle = normalizeHandle(authorHandle);
  const geo = extractGeoFromPokerText(rawText, venueIndex);
  const resolvedCity = geo.city || fallbackCity || null;
  const resolvedState = geo.state || normalizeUsStateCode(fallbackState) || null;
  const { whaleScore, leadTier, urgencyTier } = scoreSocialLead({
    vertical: dbVertical,
    rawText,
    quoteProblem,
    matchedVenueSlug: geo.matched_venue_slug,
    publishedAt,
    referenceDate: refDate,
  });
  const { eventMonth, nextAnniversaryRemindAt } = detectEventMonthAndAnniversary(
    rawText,
    null,
    refDate
  );
  const refCode = generateRefCode();
  const drafted = draftLeadMessages({
    vertical: dbVertical,
    language: 'en',
    quoteProblem,
    city: resolvedCity || '',
    state: resolvedState || '',
    authorHandle,
    rawText,
    matchedVenueName: geo.matched_venue_name || '',
    matchedVenueSlug: geo.matched_venue_slug || '',
    refCode,
  });
  const personalizedAssetPath = buildPersonalizedStartAssetPath({
    vertical: dbVertical,
    authorHandle,
    rawText,
    city: resolvedCity || '',
    state: resolvedState || '',
    matchedVenueSlug: geo.matched_venue_slug || '',
    language: 'en',
    refCode,
  });
  const urgency = detectSocialLeadUrgency({
    text: rawText,
    publishedAt,
    referenceDate: refDate,
  });
  const draftBase = {
    ref_code: refCode,
    vertical: dbVertical,
    language: 'en',
    platform: dbPlatform,
    source_kind: dbSourceKind,
    author_handle: String(authorHandle || 'poker_organizer').trim().slice(0, 120),
    normalized_handle: normalizedHandle,
    author_url: authorUrl ? sanitizeHttpUrl(authorUrl, 300) : null,
    post_url: postUrl,
    raw_text: rawText,
    quote_problem: quoteProblem,
    quote_wish: [],
    quote_objection: [],
    why_fit: whyFit,
    whale_score: whaleScore,
    lead_tier: leadTier,
    urgency_tier: urgencyTier || urgency.urgencyTier,
    city: resolvedCity,
    state: resolvedState,
    matched_venue_slug: geo.matched_venue_slug,
    matched_venue_name: geo.matched_venue_name,
    nonprofit_ein: null,
    nonprofit_revenue_dollars: null,
    event_month: eventMonth ?? null,
    next_anniversary_remind_at: nextAnniversaryRemindAt ?? null,
    search_query: searchQuery,
    public_keyword_reply: drafted.publicKeywordReply,
    outreach_message: drafted.outreachMessage,
    prebuilt_asset_path: personalizedAssetPath || drafted.prebuiltAssetPath,
  };
  const approvalDraft = buildGovernanceSafeSocialDraft(draftBase);
  const adminNotes = serializeSocialLeadMeta('', {
    note: urgency.adminTag || '',
    urgencyTier: urgency.urgencyTier !== 'standard' ? urgency.urgencyTier : null,
    approvalDraftText: approvalDraft,
  });
  return {
    ...draftBase,
    admin_notes: adminNotes,
  };
}

export const US_POKER_METRO_ROTATION_SHARDS = Object.freeze([
  Object.freeze([
    { metro: 'Austin Texas', city: 'Austin', state: 'TX', stateName: 'Texas' },
    { metro: 'Chicago Illinois', city: 'Chicago', state: 'IL', stateName: 'Illinois' },
    { metro: 'Detroit Michigan', city: 'Detroit', state: 'MI', stateName: 'Michigan' },
    { metro: 'Columbus Ohio', city: 'Columbus', state: 'OH', stateName: 'Ohio' },
    { metro: 'Indianapolis Indiana', city: 'Indianapolis', state: 'IN', stateName: 'Indiana' },
    { metro: 'Miami Florida', city: 'Miami', state: 'FL', stateName: 'Florida' },
    { metro: 'Los Angeles California', city: 'Los Angeles', state: 'CA', stateName: 'California' },
    { metro: 'Las Vegas Nevada', city: 'Las Vegas', state: 'NV', stateName: 'Nevada' },
  ]),
  Object.freeze([
    { metro: 'Dallas Texas', city: 'Dallas', state: 'TX', stateName: 'Texas' },
    { metro: 'Naperville Illinois', city: 'Naperville', state: 'IL', stateName: 'Illinois' },
    { metro: 'Grand Rapids Michigan', city: 'Grand Rapids', state: 'MI', stateName: 'Michigan' },
    { metro: 'Cleveland Ohio', city: 'Cleveland', state: 'OH', stateName: 'Ohio' },
    { metro: 'Fort Wayne Indiana', city: 'Fort Wayne', state: 'IN', stateName: 'Indiana' },
    { metro: 'Tampa Florida', city: 'Tampa', state: 'FL', stateName: 'Florida' },
    { metro: 'San Diego California', city: 'San Diego', state: 'CA', stateName: 'California' },
    { metro: 'Reno Nevada', city: 'Reno', state: 'NV', stateName: 'Nevada' },
  ]),
  Object.freeze([
    { metro: 'Houston Texas', city: 'Houston', state: 'TX', stateName: 'Texas' },
    { metro: 'Philadelphia Pennsylvania', city: 'Philadelphia', state: 'PA', stateName: 'Pennsylvania' },
    { metro: 'New York NY', city: 'New York', state: 'NY', stateName: 'New York' },
    { metro: 'Manchester New Hampshire', city: 'Manchester', state: 'NH', stateName: 'New Hampshire' },
    { metro: 'Denver Colorado', city: 'Denver', state: 'CO', stateName: 'Colorado' },
    { metro: 'Phoenix Arizona', city: 'Phoenix', state: 'AZ', stateName: 'Arizona' },
    { metro: 'Baltimore Maryland', city: 'Baltimore', state: 'MD', stateName: 'Maryland' },
    { metro: 'Boston Massachusetts', city: 'Boston', state: 'MA', stateName: 'Massachusetts' },
  ]),
  Object.freeze([
    { metro: 'San Antonio Texas', city: 'San Antonio', state: 'TX', stateName: 'Texas' },
    { metro: 'Pittsburgh Pennsylvania', city: 'Pittsburgh', state: 'PA', stateName: 'Pennsylvania' },
    { metro: 'Buffalo New York', city: 'Buffalo', state: 'NY', stateName: 'New York' },
    { metro: 'Nashua New Hampshire', city: 'Nashua', state: 'NH', stateName: 'New Hampshire' },
    { metro: 'Colorado Springs Colorado', city: 'Colorado Springs', state: 'CO', stateName: 'Colorado' },
    { metro: 'Scottsdale Arizona', city: 'Scottsdale', state: 'AZ', stateName: 'Arizona' },
    { metro: 'National Harbor Maryland', city: 'National Harbor', state: 'MD', stateName: 'Maryland' },
    { metro: 'Worcester Massachusetts', city: 'Worcester', state: 'MA', stateName: 'Massachusetts' },
  ]),
  Object.freeze([
    { metro: 'Charlotte North Carolina', city: 'Charlotte', state: 'NC', stateName: 'North Carolina' },
    { metro: 'Atlanta Georgia', city: 'Atlanta', state: 'GA', stateName: 'Georgia' },
    { metro: 'New Orleans Louisiana', city: 'New Orleans', state: 'LA', stateName: 'Louisiana' },
    { metro: 'St. Louis Missouri', city: 'St. Louis', state: 'MO', stateName: 'Missouri' },
    { metro: 'Minneapolis Minnesota', city: 'Minneapolis', state: 'MN', stateName: 'Minnesota' },
    { metro: 'Seattle Washington', city: 'Seattle', state: 'WA', stateName: 'Washington' },
    { metro: 'Portland Oregon', city: 'Portland', state: 'OR', stateName: 'Oregon' },
    { metro: 'Atlantic City New Jersey', city: 'Atlantic City', state: 'NJ', stateName: 'New Jersey' },
  ]),
  Object.freeze([
    { metro: 'Raleigh North Carolina', city: 'Raleigh', state: 'NC', stateName: 'North Carolina' },
    { metro: 'Savannah Georgia', city: 'Savannah', state: 'GA', stateName: 'Georgia' },
    { metro: 'Baton Rouge Louisiana', city: 'Baton Rouge', state: 'LA', stateName: 'Louisiana' },
    { metro: 'Kansas City Missouri', city: 'Kansas City', state: 'MO', stateName: 'Missouri' },
    { metro: 'St. Paul Minnesota', city: 'St. Paul', state: 'MN', stateName: 'Minnesota' },
    { metro: 'Spokane Washington', city: 'Spokane', state: 'WA', stateName: 'Washington' },
    { metro: 'Eugene Oregon', city: 'Eugene', state: 'OR', stateName: 'Oregon' },
    { metro: 'Newark New Jersey', city: 'Newark', state: 'NJ', stateName: 'New Jersey' },
  ]),
  Object.freeze([
    { metro: 'Hartford Connecticut', city: 'Hartford', state: 'CT', stateName: 'Connecticut' },
    { metro: 'Richmond Virginia', city: 'Richmond', state: 'VA', stateName: 'Virginia' },
    { metro: 'Nashville Tennessee', city: 'Nashville', state: 'TN', stateName: 'Tennessee' },
    { metro: 'Milwaukee Wisconsin', city: 'Milwaukee', state: 'WI', stateName: 'Wisconsin' },
    { metro: 'Des Moines Iowa', city: 'Des Moines', state: 'IA', stateName: 'Iowa' },
    { metro: 'Oklahoma City Oklahoma', city: 'Oklahoma City', state: 'OK', stateName: 'Oklahoma' },
    { metro: 'Louisville Kentucky', city: 'Louisville', state: 'KY', stateName: 'Kentucky' },
    { metro: 'Charleston South Carolina', city: 'Charleston', state: 'SC', stateName: 'South Carolina' },
  ]),
  Object.freeze([
    { metro: 'Stamford Connecticut', city: 'Stamford', state: 'CT', stateName: 'Connecticut' },
    { metro: 'Virginia Beach Virginia', city: 'Virginia Beach', state: 'VA', stateName: 'Virginia' },
    { metro: 'Memphis Tennessee', city: 'Memphis', state: 'TN', stateName: 'Tennessee' },
    { metro: 'Madison Wisconsin', city: 'Madison', state: 'WI', stateName: 'Wisconsin' },
    { metro: 'Cedar Rapids Iowa', city: 'Cedar Rapids', state: 'IA', stateName: 'Iowa' },
    { metro: 'Tulsa Oklahoma', city: 'Tulsa', state: 'OK', stateName: 'Oklahoma' },
    { metro: 'Lexington Kentucky', city: 'Lexington', state: 'KY', stateName: 'Kentucky' },
    { metro: 'Wichita Kansas', city: 'Wichita', state: 'KS', stateName: 'Kansas' },
  ]),
]);

export function selectHourlyMetroQueryShard(refDate = new Date(), options = {}) {
  let hourVal = 0;
  let dayVal = 0;
  if (typeof refDate === 'number' && Number.isFinite(refDate)) {
    hourVal = Math.floor(refDate);
  } else {
    const d = refDate instanceof Date ? refDate : new Date(refDate);
    hourVal = Number.isNaN(d.getTime()) ? 0 : d.getUTCHours();
    dayVal = Number.isNaN(d.getTime()) ? 0 : Math.floor(d.getTime() / 86_400_000);
  }

  const shardPool =
    Array.isArray(options) && options.length > 0
      ? options
      : US_POKER_METRO_ROTATION_SHARDS;
  const totalShards = shardPool.length || 8;
  const shardIndex = ((hourVal % totalShards) + totalShards) % totalShards;
  const requestedShardsPerHour =
    options && !Array.isArray(options) && Number.isFinite(Number(options.shardsPerHour))
      ? Math.max(1, Math.min(totalShards, Math.trunc(Number(options.shardsPerHour))))
      : 1;

  const markets = [];
  for (let s = 0; s < requestedShardsPerHour; s += 1) {
    const slice = shardPool[(shardIndex + s) % totalShards];
    if (Array.isArray(slice)) markets.push(...slice);
  }
  const primaryMetro =
    markets.length > 0
      ? markets[(Math.abs(dayVal) + Math.abs(hourVal)) % markets.length]
      : { metro: 'Austin Texas', city: 'Austin', state: 'TX', stateName: 'Texas' };

  const makeTemplateQueriesForMarket = (m) => [
    {
      defaultVertical: 'charities',
      sourceKind: 'event_schema',
      source_kind: 'event_schema',
      query: `"upcoming charity poker tournament" ${m.metro}`,
      bingQuery: `upcoming charity poker tournament ${m.city} ${m.state}`,
      city: m.city,
      state: m.state,
      metro: m.metro,
    },
    {
      defaultVertical: 'charities',
      sourceKind: 'event_schema',
      source_kind: 'event_schema',
      query: `"annual casino night fundraiser" "poker" ${m.metro}`,
      bingQuery: `annual casino night fundraiser poker ${m.city} ${m.state}`,
      city: m.city,
      state: m.state,
      metro: m.metro,
    },
    {
      defaultVertical: 'bar_leagues',
      sourceKind: 'event_schema',
      source_kind: 'event_schema',
      query: `"bar poker league" ${m.metro}`,
      bingQuery: `bar poker league ${m.city} ${m.state}`,
      city: m.city,
      state: m.state,
      metro: m.metro,
    },
    {
      defaultVertical: 'charities',
      sourceKind: 'state_registry',
      source_kind: 'state_registry',
      query: `"charitable gaming" "poker" ${m.stateName}`,
      bingQuery: `charitable gaming poker ${m.stateName}`,
      city: m.city,
      state: m.state,
      metro: m.metro,
    },
    {
      defaultVertical: 'bar_leagues',
      sourceKind: 'event_feed',
      source_kind: 'event_feed',
      query: `"free bar poker" league schedule ${m.metro}`,
      bingQuery: `free bar poker league schedule ${m.city} ${m.state}`,
      city: m.city,
      state: m.state,
      metro: m.metro,
    },
    {
      defaultVertical: 'home_games',
      sourceKind: 'event_feed',
      source_kind: 'event_feed',
      query: `site:meetup.com "poker" tournament ${m.city} ${m.state}`,
      bingQuery: `site:meetup.com poker tournament ${m.city} ${m.state}`,
      city: m.city,
      state: m.state,
      metro: m.metro,
    },
  ];

  const queries = [];
  const cronQueries = [];
  for (let i = 0; i < markets.length; i += 1) {
    const m = markets[i];
    const marketSpecs = makeTemplateQueriesForMarket(m);
    queries.push(...marketSpecs);
    // Pick 1 rotating pre-event query per market for live hourly cron ticks so all 8 markets
    // and pre-event templates rotate cleanly every hour
    cronQueries.push(marketSpecs[(i + Math.abs(dayVal)) % marketSpecs.length]);
  }

  return {
    shardIndex,
    markets,
    metros: markets,
    primaryMetro,
    city: primaryMetro.city,
    state: primaryMetro.state,
    metro: primaryMetro.metro,
    stateName: primaryMetro.stateName,
    queries,
    cronQueries,
  };
}

const PROPUBLICA_NOISE_TAIL_RE =
  /\b(?:hosts?|hosting|to\s+host|announces?|invites?|returns?|presents?|charity\s+poker|poker\s+tournament|poker\s+fundraiser|casino\s+night|texas\s+hold\s*['\u2019]?em|holdem|fundraiser|tournament|poker\s+night)\b[\s\S]*$/i;

const PROPUBLICA_STOP_TOKENS = new Set([
  'the', 'of', 'for', 'and', 'inc', 'corp', 'llc', 'co', 'in', 'at', 'to', 'a', 'an',
  'club', 'foundation', 'charity', 'charities', 'association', 'society', 'fund',
  'chapter', 'post', 'lodge', 'council', 'nonprofit', 'organization',
]);

function formatNonprofitEin(rawEin) {
  const str = String(rawEin ?? '').trim();
  if (/^\d{2}-\d{7}$/.test(str)) return str;
  const digits = str.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 9) return null;
  const padded = digits.padStart(9, '0');
  return `${padded.slice(0, 2)}-${padded.slice(2)}`;
}

function extractProPublicaSearchOrgQuery(orgOrHeadline) {
  const extracted = extractOrganizationTitleFromLead({ rawText: orgOrHeadline });
  if (extracted && extracted.length >= 4) return extracted;

  let cleaned = cleanXmlOrHtmlToPlainText(orgOrHeadline)
    .replace(/\s+-\s+[A-Za-z0-9 .&'/-]{2,45}$/, '')
    .replace(PROPUBLICA_NOISE_TAIL_RE, '')
    .replace(/^(?:Annual|Upcoming|\d+(?:st|nd|rd|th)\s+Annual)\s+/i, '')
    .replace(/[^A-Za-z0-9 &'./-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length > 72) {
    cleaned = cleaned.split(/\s+/).slice(0, 7).join(' ');
  }
  return cleaned.length >= 3 ? cleaned : '';
}

export async function enrichCharityLeadWithProPublica501c3(
  orgOrHeadline,
  { state = null, fetchImpl = globalThis.fetch, timeoutMs = 2800 } = {}
) {
  const empty = {
    matched: false,
    nonprofitName: null,
    nonprofitEin: null,
    nonprofitRevenueDollars: null,
    whaleScoreBoost: 0,
  };
  if (typeof fetchImpl !== 'function') return empty;

  const queryName = extractProPublicaSearchOrgQuery(orgOrHeadline);
  if (!queryName || queryName.length < 3) return empty;
  const cleanState = normalizeUsStateCode(state);
  const safeTimeout = Math.max(300, Math.min(8000, Math.round(Number(timeoutMs) || 2800)));

  const url = `https://projects.propublica.org/nonprofits/api/v2/search.json?q=${encodeURIComponent(
    queryName
  )}${cleanState ? `&state%5Bid%5D=${encodeURIComponent(cleanState)}` : ''}`;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), safeTimeout) : null;

  try {
    const resp = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!resp || !resp.ok || typeof resp.json !== 'function') return empty;
    const payload = await resp.json();
    const orgs = Array.isArray(payload?.organizations) ? payload.organizations : [];
    if (orgs.length === 0) return empty;

    const tokenize = (s) =>
      String(s || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !PROPUBLICA_STOP_TOKENS.has(w));

    const queryTokens = tokenize(queryName);
    let bestOrg = null;
    let bestScore = -1;

    for (const candidate of orgs.slice(0, 10)) {
      if (!candidate || typeof candidate !== 'object' || !candidate.name) continue;
      const candState = normalizeUsStateCode(candidate.state);
      if (cleanState && candState && candState !== cleanState) continue;

      const candNameLower = String(candidate.name).toLowerCase();
      const queryLower = queryName.toLowerCase();
      const candTokens = new Set(tokenize(candidate.name));
      let overlap = 0;
      for (const t of queryTokens) {
        if (candTokens.has(t)) overlap += 1;
      }

      const exactSubstring =
        candNameLower.includes(queryLower) || queryLower.includes(candNameLower);
      if (!exactSubstring && queryTokens.length > 0 && overlap === 0) {
        continue;
      }

      const matchScore =
        (exactSubstring ? 10 : 0) +
        overlap * 4 +
        (cleanState && candState === cleanState ? 3 : 0);
      if (matchScore > bestScore) {
        bestScore = matchScore;
        bestOrg = candidate;
      }
    }

    if (!bestOrg) return empty;
    const formattedEin = formatNonprofitEin(bestOrg.strein || bestOrg.ein);
    if (!formattedEin) return empty;

    const rawRev = Number(
      bestOrg.totrevenue ||
        bestOrg.totfuncexpns ||
        bestOrg.totassetsend ||
        bestOrg.revenue_amount ||
        bestOrg.income_amount ||
        0
    );
    const nonprofitRevenueDollars =
      Number.isFinite(rawRev) && rawRev >= 0 ? Math.round(rawRev) : 0;
    const whaleScoreBoost =
      nonprofitRevenueDollars >= 1_000_000
        ? 14
        : nonprofitRevenueDollars >= 250_000
          ? 8
          : 0;

    return {
      matched: true,
      nonprofitName: sanitizeCsvFormulaInjection(String(bestOrg.name).trim(), 140),
      nonprofitEin: formattedEin,
      nonprofitRevenueDollars,
      whaleScoreBoost,
    };
  } catch {
    return empty;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function harvestPublicNewsOrganizerLeads({
  fetchImpl = globalThis.fetch,
  timeoutMs = 4000,
  referenceDate = new Date(),
  queries = NEWS_ORGANIZER_HARVEST_QUERIES,
  venueIndex = null,
} = {}) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowIso = refDate.toISOString();
  const safeTimeout = Math.max(500, Math.min(10_000, Number(timeoutMs) || 4000));
  const querySpecs = Array.isArray(queries) && queries.length > 0 ? queries : NEWS_ORGANIZER_HARVEST_QUERIES;
  const sequentialPaceMs = querySpecs.length > 8 ? 140 : 280;

  const providers = [
    {
      platform: 'google_news',
      sequential: true,
      resolveQuery: (spec) => String(spec?.query || '').trim(),
      buildUrl: (q) =>
        `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`,
    },
    {
      platform: 'bing_news',
      sequential: false,
      resolveQuery: (spec) =>
        String(
          spec?.bingQuery ||
            String(spec?.query || '')
              .replace(/\s+OR\s+/gi, ' ')
              .replace(/"/g, '')
              .replace(/\s+/g, ' ')
        ).trim(),
      buildUrl: (q) =>
        `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss`,
    },
  ];

  const telemetry = {
    google_news: {
      fetched: 0,
      accepted: 0,
      count: 0,
      yield: 0,
      httpStatus: null,
      status: 'ok',
      error: null,
      durationMs: 0,
      zeroYieldAnomaly: false,
      lastSuccessAt: null,
    },
    bing_news: {
      fetched: 0,
      accepted: 0,
      count: 0,
      yield: 0,
      httpStatus: null,
      status: 'ok',
      error: null,
      durationMs: 0,
      zeroYieldAnomaly: false,
      lastSuccessAt: null,
    },
  };

  const leads = [];
  const seenKeys = new Set();

  await Promise.all(
    providers.map(async (provider) => {
      const t0 = Date.now();
      const results = [];
      if (provider.sequential) {
        for (let i = 0; i < querySpecs.length; i += 1) {
          if (i > 0) await delayIfRealNetwork(fetchImpl, sequentialPaceMs);
          const spec = querySpecs[i];
          const qStr = provider.resolveQuery(spec);
          const url = provider.buildUrl(qStr);
          const meta = await fetchXmlFeedSafe(fetchImpl, url, safeTimeout);
          results.push({ spec, qStr, meta });
        }
      } else {
        const batch = await Promise.all(
          querySpecs.map(async (spec) => {
            const qStr = provider.resolveQuery(spec);
            const url = provider.buildUrl(qStr);
            const meta = await fetchXmlFeedSafe(fetchImpl, url, safeTimeout);
            return { spec, qStr, meta };
          })
        );
        results.push(...batch);
      }

      let anyOk = false;
      let any403 = false;
      let firstError = null;
      let lastOkHttpStatus = null;
      let lastErrHttpStatus = null;
      const metric = telemetry[provider.platform];

      for (const { spec, qStr, meta } of results) {
        if (meta.ok) {
          anyOk = true;
          lastOkHttpStatus = meta.httpStatus || 200;
        } else {
          if (meta.httpStatus !== null) lastErrHttpStatus = meta.httpStatus;
          if (meta.status === 'blocked_403') any403 = true;
          else if (meta.error && !firstError) firstError = meta.error;
        }

        const items = meta.ok && meta.text ? parsePublicFeedXmlItems(meta.text, 15) : [];
        metric.fetched += items.length;

        for (const item of items) {
          const titleSourceMatch = /\s+-\s+([A-Za-z0-9 .&'/-]{2,50})$/.exec(item.title || '');
          const publisherName =
            item.author ||
            (titleSourceMatch ? titleSourceMatch[1].trim() : '') ||
            `${provider.platform}_${spec.defaultVertical}`;
          const rawText = combineFeedTitleAndDescription(
            item.title,
            item.description,
            publisherName
          ).slice(0, 4000);
          if (
            !rawText ||
            isNonPokerHarvestNoise(rawText) ||
            isMeetupTopicPage(item.title) ||
            !HARVEST_GENUINE_POKER_SIGNAL_RE.test(rawText)
          ) {
            continue;
          }
          const postUrl = unwrapHarvestFeedLink(item.link);
          if (!postUrl) continue;

          const span = extractVerbatimHarvestQuote(rawText);
          if (!span) continue;
          const quoteCheck = verifyVerbatimQuotes(rawText, { problem: [span] });
          if (!quoteCheck.ok) continue;

          const normalizedHandle = normalizeHandle(publisherName);
          const dedupKey = `${provider.platform}|${normalizedHandle}|${postUrl}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);

          const vertical = inferOrganizerHarvestVertical(rawText, spec.defaultVertical);
          // A magazine's piece on a named charity event is still that charity's lead.
          if (/^(?:home_games|bar_leagues)$/.test(vertical) && isPokerNewsDesk(publisherName)) continue;
          const resolvedSourceKind = toDbSocialSourceKind(
            spec?.sourceKind || spec?.source_kind || 'news_event'
          );
          leads.push(
            buildHarvestedLeadRecord({
              platform: provider.platform,
              sourceKind: resolvedSourceKind,
              vertical,
              authorHandle: publisherName,
              authorUrl: item.authorUri || null,
              postUrl,
              rawText,
              quoteProblem: quoteCheck.verified.problem,
              whyFit: `${provider.platform === 'google_news' ? 'Google News' : 'Bing News'} organizer event signal for ${vertical}`,
              searchQuery: `${provider.platform}:${qStr}`.slice(0, 160),
              publishedAt: item.pubDate || null,
              referenceDate: refDate,
              venueIndex,
              fallbackCity: spec?.city || null,
              fallbackState: spec?.state || null,
            })
          );
          metric.accepted += 1;
        }
      }

      metric.durationMs = Date.now() - t0;
      metric.count = metric.accepted;
      metric.yield = metric.accepted;
      metric.httpStatus = anyOk ? lastOkHttpStatus || 200 : lastErrHttpStatus;
      metric.status = anyOk ? 'ok' : any403 ? 'blocked_403' : 'error';
      metric.lastSuccessAt = anyOk ? nowIso : null;
      metric.error = anyOk ? null : firstError || `${provider.platform}_unavailable`;
      metric.zeroYieldAnomaly = metric.status !== 'ok' || metric.fetched === 0;
    })
  );

  return {
    ok: telemetry.google_news.status === 'ok' || telemetry.bing_news.status === 'ok',
    leads,
    candidates: leads,
    telemetry,
  };
}

export async function harvestPublicCreatorYoutubeLeads({
  fetchImpl = globalThis.fetch,
  timeoutMs = 4000,
  referenceDate = new Date(),
  channels = CREATOR_YOUTUBE_HARVEST_CHANNELS,
  venueIndex = null,
} = {}) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowIso = refDate.toISOString();
  const safeTimeout = Math.max(500, Math.min(10_000, Number(timeoutMs) || 4000));
  const channelList =
    Array.isArray(channels) && channels.length > 0 ? channels : CREATOR_YOUTUBE_HARVEST_CHANNELS;

  const t0 = Date.now();
  const googleChannels = [];
  const otherChannels = [];
  for (const ch of channelList) {
    const u = typeof ch?.feedUrl === 'string' ? ch.feedUrl.trim() : '';
    if (u.includes('news.google.com')) googleChannels.push(ch);
    else otherChannels.push(ch);
  }

  const runSingleChannel = async (channel) => {
    const explicitFeedUrl = typeof channel?.feedUrl === 'string' ? channel.feedUrl.trim() : '';
    const channelId = String(channel?.channelId || '').trim();
    const isRealUcId = /^UC[A-Za-z0-9_-]{20,}$/.test(channelId);
    if (!explicitFeedUrl && !isRealUcId) {
      return {
        channel,
        meta: {
          ok: false,
          httpStatus: null,
          status: 'error',
          error: 'missing_valid_youtube_channel_id',
          text: '',
          durationMs: 0,
        },
      };
    }
    const url =
      explicitFeedUrl ||
      `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
    const meta = await fetchXmlFeedSafe(fetchImpl, url, safeTimeout);
    return { channel, meta };
  };

  const [pacedGoogleResults, parallelOtherResults] = await Promise.all([
    (async () => {
      const out = [];
      for (let i = 0; i < googleChannels.length; i += 1) {
        if (i > 0) await delayIfRealNetwork(fetchImpl, 280);
        out.push(await runSingleChannel(googleChannels[i]));
      }
      return out;
    })(),
    Promise.all(otherChannels.map(runSingleChannel)),
  ]);

  const resultByChannel = new Map();
  for (const r of [...pacedGoogleResults, ...parallelOtherResults]) {
    resultByChannel.set(r.channel, r);
  }
  const feedResults = channelList.map((ch) => resultByChannel.get(ch)).filter(Boolean);

  const metric = {
    fetched: 0,
    accepted: 0,
    count: 0,
    yield: 0,
    httpStatus: null,
    status: 'ok',
    error: null,
    durationMs: 0,
    zeroYieldAnomaly: false,
    lastSuccessAt: null,
    channelsChecked: channelList.length,
    channelsOk: 0,
  };

  const channelStatuses = [];
  const leads = [];
  const seenKeys = new Set();
  let anyOk = false;
  let any403 = false;
  let firstError = null;
  let lastOkHttpStatus = null;
  let lastErrHttpStatus = null;

  for (const { channel, meta } of feedResults) {
    channelStatuses.push({
      channelId: channel?.channelId || null,
      handle: channel?.handle || null,
      ok: meta.ok,
      httpStatus: meta.httpStatus,
      status: meta.status,
      error: meta.error,
      durationMs: meta.durationMs,
    });
    if (meta.ok) {
      anyOk = true;
      metric.channelsOk += 1;
      lastOkHttpStatus = meta.httpStatus || 200;
    } else {
      if (meta.httpStatus !== null) lastErrHttpStatus = meta.httpStatus;
      if (meta.status === 'blocked_403') any403 = true;
      else if (meta.error && !firstError) firstError = meta.error;
    }

    const items = meta.ok && meta.text ? parsePublicFeedXmlItems(meta.text, 6) : [];
    metric.fetched += items.length;

    for (const item of items) {
      const rawText = combineFeedTitleAndDescription(
        item.title,
        item.description,
        item.author || channel?.displayName || ''
      ).slice(0, 4000);
      if (
        !rawText ||
        isNonPokerHarvestNoise(rawText) ||
        !HARVEST_GENUINE_POKER_SIGNAL_RE.test(rawText)
      ) {
        continue;
      }
      const postUrl = unwrapHarvestFeedLink(item.link);
      if (!postUrl) continue;

      const span = extractVerbatimHarvestQuote(rawText);
      if (!span) continue;
      const quoteCheck = verifyVerbatimQuotes(rawText, { problem: [span] });
      if (!quoteCheck.ok) continue;

      const authorHandle = String(
        channel?.handle || item.author || channel?.displayName || 'youtube_poker_creator'
      )
        .trim()
        .slice(0, 120);
      const normalizedHandle = normalizeHandle(authorHandle);
      const dedupKey = `youtube|${normalizedHandle}|${postUrl}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      const cleanChannelId = String(channel?.channelId || '').trim();
      const isRealYoutubeUcId = /^UC[A-Za-z0-9_-]{20,}$/.test(cleanChannelId);
      let postOrigin = '';
      try {
        postOrigin = new URL(postUrl).origin;
      } catch {
        postOrigin = '';
      }
      const authorUrl =
        sanitizeHttpUrl(
          item.authorUri ||
            (isRealYoutubeUcId
              ? `https://www.youtube.com/channel/${encodeURIComponent(cleanChannelId)}`
              : postOrigin),
          300
        ) || null;

      leads.push(
        buildHarvestedLeadRecord({
          platform: 'youtube',
          sourceKind: 'streamer_directory',
          vertical: 'creators',
          authorHandle,
          authorUrl,
          postUrl,
          rawText,
          quoteProblem: quoteCheck.verified.problem,
          whyFit: `Public YouTube poker creator upload (${channel?.displayName || authorHandle}) eligible for viewer freeroll & stream blind clock partnership`,
          searchQuery: `youtube_atom:${cleanChannelId || authorHandle}`.slice(0, 160),
          publishedAt: item.pubDate || null,
          referenceDate: refDate,
          venueIndex,
        })
      );
      metric.accepted += 1;
    }
  }

  metric.durationMs = Date.now() - t0;
  metric.count = metric.accepted;
  metric.yield = metric.accepted;
  metric.httpStatus = anyOk ? lastOkHttpStatus || 200 : lastErrHttpStatus;
  metric.status = anyOk ? 'ok' : any403 ? 'blocked_403' : 'error';
  metric.lastSuccessAt = anyOk ? nowIso : null;
  metric.error = anyOk ? null : firstError || 'youtube_feeds_unavailable';
  metric.zeroYieldAnomaly = metric.status !== 'ok' || metric.fetched === 0;

  return {
    ok: anyOk,
    leads,
    candidates: leads,
    channelStatuses,
    telemetry: metric,
  };
}

const META_LEADGEN_VERTICAL_ALIAS_MAP = Object.freeze({
  home_games: 'home_games',
  home_game: 'home_games',
  'home-game': 'home_games',
  poker_clubs: 'poker_clubs',
  poker_club: 'poker_clubs',
  'poker-club': 'poker_clubs',
  charities: 'charities',
  charity: 'charities',
  charity_poker: 'charities',
  'charity-poker': 'charities',
  online_players: 'online_players',
  online_player: 'online_players',
  'play-online': 'online_players',
  casino_vendors: 'casino_vendors',
  casino_vendor: 'casino_vendors',
  'casino-vendor': 'casino_vendors',
  college_corporate: 'college_corporate',
  campus_league: 'college_corporate',
  'campus-league': 'college_corporate',
  bar_leagues: 'bar_leagues',
  bar_league: 'bar_leagues',
  'bar-league': 'bar_leagues',
  creators: 'creators',
  creator: 'creators',
});

function cleanInstantFormFieldText(val, maxLen = 140) {
  if (typeof val !== 'string') return null;
  const trimmed = val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

function resolveInstantFormGrowthVertical(rawVertical, adName = '') {
  const key = String(rawVertical || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
  if (META_LEADGEN_VERTICAL_ALIAS_MAP[key]) return META_LEADGEN_VERTICAL_ALIAS_MAP[key];
  if (ALLOWED_VERTICALS.includes(key)) return key;

  const hint = `${key} ${String(adName || '').toLowerCase()}`;
  if (/\b(charity|fundraiser|nonprofit|501c3|gala)\b/.test(hint)) return 'charities';
  if (/\b(bar|pub|tavern|brewery|league)\b/.test(hint)) return 'bar_leagues';
  if (/\b(vendor|casino_night|rental)\b/.test(hint)) return 'casino_vendors';
  if (/\b(club|card_room|cardroom|commander)\b/.test(hint)) return 'poker_clubs';
  if (/\b(campus|college|fraternity|corporate)\b/.test(hint)) return 'college_corporate';
  if (/\b(creator|streamer|youtube|twitch)\b/.test(hint)) return 'creators';
  return 'home_games';
}

export function extractGrowthInstantFormFields(fieldData = [], directObj = {}) {
  const fieldMap = {};
  if (Array.isArray(fieldData)) {
    for (const item of fieldData) {
      if (!item || typeof item.name !== 'string') continue;
      const k = item.name.trim().toLowerCase();
      const val = Array.isArray(item.values)
        ? String(item.values[0] ?? '').trim()
        : typeof item.value === 'string'
          ? item.value.trim()
          : '';
      if (k && val && !fieldMap[k]) {
        fieldMap[k] = val;
      }
    }
  }

  const pick = (...keys) => {
    for (const k of keys) {
      const directVal = directObj?.[k];
      if (typeof directVal === 'string' && directVal.trim()) return directVal.trim();
      const lower = k.toLowerCase();
      if (typeof fieldMap[lower] === 'string' && fieldMap[lower]) return fieldMap[lower];
    }
    return '';
  };

  const email = pick('email', 'work_email', 'email_address');
  const phone = pick('phone', 'phone_number', 'mobile_phone', 'work_phone_number');
  const firstPart = cleanInstantFormFieldText(pick('first_name', 'firstName'), 60);
  const lastPart = cleanInstantFormFieldText(pick('last_name', 'lastName'), 60);
  const combinedParts = [firstPart, lastPart].filter(Boolean).join(' ');
  const submittedFull = cleanInstantFormFieldText(pick('full_name', 'fullName', 'contact_name', 'name'), 120);
  const resolvedContactName = submittedFull || (combinedParts ? combinedParts.slice(0, 120) : null);

  const organizationName = cleanInstantFormFieldText(
    pick('organization_name', 'organizationName', 'company_name', 'club_name', 'charity_name', 'venue_name'),
    140
  );
  const city = cleanInstantFormFieldText(pick('city', 'town', 'metro'), 80);
  const rawState = cleanInstantFormFieldText(pick('state', 'province', 'region'), 32);
  const state = normalizeUsStateCode(rawState) || (rawState ? rawState.toUpperCase().slice(0, 16) : null);
  const vertical = resolveInstantFormGrowthVertical(
    pick('vertical', 'lead_vertical', 'segment'),
    pick('ad_name', 'adName', 'campaign_name')
  );
  const expectedPlayersRaw = Number(pick('expected_players', 'expectedPlayers', 'player_count'));
  const expectedPlayers =
    Number.isFinite(expectedPlayersRaw) && expectedPlayersRaw >= 2
      ? Math.min(10000, Math.round(expectedPlayersRaw))
      : null;

  return {
    vertical,
    email,
    phone,
    contactName: resolvedContactName,
    organizationName,
    city,
    state,
    expectedPlayers,
  };
}

/**
 * Identifies internal/CI/E2E/platform-probe email addresses (`check_mtt_*@smarter.poker`,
 * `@audit.smarter.poker`, `@probe.smarter.poker`, `@smarterpoker.org`, `*.invalid`,
 * `@example.*`, `e2e-*`) whose email bounce webhooks must never pollute
 * `growth_suppressions` or trip the Growth Deliverability Circuit Breaker.
 */
export function isSyntheticDeliverabilityProbeEmail(rawEmail) {
  if (!rawEmail || typeof rawEmail !== 'string') return false;
  const email = rawEmail.trim().toLowerCase();
  if (!email.includes('@')) return false;
  const [local, domain] = email.split('@');
  if (!local || !domain) return false;
  if (
    domain === 'smarter.poker' ||
    domain.endsWith('.smarter.poker') ||
    domain === 'smarterpoker.org' ||
    domain.endsWith('.smarterpoker.org') ||
    domain === 'clubjaqk.com' ||
    domain.endsWith('.clubjaqk.com') ||
    domain === 'invalid' ||
    domain.endsWith('.invalid') ||
    domain === 'localhost' ||
    domain.endsWith('.localhost') ||
    domain === 'local' ||
    domain.endsWith('.local') ||
    domain === 'example.com' ||
    domain === 'example.org' ||
    domain === 'example.net' ||
    domain.endsWith('.example.com')
  ) {
    return true;
  }
  if (
    /^(?:e2e[-_.]|smoke[-_.]|playwright[-_.]|vitest[-_.]|jest[-_.]|ci[-_.]|check_mtt_|ca-customization-cert-)/i.test(
      local
    )
  ) {
    return true;
  }
  return false;
}

const DISQUALIFIED_EXACT_NON_PROSPECT_DOMAINS = Object.freeze([
  'houston.com',
  'san.com',
  'sanmar.com',
  'timeout.com',
  'tripadvisor.com',
  'yelp.com',
  'chamberofcommerce.com',
  'bbb.org',
  'wikipedia.org',
  'mapquest.com',
  'cardgames.io',
  'solitaired.com',
  '247freepoker.com',
  'arkadium.com',
  'poki.com',
  'crazygames.com',
  'miniclip.com',
  'pogo.com',
]);

const DISQUALIFIED_VISIT_TOURISM_DOMAIN_RE =
  /^(?:[a-z0-9-]+\.)*visit[a-z0-9-]+\.(?:com|org|net)$/i;

const DISQUALIFIED_MEGA_COMPETITOR_DOMAIN_RE =
  /(?:^|\.)(?:pokerstars(?:live)?|ggpoker|wsop|wpt|betmgm|partypoker|888poker|acrpoker|americascardroom|ignitioncasino|bovada|DraftKings|FanDuel)\.(?:com|net|org|eu|lv|tv)$/i;

const DISQUALIFIED_MEGA_COMPETITOR_ORG_PREFIX_RE =
  /^(?:PokerStars(?:\s|$)|GGPoker\b|BetMGM\b|PartyPoker\b|888poker\b)/i;

const DISQUALIFIED_MUNICIPAL_ORG_RE =
  /(?:^|\b)(?:egovernment\b|city\s+of\s+[a-z0-9]|county\s+of\s+[a-z0-9]|department\s+of\s+[a-z0-9])/i;

const DISQUALIFIED_MUNICIPAL_EMAIL_LOCAL_RE =
  /^(?:egovernment|economic[-_.]?development)(?:$|[-_.+])/i;

const DISQUALIFIED_NON_PROSPECT_ORG_TITLE_RE =
  /\b(?:things to do|places to eat|visitors? bureau|convention\s*(?:&|and)\s*visitors|wholesale apparel|bags and caps|straight arrow news)\b/i;

function normalizeProspectCheckHostname(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw) return '';
  if (raw.includes('@') && !raw.includes('://')) {
    const afterAt = raw.slice(raw.lastIndexOf('@') + 1).split(/[/?#\s]/)[0];
    return afterAt.toLowerCase().replace(/^\[|\]$/g, '').replace(/^www\./, '').replace(/\.+$/, '');
  }
  try {
    const withScheme = /^https?:\/\//i.test(raw)
      ? raw
      : raw.startsWith('//')
        ? `https:${raw}`
        : `https://${raw}`;
    const parsed = new URL(withScheme);
    return parsed.hostname
      .trim()
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
      .replace(/^www\./, '')
      .replace(/\.+$/, '');
  } catch {
    return raw
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '')
      .replace(/^\[|\]$/g, '')
      .replace(/^www\./, '')
      .replace(/\.+$/, '')
      .trim();
  }
}

/**
 * Strictly disqualifies government (.gov/.mil), non-campus .edu, municipal inboxes/orgs,
 * city tourism bureaus (visit*.com|org|net), travel/news/retail aggregators, wholesale
 * apparel distributors (sanmar.com), and global online poker mega-competitors.
 */
export function isDisqualifiedOutreachDomainOrOrg(input = {}) {
  const opts =
    typeof input === 'string'
      ? input.includes('@') && !input.includes('://')
        ? { email: input }
        : /^https?:\/\//i.test(input)
          ? { url: input }
          : { domain: input }
      : input && typeof input === 'object'
        ? input
        : {};

  const {
    domain = '',
    url = '',
    organizationName = '',
    vertical = '',
    email = '',
  } = opts;

  const cleanVertical = String(vertical || '').trim().toLowerCase();
  const cleanEmail = String(email || '')
    .trim()
    .replace(/^mailto:/i, '')
    .split(/[?#]/)[0]
    .toLowerCase();

  const candidateHosts = new Set();
  for (const rawCandidate of [domain, url, cleanEmail]) {
    const host = normalizeProspectCheckHostname(rawCandidate);
    if (host && host.includes('.')) {
      candidateHosts.add(host);
    }
  }

  for (const host of candidateHosts) {
    if (/(?:^|\.)(?:gov|mil)(?:\.[a-z]{2})?$/i.test(host)) {
      return true;
    }
    if (cleanVertical !== 'college_corporate' && /(?:^|\.)edu(?:\.[a-z]{2})?$/i.test(host)) {
      return true;
    }
    if (/\begovernment\b/i.test(host)) {
      return true;
    }
    if (DISQUALIFIED_VISIT_TOURISM_DOMAIN_RE.test(host)) {
      return true;
    }
    for (const blocked of DISQUALIFIED_EXACT_NON_PROSPECT_DOMAINS) {
      if (host === blocked || host.endsWith(`.${blocked}`)) {
        return true;
      }
    }
    if (DISQUALIFIED_MEGA_COMPETITOR_DOMAIN_RE.test(host)) {
      return true;
    }
  }

  if (url && /\begovernment\b/i.test(String(url))) {
    return true;
  }

  if (cleanEmail) {
    const localPart = cleanEmail.includes('@')
      ? cleanEmail.slice(0, cleanEmail.indexOf('@'))
      : cleanEmail;
    if (
      DISQUALIFIED_MUNICIPAL_EMAIL_LOCAL_RE.test(localPart) ||
      localPart.includes('egovernment') ||
      cleanEmail.startsWith('economicdevelopment@')
    ) {
      return true;
    }
  }

  const cleanOrg = String(organizationName || '').trim();
  if (cleanOrg) {
    if (DISQUALIFIED_MUNICIPAL_ORG_RE.test(cleanOrg)) {
      return true;
    }
    if (DISQUALIFIED_NON_PROSPECT_ORG_TITLE_RE.test(cleanOrg)) {
      return true;
    }
    if (DISQUALIFIED_MEGA_COMPETITOR_ORG_PREFIX_RE.test(cleanOrg)) {
      return true;
    }
  }

  return false;
}

const PHILANTHROPIC_501C3_DISAMBIGUATION_RE =
  /\b(?:girls?['\u2019]?\s+haven|haven|shelter|food\s+bank|humane\s+society|rotary|elks|lions\s+club|kiwanis|knights\s+of\s+columbus|vfw|american\s+legion|united\s+way|boys\s*(?:&|and)\s*girls|cancer\s+society|ymca|church|parish|synagogue|school\s+foundation|scholarship\s+fund|501c3)\b|501\s*\(\s*c\s*\)\s*\(\s*3\s*\)/i;

const CASINO_RENTAL_SUPPLIER_DISAMBIGUATION_RE =
  /\b(?:casino\s+part(?:y|ies)|casino\s+night\s+rentals?|poker\s+table\s+rentals?|casino\s+rentals?|gaming\s+equipment|event\s+rentals?|party\s+rentals?)\b/i;

/**
 * Disambiguates 501(c)(3) charities/lodges/shelters discovered under charitable-gaming
 * supplier or casino-night searches so philanthropic non-rental organizers always
 * receive the zero-cost Charity Poker Gala Clock & 501(c)(3) Sponsor Kit pitch.
 */
export function resolveCommercialOrCharityVertical({
  vertical,
  organizationName = '',
  text = '',
} = {}) {
  if (vertical !== 'casino_vendors') {
    return vertical;
  }
  const combined = `${String(organizationName || '')} ${String(text || '')}`.trim();
  if (!combined) {
    return vertical;
  }
  if (
    PHILANTHROPIC_501C3_DISAMBIGUATION_RE.test(combined) &&
    !CASINO_RENTAL_SUPPLIER_DISAMBIGUATION_RE.test(combined)
  ) {
    return 'charities';
  }
  return vertical;
}

const COMMERCIAL_CORE_POKER_SIGNAL_RE =
  /\b(?:poker|hold\s*['\u2019]?em|holdem|omaha|plo|nlh|no[- ]limit|card\s*(?:room|club|house)|cardroom|cardhouse|social\s*(?:card\s*)?club|casino\s*(?:night|nights|party|parties|rental|rentals|event|events)|monte\s*carlo\s*(?:night|party|event)?|millionaire\s*party|charitable\s+gam(?:ing|bling)|blind\s*(?:timer|clock|structure|schedule)|freeroll|bad\s*beat|buy[- ]?in)\b/i;

const COMMERCIAL_CHARITY_SIGNAL_RE =
  /(?:501\s*\(\s*c\s*\)\s*\(\s*(?:3|4|7|8|10|19)\s*\)|\b(?:501c3|501c|nonprofit|non-profit|not-for-profit|charit(?:y|able)|fundrais(?:er|ing)|gala|elks(?:\s+lodge)?|rotary(?:\s+(?:club|foundation|international))?|knights\s+of\s+columbus|vfw|american\s+legion|lions\s+club|fraternal|moose\s+lodge|eagles\s+lodge)\b)/i;

const COMMERCIAL_VENDOR_EQUIPMENT_SIGNAL_RE =
  /\b(?:casino\s+(?:equipment|supplies|tables?|rentals?|part(?:y|ies)|events?|nights?)|gaming\s+(?:tables?|equipment|supplies|rentals?|chips)|poker\s+(?:tables?|chips|supplies|rentals?)|dealer\s+rentals?|blackjack\s+tables?|roulette\s+(?:wheels?|tables?)|craps\s+tables?|charitable\s+gaming)\b/i;

const COMMERCIAL_BAR_LEAGUE_SIGNAL_RE =
  /\b(?:bar\s+poker|pub\s+poker|tavern\s+poker|free\s+poker\s+league|poker\s+league|pub\s+league|bar\s+league)\b/i;

const COMMERCIAL_INDUSTRIAL_FALSE_POSITIVE_RE =
  /\b(?:manufacturing|cnc\s+machining|machining|industrial\s+valves?|foundry|metal\s+stamping|injection\s+molding|concrete\s+foundation|foundation\s+repair|wholesale\s+apparel|screen\s+printing\s+apparel|movie\s+theat(?:er|re)s?|box\s+office\s+showtimes?)\b/i;

function extractProspectSignalsTextFromHtml(rawHtml) {
  const html = String(rawHtml || '').slice(0, 240_000);
  if (!html.trim()) return '';
  const chunks = [];
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (titleMatch && titleMatch[1]) {
    chunks.push(cleanXmlOrHtmlToPlainText(titleMatch[1]));
  }
  const metaRe =
    /<meta\b[^>]*?(?:name|property)\s*=\s*["'](?:description|og:title|og:description|og:site_name|keywords)["'][^>]*?\bcontent\s*=\s*["']([^"']{1,400})["']/gi;
  let mm;
  while ((mm = metaRe.exec(html)) !== null && chunks.length < 10) {
    chunks.push(mm[1]);
  }
  const ldRe = /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  while ((mm = ldRe.exec(html)) !== null && chunks.length < 14) {
    const ldSlice = String(mm[1] || '').slice(0, 12_000);
    const fieldRe = /"(?:name|description|@type)"\s*:\s*"([^"]{2,300})"/gi;
    let fm;
    while ((fm = fieldRe.exec(ldSlice)) !== null) {
      chunks.push(fm[1]);
    }
  }
  chunks.push(cleanXmlOrHtmlToPlainText(html));
  return chunks.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Verifies that scraped HTML contains genuine poker, card-room, casino-night rental,
 * tournament, league, charity/501(c)(3)/fraternal, or gaming-equipment signals
 * appropriate to `vertical`, while rejecting tourism, general news, municipal,
 * industrial machining, and non-poker retail/apparel pages.
 */
export function hasCommercialProspectPageSignals(html = '', vertical = '') {
  const visible = extractProspectSignalsTextFromHtml(html);
  if (!visible) return false;
  if (isAgilePlanningPokerNoise(visible)) return false;
  if (DISQUALIFIED_NON_PROSPECT_ORG_TITLE_RE.test(visible)) return false;

  const sanitized = visible
    .replace(
      /\brotary\s+(?:valves?|actuators?|switches?|pumps?|encoders?|cutters?|tools?|drills?|kilns?|press(?:es)?|machines?|machining)\b/gi,
      ' '
    )
    .replace(/\b(?:concrete|slab|basement|structural)\s+foundations?\b/gi, ' ')
    .replace(/\bfoundation\s+(?:repair|waterproofing|crack|drilling)\b/gi, ' ');

  if (
    /\b(?:city\s+council|municipal\s+code|egovernment|economic\s+development\s+department|public\s+works\s+department)\b/i.test(
      sanitized
    ) &&
    !COMMERCIAL_CORE_POKER_SIGNAL_RE.test(sanitized)
  ) {
    return false;
  }

  const hasIndustrialNoise = COMMERCIAL_INDUSTRIAL_FALSE_POSITIVE_RE.test(visible);
  const cleanVertical = String(vertical || '').trim().toLowerCase();

  if (hasIndustrialNoise) {
    if (cleanVertical === 'charities') {
      return (
        COMMERCIAL_CORE_POKER_SIGNAL_RE.test(sanitized) ||
        /\b(?:501\s*\(\s*c\s*\)\s*\(\s*3\s*\)|501c3|nonprofit|charity|fundraiser|elks\s+lodge|knights\s+of\s+columbus|vfw|american\s+legion)\b/i.test(
          sanitized
        )
      );
    }
    return COMMERCIAL_CORE_POKER_SIGNAL_RE.test(sanitized);
  }

  if (COMMERCIAL_CORE_POKER_SIGNAL_RE.test(sanitized)) {
    return true;
  }

  if (cleanVertical === 'charities') {
    return COMMERCIAL_CHARITY_SIGNAL_RE.test(sanitized);
  }

  // A home game or a bar league is only ever found by the word poker. A clothing
  // wholesaler, a news site and a tourism office were saved as home game hosts on
  // 2026-12-31 because their pages said club, event or cards.
  if (cleanVertical === 'home_games' || cleanVertical === 'bar_leagues') return false;

  if (cleanVertical === 'casino_vendors') {
    return COMMERCIAL_VENDOR_EQUIPMENT_SIGNAL_RE.test(sanitized);
  }

  if (cleanVertical === 'college_corporate') {
    return (
      /\b(?:student\s+organization|university|college|campus|collegiate|team\s+building|corporate\s+event)\b/i.test(
        sanitized
      ) && /\b(?:poker|cards?|casino|tournament|gaming)\b/i.test(sanitized)
    );
  }

  if (cleanVertical === 'poker_clubs') {
    return /\b(?:casino|resort\s*(?:&|and)\s*casino|gaming\s+(?:floor|room|commission)|table\s+games)\b/i.test(
      sanitized
    );
  }

  if (!cleanVertical) {
    return (
      COMMERCIAL_VENDOR_EQUIPMENT_SIGNAL_RE.test(sanitized) ||
      COMMERCIAL_BAR_LEAGUE_SIGNAL_RE.test(sanitized) ||
      (/\b(?:casino|resort\s*(?:&|and)\s*casino)\b/i.test(sanitized) &&
        /\b(?:gaming|table\s+games|tournaments?|slots|players?\s+club)\b/i.test(sanitized)) ||
      (COMMERCIAL_CHARITY_SIGNAL_RE.test(sanitized) &&
        /\b(?:tournament|casino|cards?|event|night|gala|fundrais(?:er|ing))\b/i.test(sanitized))
    );
  }

  return false;
}

/**
 * Scores pre-event Tournament Director buying-window priority relative to `referenceDate`:
 *  - Tier 3: 14..60 days ahead (prime TD software buying & structure-locking window)
 *  - Tier 2: 1..13 days ahead (urgent upcoming series)
 *  - Tier 1: 61..150 days ahead (early horizon planning)
 *  - Tier 0: unknown, past/today (<= 0 days), or distant (> 150 days)
 */
export function scorePreEventBuyingWindowPriority(startDateStr, referenceDate = new Date()) {
  const raw = String(startDateStr ?? '').trim();
  if (!raw) return 0;

  const ref = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  if (Number.isNaN(ref.getTime())) return 0;
  const refCt = getChicagoCalendarYmd(ref);
  const refUtcMidnight = Date.UTC(refCt.year, refCt.month - 1, refCt.day);

  let startUtcMidnight = NaN;
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (ymdMatch) {
    startUtcMidnight = Date.UTC(
      Number(ymdMatch[1]),
      Number(ymdMatch[2]) - 1,
      Number(ymdMatch[3])
    );
  } else {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      const startCt = getChicagoCalendarYmd(parsed);
      startUtcMidnight = Date.UTC(startCt.year, startCt.month - 1, startCt.day);
    }
  }

  if (!Number.isFinite(startUtcMidnight)) return 0;
  const daysAhead = Math.round((startUtcMidnight - refUtcMidnight) / 86_400_000);

  if (daysAhead >= 14 && daysAhead <= 60) return 3;
  if (daysAhead >= 1 && daysAhead <= 13) return 2;
  if (daysAhead >= 61 && daysAhead <= 150) return 1;
  return 0;
}

/**
 * Returns `true` when a `growth_captured_leads` row originated from the background
 * autonomous web scraper rather than a human inbound funnel / SMS keyword / QR scan.
 */
export function isAutonomousScraperCapturedRow(row) {
  if (!row || typeof row !== 'object') return false;
  if (String(row?.utm_source || '').trim().toLowerCase() === 'autonomous_scraper') {
    return true;
  }
  const tc =
    row?.tool_config && typeof row.tool_config === 'object' && !Array.isArray(row.tool_config)
      ? row.tool_config
      : null;
  if (!tc) return false;
  return (
    String(tc.utmSource || '').trim().toLowerCase() === 'autonomous_scraper' ||
    String(tc.source || '').trim().toLowerCase() === 'autonomous_scraper'
  );
}

export const OFFLINE_SMS_KEYWORD_VERTICALS = Object.freeze({
  CLOCK: 'home_games',
  HOME: 'home_games',
  CHARITY: 'charities',
  BAR: 'bar_leagues',
  DEMO: 'poker_clubs',
});

const SMS_KEYWORD_NON_PARTNER_SECOND_WORDS = new Set([
  'STOP',
  'STOPALL',
  'UNSUBSCRIBE',
  'CANCEL',
  'END',
  'QUIT',
  'OPTOUT',
  'HELP',
  'INFO',
  'IS',
  'WAS',
  'NOT',
  'BROKEN',
  'PLEASE',
  'THANKS',
]);

/**
 * Parses standalone Offline-to-Online inbound SMS keywords (`CLOCK`, `HOME`,
 * `CHARITY`, `BAR`, `DEMO`), case-insensitively, optionally followed by a
 * 2-20 character alphanumeric partner/ambassador code (e.g. `CLOCK MIKE21` or `DEMO`).
 * Leaves table codes (`HG-234567`), `STOP`, and multi-word conversational sentences untouched.
 */
export function parseOfflineToOnlineSmsKeyword(rawBody) {
  const clean = String(rawBody ?? '').trim();
  if (!clean) return null;
  if (/\b[A-Z]{2,4}-[A-Z0-9]{4,16}\b/i.test(clean)) return null;

  const stripped = clean.replace(/[.!?]+$/g, '').trim();
  const match = /^(CLOCK|HOME|CHARITY|BAR|DEMO)(?:\s+([A-Za-z0-9]{2,20}))?$/i.exec(stripped);
  if (!match) return null;

  const keyword = match[1].toUpperCase();
  const rawSecond = match[2] ? match[2].toUpperCase() : null;
  if (rawSecond && SMS_KEYWORD_NON_PARTNER_SECOND_WORDS.has(rawSecond)) {
    return null;
  }
  const vertical = OFFLINE_SMS_KEYWORD_VERTICALS[keyword] || 'home_games';
  const provisionsClock = keyword !== 'DEMO';

  return {
    keyword,
    partnerCode: rawSecond || null,
    vertical,
    utmSource: 'sms_keyword',
    utmCampaign: keyword.toLowerCase(),
    provisionsClock,
  };
}

const SIX_CHAR_CLOCK_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates an unambiguous 6-character uppercase alphanumeric live clock code.
 */
export function generateSixCharLiveClockCode() {
  const { bytes } = randomHexBytes(6);
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += SIX_CHAR_CLOCK_ALPHABET[bytes[i] % SIX_CHAR_CLOCK_ALPHABET.length];
  }
  return out;
}

const GENERIC_ORG_PLACEHOLDERS = new Set([
  'your poker room',
  'poker organizer',
  'poker host',
  'organizer',
  'unknown',
]);

function sanitizeJaqkDemoOrgParam(rawOrg) {
  if (typeof rawOrg !== 'string') return '';
  const cleaned = rawOrg
    .replace(/[<>\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (!cleaned || GENERIC_ORG_PLACEHOLDERS.has(cleaned.toLowerCase())) return '';
  return cleaned;
}

/**
 * Resolves a prospect's vertical (plus optional `source_type` / `series_id`) to the
 * highest-converting Club JAQK live screen and buyer `role` persona, appending
 * `?demo=jaqk&fast=1&role=<role>` plus `&org=<orgName>` and `&outreach=<outreachToken>`.
 */
export function resolveVerticalClubJaqkDemoPath(
  vertical,
  {
    orgName = '',
    outreachToken = '',
    roleOverride = '',
    sourceType = '',
    source_type = '',
    seriesId = null,
    series_id = null,
  } = {}
) {
  const rowInput = vertical && typeof vertical === 'object' ? vertical : null;
  const rawVert = rowInput ? rowInput.vertical : vertical;
  const normVert = String(rawVert || '').trim().toLowerCase();
  const effSourceType = String(
    sourceType || source_type || rowInput?.source_type || rowInput?.sourceType || ''
  )
    .trim()
    .toLowerCase();
  const effSeriesId =
    seriesId ?? series_id ?? rowInput?.series_id ?? rowInput?.seriesId ?? null;
  const isSeriesProspect =
    effSourceType === 'poker_series_website' ||
    (effSeriesId !== null && effSeriesId !== undefined && String(effSeriesId).trim() !== '');

  let basePath = '/commander/tables';
  let defaultRole = 'owner';

  if (isSeriesProspect || normVert === 'charities' || normVert === 'college_corporate') {
    basePath = '/commander/tournaments';
    defaultRole = 'td';
  } else if (normVert === 'bar_leagues') {
    basePath = '/commander/leagues';
    defaultRole = 'td';
  } else if (normVert === 'casino_vendors') {
    basePath = '/commander/table-tablets';
    defaultRole = 'tablets';
  }

  const rawRole = String(roleOverride || '').trim().toLowerCase();
  const role = /^[a-z0-9_-]{1,24}$/.test(rawRole) ? rawRole : defaultRole;

  const cleanOrg = sanitizeJaqkDemoOrgParam(
    orgName ||
      rowInput?.organization_name ||
      rowInput?.organizationName ||
      rowInput?.venue_name ||
      rowInput?.venueName ||
      rowInput?.name ||
      ''
  );
  const rawTok = String(
    outreachToken ||
      rowInput?.tracking_token ||
      rowInput?.trackingToken ||
      rowInput?.outreach_token ||
      rowInput?.outreachToken ||
      ''
  ).trim();
  const cleanTok = /^[A-Za-z0-9_-]{4,80}$/.test(rawTok) ? rawTok : '';

  const params = new URLSearchParams();
  params.set('demo', 'jaqk');
  params.set('fast', '1');
  params.set('role', role);
  if (cleanOrg) params.set('org', cleanOrg);
  if (cleanTok) params.set('outreach', cleanTok);

  return `${basePath}?${params.toString()}`;
}

/**
 * Builds an absolute `https://smarter.poker/commander/<vertical-path>?demo=jaqk&fast=1...`
 * personalized Club JAQK demo link from any CRM lead, outreach row, or multi-channel venue card.
 */
export function buildPersonalizedProspectJaqkUrl(lead = {}, origin = 'https://smarter.poker') {
  const rec = lead && typeof lead === 'object' ? lead : {};
  const tc =
    rec.tool_config && typeof rec.tool_config === 'object' && !Array.isArray(rec.tool_config)
      ? rec.tool_config
      : {};
  const venueTypeLower = String(rec.venueType || rec.venue_type || '').trim().toLowerCase();
  const inferredVertical =
    rec.vertical ||
    (venueTypeLower.includes('charity')
      ? 'charities'
      : venueTypeLower.includes('league')
        ? 'bar_leagues'
        : 'poker_clubs');
  const orgCandidate =
    rec.organization_name ||
    rec.organizationName ||
    rec.matched_venue_name ||
    rec.venue_name ||
    rec.venueName ||
    rec.name ||
    rec.prospect_name ||
    rec.display_name ||
    (rec.author_handle ? String(rec.author_handle).replace(/^@+/, '') : '') ||
    '';
  const outreachTok =
    rec.tracking_token ||
    rec.trackingToken ||
    rec.outreach_token ||
    rec.outreachToken ||
    tc.outreachToken ||
    '';
  const roleOverride = rec.rolePersona || tc.rolePersona || '';
  const pathWithQuery = resolveVerticalClubJaqkDemoPath(inferredVertical, {
    orgName: orgCandidate,
    outreachToken: outreachTok,
    roleOverride,
    sourceType: rec.source_type || rec.sourceType || '',
    seriesId: rec.series_id ?? rec.seriesId ?? null,
  });
  const baseOrigin = String(origin || 'https://smarter.poker').replace(/\/+$/, '');
  return `${baseOrigin}${pathWithQuery}`;
}

export const COMMANDER_EXPLORED_SURFACE_LABELS = Object.freeze({
  cashier: 'Cashier Cage',
  cage: 'Cashier Cage',
  tournaments: 'Live Tournament Clock',
  tournament: 'Live Tournament Clock',
  clock: 'Live Tournament Clock',
  'clock-setup': 'Live Tournament Clock',
  'tournament-clock': 'Live Tournament Clock',
  'close-day': 'End-Of-Day Z-Report',
  close_day: 'End-Of-Day Z-Report',
  'z-report': 'End-Of-Day Z-Report',
  z_report: 'End-Of-Day Z-Report',
  eod: 'End-Of-Day Z-Report',
  waitlist: 'Waitlist Desk',
  desk: 'Waitlist Desk',
  'desk-display': 'Waitlist Desk',
  tables: 'Tables & Floor',
  floor: 'Tables & Floor',
  cash: 'Tables & Floor',
  kiosk: 'Player Kiosk',
  'churn-prediction': 'AI Churn Prediction',
  churn_prediction: 'AI Churn Prediction',
  churn: 'AI Churn Prediction',
  'ai-churn': 'AI Churn Prediction',
  leagues: 'League Standings & Seasons',
  league: 'League Standings & Seasons',
  'table-tablets': 'Dealer & Table Tablets',
  table_tablets: 'Dealer & Table Tablets',
  tablets: 'Dealer & Table Tablets',
  ipad: 'Dealer & Table Tablets',
  dealer: 'Dealer & Table Tablets',
  td: 'Tournament Director Tablet',
  displays: 'Lobby TV Display',
  tv: 'Lobby TV Display',
  display: 'Lobby TV Display',
  members: 'Member & Player Directory',
  players: 'Member & Player Directory',
  promotions: 'High-Hand & Promo Displays',
  'high-hand': 'High-Hand & Promo Displays',
  jackpot: 'High-Hand & Promo Displays',
  staff: 'Staff & Dealer Rotations',
  dealers: 'Staff & Dealer Rotations',
  tokes: 'Staff & Dealer Rotations',
  reports: 'Floor Analytics & Reports',
  analytics: 'Floor Analytics & Reports',
  comps: 'Player Comps & Rewards',
  comp: 'Player Comps & Rewards',
  rewards: 'Player Comps & Rewards',
  demo: 'Club JAQK Floor Overview',
});

/**
 * Normalizes a raw surface token or `/commander/...` path into a clean canonical token
 * suitable for storing in `growth_auto_outreach_queue.demo_surfaces_explored`.
 */
export function normalizeCommanderDemoSurfaceToken(rawSurface) {
  if (typeof rawSurface !== 'string') return null;
  let cleaned = rawSurface.trim();
  if (!cleaned) return null;
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      cleaned = new URL(cleaned).pathname;
    } catch {
      return null;
    }
  }
  cleaned = cleaned.split(/[?#]/)[0].trim().toLowerCase().replace(/\/+$/, '');
  if (!cleaned) return null;
  if (/^\/commander\/[a-z0-9/_-]{1,48}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^[a-z0-9_-]{1,40}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

/**
 * Maps raw explored Club Commander demo paths or keys (e.g.
 * `['/commander/cashier', '/commander/tournaments', '/commander/close-day']`)
 * into deduplicated, crisp human-readable module names (`['Cashier Cage', 'Live Tournament Clock', 'End-Of-Day Z-Report']`).
 */
export function describeExploredCommanderSurfaces(surfaces) {
  const rawList = Array.isArray(surfaces)
    ? surfaces
    : typeof surfaces === 'string' && surfaces.trim()
      ? surfaces.split(/[,|\s]+/)
      : [];
  const labels = [];
  for (const rawItem of rawList) {
    const token = normalizeCommanderDemoSurfaceToken(String(rawItem ?? ''));
    if (!token) continue;
    const stripped = token.replace(/^\/commander\//, '').replace(/^\/+/, '');
    const primarySlug = stripped.split('/')[0] || stripped;
    const directLabel =
      COMMANDER_EXPLORED_SURFACE_LABELS[stripped] ||
      COMMANDER_EXPLORED_SURFACE_LABELS[primarySlug] ||
      stripped
        .replace(/[_/-]+/g, ' ')
        .trim()
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
    if (directLabel && !labels.includes(directLabel)) {
      labels.push(directLabel);
    }
  }
  return labels;
}
