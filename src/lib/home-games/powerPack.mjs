import { locationProblem } from './memberPrivacy.mjs';
import { gameStart } from './playerSchedule.mjs';

// Home Games Power Pack: pure, non-cash logic for chip reconciliation,
// structured house rules, built-in #SMARTERDESIGN emblems, dynamic OG cards, webcal feeds,
// attribution parsing, clock chimes, and persisted Game Night display preferences.

export const HOUSE_RULE_OPTIONS = [
  { key: 'straddles', label: 'Straddles Allowed' },
  { key: 'run_it_twice', label: 'Run It Twice Allowed' },
  { key: 'bomb_pots', label: 'Periodic Bomb Pots' },
  { key: 'rabbit_hunting', label: 'Rabbit Hunting Allowed' },
  { key: 'show_one_show_all', label: 'Show One, Show All' },
  { key: 'no_smoking', label: 'Smoke-Free Table' },
];

export const PAYOUT_PRESETS = [
  { key: 'top_3_50_30_20', label: 'Top 3 · 50 / 30 / 20' },
  { key: 'top_2_65_35', label: 'Top 2 · 65 / 35' },
  { key: 'top_4_45_27_18_10', label: 'Top 4 · 45 / 27 / 18 / 10' },
  { key: 'winner_take_all', label: 'Winner Take All · 100' },
  { key: 'cash_no_payout', label: 'Cash Game · Chip Count Only' },
];

export const QUICK_GAME_PRESETS = [
  {
    key: 'nlhe_cash',
    label: 'Friendly NLHE Cash',
    gameType: 'nlhe',
    stakes: '1/2',
    buyinMin: 100,
    buyinMax: 300,
    maxPlayers: 9,
  },
  {
    key: 'friendly_tourney',
    label: 'Friendly Tournament',
    gameType: 'nlhe',
    stakes: 'Tournament',
    buyinMin: 40,
    buyinMax: 40,
    maxPlayers: 9,
  },
  {
    key: 'plo_night',
    label: 'PLO Night',
    gameType: 'plo',
    stakes: '1/2',
    buyinMin: 100,
    buyinMax: 400,
    maxPlayers: 8,
  },
];

// Built-in #SMARTERDESIGN cobalt/ice/silver emblems (zero forbidden hues, zero external fetch).
function makeEmblemSvg(symbol, title) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#174c8a"/><stop offset="100%" stop-color="#07162b"/></linearGradient></defs><rect width="256" height="256" rx="36" fill="url(#g)"/><rect x="10" y="10" width="236" height="236" rx="28" fill="none" stroke="#8fd3ff" stroke-width="4"/><text x="128" y="138" text-anchor="middle" font-family="system-ui,sans-serif" font-size="84" font-weight="800" fill="#f0f8ff">${symbol}</text><text x="128" y="206" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" font-weight="700" letter-spacing="3" fill="#9fdcff">${title}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export const BUILT_IN_EMBLEMS = [
  { key: 'spade_club', label: 'Cobalt Spade', dataUrl: makeEmblemSvg('A', 'HOME GAME') },
  { key: 'ace_king', label: 'Silver Ace King', dataUrl: makeEmblemSvg('AK', 'POKER NIGHT') },
  { key: 'full_ring', label: 'Full Ring 9', dataUrl: makeEmblemSvg('9M', 'FULL RING') },
  { key: 'plo_four', label: 'Four Card PLO', dataUrl: makeEmblemSvg('4C', 'OMAHA') },
  { key: 'championship', label: 'League Shield', dataUrl: makeEmblemSvg('HG', 'LEAGUE') },
  { key: 'dealer_btn', label: 'Dealer Button', dataUrl: makeEmblemSvg('D', 'DEALER') },
];

export const ATTRIBUTION_SOURCES = new Set([
  'pnm_directory',
  'saved_search_alert',
  'qr_poster',
  'promo_flyer',
  'invite_link',
  'social_page',
  'direct',
]);

export function readAttributionSource(search = '', referrer = '') {
  try {
    const params = new URLSearchParams(String(search || '').replace(/^\?/, ''));
    const raw = (params.get('src') || params.get('utm_source') || '').trim().toLowerCase();
    if (ATTRIBUTION_SOURCES.has(raw)) return raw;
    if (raw === 'qr' || raw === 'poster') return 'qr_poster';
    if (raw === 'flyer' || raw === 'promo') return 'promo_flyer';
    if (raw === 'alert' || raw === 'saved_search') return 'saved_search_alert';
    if (raw === 'invite' || raw === 'pass') return 'invite_link';
    if (raw === 'social') return 'social_page';
    if (raw === 'pnm' || raw === 'near_me') return 'pnm_directory';
    const ref = String(referrer || '').toLowerCase();
    if (ref.includes('/hub/poker-near-me') || ref.includes('/hub/home-games')) return 'pnm_directory';
    if (ref.includes('/hub/social-pages')) return 'social_page';
    if (ref.includes('/home-game/')) return 'invite_link';
  } catch { /* fallback to direct */ }
  return 'direct';
}

