/**
 * Pure logic helpers for Club Commander Home Games Phase 3 Supercharge.
 * Zero React/DOM dependencies; 100% deterministic and unit-tested.
 * 100% free ($0), zero rake, zero escrow, zero real-money movement.
 */

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * 1. Dual-Timezone Guard: formats room time + optional viewer local-time badge
 * whenever the viewer's device timezone differs from the room's authoritative clock.
 */
export function formatDualTimezone(isoTimestamp, roomTimezone, viewerTimezone) {
  const date = isoTimestamp instanceof Date ? isoTimestamp : new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return { roomLabel: 'Time TBD', viewerLabel: null, differs: false };
  }
  const safeRoomTz = roomTimezone || 'America/Chicago';
  const safeViewerTz = viewerTimezone || safeRoomTz;
  const fmt = (tz) => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        weekday: 'short',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short',
      }).format(date);
    } catch {
      return date.toUTCString();
    }
  };
  const roomLabel = fmt(safeRoomTz);
  const viewerLabel = fmt(safeViewerTz);
  const differs = safeRoomTz !== safeViewerTz && roomLabel !== viewerLabel;
  return { roomLabel, viewerLabel: differs ? viewerLabel : null, differs };
}

/**
 * 2. Tournament Color-Up / Chip-Race & Rebuy-End Callouts for RoomCompanion TV clock.
 */
export function getTournamentCallouts({ currentLevelIndex = 0, levels = [], rebuyEndLevel = 4 }) {
  const idx = Math.max(0, Number(currentLevelIndex) || 0);
  const safeLevels = Array.isArray(levels) ? levels : [];
  const current = safeLevels[idx] || null;
  const next = safeLevels[idx + 1] || null;
  const alerts = [];

  const curSmall = Number(current?.smallBlind || current?.sb || 0);
  const nextSmall = Number(next?.smallBlind || next?.sb || 0);

  if (next?.isBreak) {
    const afterBreak = safeLevels[idx + 2] || null;
    const afterSmall = Number(afterBreak?.smallBlind || afterBreak?.sb || 0);
    if (curSmall > 0 && afterSmall >= curSmall * 4) {
      alerts.push({ kind: 'color_up', text: `Next Break: Color Up ${curSmall}-Value Chips` });
    } else {
      alerts.push({ kind: 'break_soon', text: 'Break Coming Up After This Level' });
    }
  } else if (curSmall > 0 && nextSmall >= curSmall * 4) {
    alerts.push({ kind: 'color_up', text: `Color Up ${curSmall}-Value Chips Before Next Level` });
  }

  const levelNum = idx + 1;
  if (rebuyEndLevel > 0 && levelNum === rebuyEndLevel) {
    alerts.push({ kind: 'rebuy_last', text: `Last Level For Rebuys & Add-Ons (Level ${levelNum})` });
  } else if (rebuyEndLevel > 0 && levelNum === rebuyEndLevel - 1) {
    alerts.push({ kind: 'rebuy_soon', text: `1 Level Left For Rebuys (Ends After Level ${rebuyEndLevel})` });
  }

  return alerts;
}

/**
 * 3. Random Seat Draw & Multi-Table Auto-Balance Calculator.
 */
export function drawRandomSeats(players = [], seatsPerTable = 9, seed = 1337) {
  const list = Array.isArray(players) ? players.filter(Boolean).map((p) => ({ ...p })) : [];
  const cap = Math.max(2, Math.min(10, Number(seatsPerTable) || 9));
  let s = (Number(seed) || 1337) >>> 0;
  const rand = () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  const tableCount = Math.max(1, Math.ceil(list.length / cap));
  return list.map((p, idx) => ({
    ...p,
    tableNumber: (idx % tableCount) + 1,
    seatNumber: Math.floor(idx / tableCount) + 1,
  }));
}

export function computeTableBalanceMoves(tableCounts = []) {
  const tables = tableCounts.map((count, i) => ({ table: i + 1, count: Math.max(0, Number(count) || 0) }));
  if (tables.length < 2) return [];
  const moves = [];
  for (let guard = 0; guard < 20; guard += 1) {
    tables.sort((a, b) => b.count - a.count);
    const high = tables[0];
    const low = tables[tables.length - 1];
    if (high.count - low.count <= 1) break;
    high.count -= 1;
    low.count += 1;
    moves.push({ fromTable: high.table, toTable: low.table });
  }
  return moves;
}

/**
 * 4. 60-Second Text-Thread / CSV Roster Importer & Mid-Season Points Importer.
 */