export function normalizeHouseRules(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const allowedKeys = new Set(HOUSE_RULE_OPTIONS.map((o) => o.key));
  const enabled = {};
  for (const key of allowedKeys) enabled[key] = Boolean(input[key]);
  const payoutKeys = new Set(PAYOUT_PRESETS.map((p) => p.key));
  const payoutPreset = payoutKeys.has(input.payout_preset) ? input.payout_preset : 'cash_no_payout';
  const rebuyCutoffLevel = Math.max(0, Math.min(20, Math.floor(Number(input.rebuy_cutoff_level) || 0)));
  const rollCallHours = [0, 3, 24].includes(Number(input.roll_call_hours)) ? Number(input.roll_call_hours) : 0;
  return { ...enabled, payout_preset: payoutPreset, rebuy_cutoff_level: rebuyCutoffLevel, roll_call_hours: rollCallHours };
}

export function formatHouseRulesLines(raw) {
  const rules = normalizeHouseRules(raw);
  const lines = HOUSE_RULE_OPTIONS.filter((o) => rules[o.key]).map((o) => o.label);
  const payout = PAYOUT_PRESETS.find((p) => p.key === rules.payout_preset);
  if (payout) lines.push('Payouts · ' + payout.label);
  if (rules.rebuy_cutoff_level > 0) lines.push('Rebuy Cutoff · Level ' + rules.rebuy_cutoff_level);
  if (rules.roll_call_hours > 0) lines.push('Roll Call · ' + rules.roll_call_hours + ' Hours Before Start');
  return lines;
}

/**
 * Pure integer chip-count reconciliation (100% non-cash, zero currency symbols).
 * Returns totalIn, totalOut, discrepancy, per-player netChips, and minimum-transfer
 * friendly chip-count reconciliation pairs.
 */
export function computeChipSettlement(entries = []) {
  const rows = (Array.isArray(entries) ? entries : []).map((row) => {
    const starting = Math.max(0, Math.floor(Number(row?.starting_chips) || 0));
    const rebuyChips = Math.max(0, Math.floor(Number(row?.rebuy_chips) || 0));
    const finalChips = Math.max(0, Math.floor(Number(row?.final_chips) || 0));
    const totalIn = starting + rebuyChips;
    return {
      user_id: String(row?.user_id || ''),
      player_name: String(row?.player_name || 'Player').trim() || 'Player',
      starting_chips: starting,
      rebuy_count: Math.max(0, Math.floor(Number(row?.rebuy_count) || 0)),
      rebuy_chips: rebuyChips,
      final_chips: finalChips,
      net_chips: finalChips - totalIn,
    };
  });

  const totalIn = rows.reduce((sum, r) => sum + r.starting_chips + r.rebuy_chips, 0);
  const totalOut = rows.reduce((sum, r) => sum + r.final_chips, 0);
  const discrepancy = totalOut - totalIn;

  const debtors = rows
    .filter((r) => r.net_chips < 0)
    .map((r) => ({ name: r.player_name, chips: -r.net_chips }))
    .sort((a, b) => b.chips - a.chips);
  const creditors = rows
    .filter((r) => r.net_chips > 0)
    .map((r) => ({ name: r.player_name, chips: r.net_chips }))
    .sort((a, b) => b.chips - a.chips);

  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].chips, creditors[j].chips);
    if (amount > 0) {
      transfers.push({ from: debtors[i].name, to: creditors[j].name, chips: amount });
      debtors[i].chips -= amount;
      creditors[j].chips -= amount;
    }
    if (debtors[i].chips === 0) i += 1;
    if (creditors[j].chips === 0) j += 1;
  }

  return { rows, totalIn, totalOut, discrepancy, balanced: discrepancy === 0, transfers };
}

function escapeXml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Dynamic 1200x630 #SMARTERDESIGN OG Share Card SVG.
 * Never includes street addresses, coordinates, or invite codes.
 */
export function buildHomeGameOgSvg({ name, area, schedule, stakes, openSeats, closed }) {
  if (locationProblem(name)) name=null;
  if (locationProblem(area) || /\d/.test(area)) area=null;
  if (locationProblem(stakes)) stakes=null;
  if (locationProblem(schedule)) schedule=null;
  const safeName = escapeXml(String(name || 'Poker Home Game').slice(0, 48));
  const safeArea = escapeXml(String(area || 'General Area Only').slice(0, 48));
  const safeSchedule = escapeXml(String(schedule || 'Contact Host For Upcoming Dates').slice(0, 56));
  const safeStakes = escapeXml(String(stakes || 'Friendly Home Game').slice(0, 48));
  const seatBadge = closed ? 'Registration Closed' : Number.isInteger(openSeats) && openSeats >= 0
    ? (openSeats === 0 ? 'No Open Seats' : `${openSeats} ${openSeats === 1 ? 'Seat' : 'Seats'} Open`)
    : 'Check Availability';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b1f3b"/>
      <stop offset="60%" stop-color="#061224"/>
      <stop offset="100%" stop-color="#0e2c54"/>
    </linearGradient>
    <linearGradient id="pill" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#1765c2"/>
      <stop offset="100%" stop-color="#0e458f"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="36" y="36" width="1128" height="558" rx="28" fill="none" stroke="#6ea8dc" stroke-width="3"/>
  <text x="84" y="112" font-family="system-ui,-apple-system,sans-serif" font-size="24" font-weight="800" letter-spacing="4" fill="#8fd3ff">CLUB COMMANDER · HOME GAMES</text>
  <text x="84" y="218" font-family="system-ui,-apple-system,sans-serif" font-size="60" font-weight="900" fill="#ffffff">${safeName}</text>
  <text x="84" y="286" font-family="system-ui,-apple-system,sans-serif" font-size="32" font-weight="700" fill="#b5e3ff">${safeArea}</text>
  <text x="84" y="366" font-family="system-ui,-apple-system,sans-serif" font-size="30" font-weight="600" fill="#e2f1ff">${safeSchedule}</text>
  <text x="84" y="424" font-family="system-ui,-apple-system,sans-serif" font-size="28" font-weight="600" fill="#9fdcff">${safeStakes}</text>
  <rect x="84" y="474" width="380" height="66" rx="16" fill="url(#pill)" stroke="#9ed8ff" stroke-width="2"/>
  <text x="274" y="516" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="26" font-weight="800" fill="#ffffff">${escapeXml(seatBadge)}</text>
  <text x="1116" y="516" text-anchor="end" font-family="system-ui,-apple-system,sans-serif" font-size="22" font-weight="600" fill="#94b8db">General Area Only · Contact Host For Address</text>
</svg>`;
}

/**
 * RFC 5545 subscribable webcal:// group calendar feed (general area only, zero street address).
 */
export function buildGroupCalendarFeed({ group, events = [], baseUrl = 'https://smarter.poker' }) {
  const cleanIcs = (v) => String(v || '').replace(/[\r\n,;\\]/g, ' ').trim();
  const fmtUtc = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}T${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}00Z`;
  const area = [group?.city, group?.state].filter(value=>value && !/\d/.test(value) && !locationProblem(value)).join(', ') || 'General Area Only';
  const groupName = locationProblem(group?.name) ? null : group?.name;
  const groupUrl = `${baseUrl.replace(/\/$/, '')}/hub/home-games/${encodeURIComponent(group?.slug || group?.id || '')}`;
  const stamp = fmtUtc(new Date());

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter.Poker//Home Games Live Feed//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${cleanIcs(groupName || 'Smarter.Poker Home Game')}`,
  ];

  for (const ev of Array.isArray(events) ? events : []) {
    if (!ev || !['scheduled','confirmed'].includes(ev.status)) continue;
    const ms = gameStart(ev,group?.timezone);
    if (!Number.isFinite(ms)) continue;
    const start = new Date(ms);
    let endMs=null;
    if (ev.end_time) {
      const overnight=ev.end_time.slice(0,5)<(ev.start_time || '19:00').slice(0,5);
      const day=overnight ? new Date(Date.parse(ev.scheduled_date+'T00:00:00Z')+86400000).toISOString().slice(0,10) : ev.scheduled_date;
      endMs=gameStart({...ev,scheduled_date:day,start_time:ev.end_time},group?.timezone);
    }
    // Unknown duration must not imply that a player has committed to four hours.
    const title=locationProblem(ev.title)?null:ev.title;
    const details=[ev.game_type,ev.stakes].filter(value=>value && !locationProblem(value)).join(' ');
    lines.push(
      'BEGIN:VEVENT',
      `UID:sp-hg-ev-${cleanIcs(ev.id || ms)}@smarter.poker`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${fmtUtc(start)}`,
      ...(endMs>ms ? [`DTEND:${fmtUtc(new Date(endMs))}`] : []),
      `SUMMARY:${cleanIcs(title || groupName || 'Home Game')}`,
      `LOCATION:${cleanIcs(area)}`,
      `DESCRIPTION:${cleanIcs(`${details} | General Area Only. Contact Host Directly For Address. ${groupUrl}`)}`,
      `URL:${groupUrl}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

const DISPLAY_PREF_KEY = 'hg.desk.display.v1';

export function loadDeskDisplayPrefs(storage) {
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return { dark: false, large: false };
  try {
    const parsed = JSON.parse(store.getItem(DISPLAY_PREF_KEY) || '{}');
    return { dark: Boolean(parsed?.dark), large: Boolean(parsed?.large) };
  } catch {
    return { dark: false, large: false };
  }
}

export function saveDeskDisplayPrefs(prefs, storage) {
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return;
  try {
    store.setItem(DISPLAY_PREF_KEY, JSON.stringify({ dark: Boolean(prefs?.dark), large: Boolean(prefs?.large) }));
  } catch { /* storage unavailable */ }
}

export function playClockChime(kind = 'level_up') {
  if (typeof window === 'undefined') return false;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (typeof AudioCtx !== 'function') return false;
  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = kind === 'bomb_pot' ? 660 : kind === 'one_minute' ? 520 : 880;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
    setTimeout(() => ctx.close?.().catch?.(() => {}), 500);
    return true;
  } catch {
    return false;
  }
}