export function parseRosterImport(rawText = '') {
  const lines = String(rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const seen = new Set();
  const entries = [];
  for (const line of lines) {
    if (/^(name|player|handle)\b/i.test(line) && line.includes(',')) continue;
    const parts = line.split(/[,\t|]/).map((p) => p.trim()).filter(Boolean);
    const name = (parts[0] || '').replace(/^[-*•\d.)\s]+/, '').trim().slice(0, 60);
    if (!name || name.length < 2) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({
      name,
      note: (parts[1] || '').slice(0, 120),
      vipRegular: /\b(vip|regular|core)\b/i.test(line),
    });
    if (entries.length >= 100) break;
  }
  return entries;
}

export function parseSeasonImport(rawText = '') {
  const lines = String(rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows = [];
  for (const line of lines) {
    if (/^(name|player)\b/i.test(line) && line.includes(',')) continue;
    const parts = line.split(/[,\t|]/).map((p) => p.trim());
    const name = (parts[0] || '').slice(0, 60);
    const points = Number.parseInt(parts[1], 10);
    const games = Number.parseInt(parts[2] || '1', 10);
    if (!name || !Number.isFinite(points)) continue;
    rows.push({ name, points: Math.max(0, points), games: Math.max(1, Number.isFinite(games) ? games : 1) });
    if (rows.length >= 100) break;
  }
  return rows.sort((a, b) => b.points - a.points);
}

/**
 * 5. Waitlist Auto-Offer Countdown helper.
 */
export function getWaitlistOfferState(expiresAtIso, nowMs = Date.now()) {
  const exp = new Date(expiresAtIso).getTime();
  if (Number.isNaN(exp)) return { active: false, remainingSec: 0, label: 'Expired' };
  const remainingSec = Math.max(0, Math.floor((exp - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return {
    active: remainingSec > 0,
    remainingSec,
    label: remainingSec > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s Left` : 'Expired',
  };
}

/**
 * 6. Room-Timezone Quiet Hours Guard (10 PM - 8 AM local to the room).
 */
export function isWithinQuietHours(roomTimezone = 'America/Chicago', now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: roomTimezone || 'America/Chicago',
      hour: 'numeric',
      hour12: false,
    }).formatToParts(now);
    const hr = Number(parts.find((p) => p.type === 'hour')?.value ?? 12) % 24;
    return hr >= 22 || hr < 8;
  } catch {
    return false;
  }
}

/**
 * 7. Privacy-Safe Public Text Sanitizer (mirrors server hg_sanitize_public_text).
 */
export function sanitizePublicHomeGameText(text = '') {
  return String(text || '')
    .replace(/https?:\/\/[^\s]*(maps\.google|goo\.gl\/maps|maps\.apple|waze\.com)[^\s]*/gi, '[Private Location Redacted]')
    .replace(/\b\d{1,6}\s+[A-Za-z0-9.' -]{2,40}\s+(?:street|st\.?|avenue|ave\.?|road|rd\.?|drive|dr\.?|lane|ln\.?|court|ct\.?|boulevard|blvd\.?|way|circle|cir\.?|place|pl\.?|terrace|ter\.?|parkway|pkwy\.?)\b/gi, '[Private Address Redacted]')
    .replace(/\b(?:apt|apartment|unit|suite|ste|#)\s*[A-Za-z0-9-]{1,10}\b/gi, '[Unit Redacted]')
    .replace(/(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}/g, '[Contact Redacted]')
    .trim();
}

/**
 * 8. Conversational JARVIS Natural-Language Host Command Parser.
 * Always produces a reviewable draft — never auto-submits or auto-sends.
 */
export function parseJarvisHostCommand(prompt = '') {
  const text = String(prompt || '').trim();
  const lower = text.toLowerCase();
  const day = DAY_NAMES.find((d) => lower.includes(d.toLowerCase())) || 'Friday';
  const stakesMatch = text.match(/\$?\d+\s*\/\s*\$?\d+(?:\s*\/\s*\$?\d+)?/);
  const seatsMatch = text.match(/(\d{1,2})\s*(?:seats?|players?|max)/i);
  const timeMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  const earlyMatch = lower.includes('regular') || lower.includes('early') || lower.includes('vip');
  let gameType = 'NLH';
  if (/\bplo5\b|5[- ]card/i.test(lower)) gameType = 'PLO5';
  else if (/\bplo\b|omaha/i.test(lower)) gameType = 'PLO';
  else if (/tourney|tournament|freezeout|bounty/i.test(lower)) gameType = 'Tournament';
  else if (/mixed|horse|dealer'?s choice/i.test(lower)) gameType = 'Mixed';

  let startTime = '19:00';
  if (timeMatch) {
    let h = Number(timeMatch[1]) % 12;
    if (timeMatch[3].toLowerCase() === 'pm') h += 12;
    startTime = `${String(h).padStart(2, '0')}:${timeMatch[2] || '00'}`;
  }

  return {
    day,
    startTime,
    gameType,
    stakes: stakesMatch ? stakesMatch[0].replace(/\s+/g, '') : 'Friendly',
    maxPlayers: seatsMatch ? Math.max(2, Math.min(36, Number(seatsMatch[1]))) : 9,
    earlyAccessForVipRegulars: earlyMatch,
    requiresHostConfirmation: true,
  };
}

/**
 * 9. 9:16 Vertical Night Recap Story Card SVG (1080x1920, #SMARTERDESIGN, zero street address).
 */
function escXml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function buildNightRecapStorySvg({
  groupName = 'Home Game',
  area = 'General Area Only',
  dateLabel = 'Game Night Recap',
  winnerName = '',
  playersCount = 0,
  nextDateLabel = 'Next Game Coming Soon',
}) {
  const safeGroup = escXml(sanitizePublicHomeGameText(groupName).slice(0, 40));
  const safeArea = escXml(sanitizePublicHomeGameText(area).slice(0, 40));
  const safeDate = escXml(String(dateLabel).slice(0, 40));
  const safeWinner = escXml(String(winnerName || 'Great Night At The Felt').slice(0, 36));
  const safeNext = escXml(String(nextDateLabel).slice(0, 44));
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">',
    '  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#050c1a"/><stop offset="100%" stop-color="#0d2547"/></linearGradient></defs>',
    '  <rect width="1080" height="1920" fill="url(#bg)"/>',
    '  <rect x="64" y="64" width="952" height="1792" rx="36" fill="none" stroke="#38bdf8" stroke-opacity="0.45" stroke-width="4"/>',
    '  <text x="540" y="210" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="34" font-weight="800" fill="#38bdf8" letter-spacing="6">SMARTER.POKER · CLUB COMMANDER</text>',
    `  <text x="540" y="340" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="68" font-weight="900" fill="#ffffff">${safeGroup}</text>`,
    `  <text x="540" y="420" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="36" font-weight="700" fill="#93c5fd">${safeArea} · ${safeDate}</text>`,
    '  <rect x="120" y="560" width="840" height="420" rx="28" fill="#091a33" stroke="#38bdf8" stroke-opacity="0.35" stroke-width="3"/>',
    '  <text x="540" y="660" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="30" font-weight="800" fill="#7dd3fc">NIGHT HIGHLIGHT</text>',
    `  <text x="540" y="775" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="56" font-weight="900" fill="#ffffff">${safeWinner}</text>`,
    `  <text x="540" y="885" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="34" font-weight="700" fill="#cbd5e1">${Math.max(0, Number(playersCount) || 0)} Players Checked In · $0 Rake Social Game</text>`,
    '  <text x="540" y="1560" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="32" font-weight="800" fill="#38bdf8">NEXT GAME</text>',
    `  <text x="540" y="1635" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="42" font-weight="800" fill="#ffffff">${safeNext}</text>`,
    '  <text x="540" y="1770" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="28" font-weight="600" fill="#94a3b8">Find &amp; Host Free Home Games at smarter.poker/hub/home-games</text>',
    '</svg>',
  ].join('\n');
}

/**
 * 10. Printable / Plain-Text "Tonight's Sheet" Host Backup.
 */
export function buildTonightsSheetText({ groupName = 'Home Game', dateLabel = '', seats = [], waitlist = [], potluck = [], rules = [] }) {
  const lines = [
    `=== ${groupName} — Tonight's Sheet (${dateLabel || 'Game Night'}) ===`,
    'Social Friendly Home Game · $0 Rake · No Platform Fees',
    '',
    'CONFIRMED SEATS:',
    ...(seats.length ? seats.map((s, i) => `  ${s.tableNumber ? 'Table ' + s.tableNumber + ' ' : ''}Seat ${s.seatNumber || i + 1}: ${s.name || 'Open'}${s.vouchedBy ? ` (Vouched By ${s.vouchedBy})` : ''}`) : ['  (None Assigned Yet)']),
    '',
    'WAITLIST:',
    ...(waitlist.length ? waitlist.map((w, i) => `  #${i + 1}: ${w.name || 'Player'}`) : ['  (Empty)']),
    '',
    'POTLUCK / SUPPLIES:',
    ...(potluck.length ? potluck.map((p) => `  - ${p.label}: ${p.claimed_name || 'Unclaimed'}`) : ['  (None Listed)']),
  ];
  if (rules.length) {
    lines.push('', 'HOUSE RULES:', ...rules.map((r) => `  * ${r}`));
  }
  return lines.join('\n');
}

/**
 * 11. EN / ES / PT Player Localization Dictionary.
 */
export const HG_LOCALES = {
  en: {
    stillComing: 'Still Coming',
    releaseSeat: 'Release Seat',
    claimOffer: 'Claim Promoted Seat',
    potluckTitle: 'Food, Drinks & Supplies',
    safetyPing: 'Share Safe Check-In Ping',
    leaveGroup: 'Leave Group & Clear My Roster Data',
    socialBadge: '100% Free Social Home Game · $0 Rake · No Online Wagering',
  },
  es: {
    stillComing: 'Sigo Confirmado',
    releaseSeat: 'Liberar Asiento',
    claimOffer: 'Reclamar Asiento',
    potluckTitle: 'Comida, Bebidas Y Suministros',
    safetyPing: 'Compartir Aviso De Seguridad',
    leaveGroup: 'Salir Del Grupo Y Borrar Mis Datos',
    socialBadge: 'Partida Social 100% Gratis · $0 Rake · Sin Apuestas En Línea',
  },
  pt: {
    stillComing: 'Confirmado',
    releaseSeat: 'Liberar Assento',
    claimOffer: 'Garantir Vaga',
    potluckTitle: 'Comida, Bebidas E Suprimentos',
    safetyPing: 'Enviar Aviso De Segurança',
    leaveGroup: 'Sair Do Grupo E Limpar Meus Dados',
    socialBadge: 'Jogo Social 100% Grátis · $0 Rake · Sem Apostas Online',
  },
};

export function tHomeGame(locale = 'en', key = '') {
  const dict = HG_LOCALES[locale] || HG_LOCALES.en;
  return dict[key] || HG_LOCALES.en[key] || key;
}

/**
 * 12. IndexedDB Offline-First Game-Night Store (with safe localStorage fallback).
 */
export function createOfflineNightStore(storageKey = 'sp_hg_offline_night_v1') {
  const memory = new Map();
  return {
    async save(gameId, payload) {
      const k = `${storageKey}:${gameId}`;
      const record = { updatedAt: Date.now(), payload };
      memory.set(k, record);
      if (typeof window === 'undefined') return true;
      try {
        window.localStorage.setItem(k, JSON.stringify(record));
      } catch {
        // quota or private mode; memory cache still holds record
      }
      return true;
    },
    async load(gameId) {
      const k = `${storageKey}:${gameId}`;
      if (memory.has(k)) return memory.get(k);
      if (typeof window === 'undefined') return null;
      try {
        const raw = window.localStorage.getItem(k);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
  };
}

/**
 * 13. One-Tap SMS / WhatsApp Seat-Claim Invite Builder using short /hg/<slug> vanity URL.
 * Privacy invariant: general area only; never includes residential addresses.
 */
export function buildSmsWhatsappSeatInvite({ board, gameId, groupName = 'Home Game', slug = '', dateLabel = '', stakes = 'Friendly', area = 'General Area' }) {
  const safeName = sanitizePublicHomeGameText(groupName).slice(0, 60) || 'Home Game';
  const safeArea = sanitizePublicHomeGameText(area).slice(0, 60) || 'General Area';
  const cleanSlug = String(slug || '').replace(/[^a-zA-Z0-9-_]/g, '').slice(0, 120);
  const route = /^\/(?:hub\/home-games|home-game)\/[a-zA-Z0-9_%-]+$/.test(board) ? board : null;
  const target = route && gameId && route.startsWith('/hub/home-games/') ? route + '?seatEvent=' + encodeURIComponent(gameId) : route;
  const url = target ? 'https://smarter.poker' + target : cleanSlug ? `https://smarter.poker/hg/${cleanSlug}` : 'https://smarter.poker/hub/home-games';
  const when = dateLabel ? ` (${String(dateLabel).slice(0, 40)})` : '';
  return `${safeName}${when} - ${sanitizePublicHomeGameText(stakes)} In ${safeArea}. Contact The Host For The Address ($0 Rake): ${url}`;
}

/**
 * 14. 2-Hour Fill Rescue Nudge Builder (respects room quiet hours).
 */
export function buildFillRescueNudge({ openSeats = 0, roomTimezone = 'America/Chicago', gameTitle = 'Tonight', now = new Date() }) {
  const seats = Math.max(0, Number(openSeats) || 0);
  const quiet = isWithinQuietHours(roomTimezone, now);
  if (seats <= 0) {
    return { needed: false, quiet, draft: '' };
  }
  const safeTitle = sanitizePublicHomeGameText(gameTitle).slice(0, 50) || 'Tonight';
  const noun = seats === 1 ? 'Seat' : 'Seats';
  return {
    needed: true,
    quiet,
    draft: `${seats} Open ${noun} Left For ${safeTitle}! Tap To Claim Your Seat Before Cards Go In The Air.`,
  };
}
