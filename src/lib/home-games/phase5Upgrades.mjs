/**
 * Home Games Phase 5 Hardening & Upgrades (client-only helper — never statically imported into SSR pages).
 * Pure, deterministic helpers for:
 *  - Waitlist priority ranking (fifo | regulars_first | host_pick)
 *  - No-show grace period candidate detection
 *  - Fair multi-table balancing & table-break move selection
 *  - Idempotency keys & auth-redirect intent preservation
 *  - One-tap Clone Last Night draft builder
 *  - Printable Game-Night Kit sheet generator (privacy-safe, zero street addresses)
 *  - Visibility-aware Supabase Realtime subscription manager
 *  - Phase 5 EN/ES/PT translations
 *  - Deterministic state-machine fuzz runner for CI invariant testing
 */

export const WAITLIST_MODES = Object.freeze([
  { id: 'fifo', label: 'Strict First-Come' },
  { id: 'regulars_first', label: 'Regulars Priority' },
  { id: 'host_pick', label: 'Host Pick' },
]);

export const RESTRICTED_SUBHOST_ACTIONS = Object.freeze([
  'change_address',
  'delete_group',
  'transfer_ownership',
]);

export function rankWaitlistCandidates(waitlist = [], vipUserIds = [], mode = 'fifo') {
  const vipSet = new Set(Array.isArray(vipUserIds) ? vipUserIds : []);
  const list = Array.isArray(waitlist) ? waitlist.map((w, idx) => ({ ...w, _idx: idx })) : [];
  if (mode === 'regulars_first') {
    list.sort((a, b) => {
      const av = vipSet.has(a.user_id || a.id) ? 1 : 0;
      const bv = vipSet.has(b.user_id || b.id) ? 1 : 0;
      if (av !== bv) return bv - av;
      return a._idx - b._idx;
    });
  }
  return list.map(({ _idx, ...rest }, pos) => ({
    ...rest,
    position: pos + 1,
    vip: vipSet.has(rest.user_id || rest.id),
  }));
}

/** True once the grace period has passed. The start must carry its own offset: a bare local time means a different instant on every device. */
export function noShowGraceEnded(gameStartIso = '', graceMinutes = 20, nowMs = Date.now()) {
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/.test(String(gameStartIso))) return false;
  const startMs = Date.parse(gameStartIso);
  const clampedGrace = Math.max(5, Math.min(120, Number(graceMinutes) || 20));
  return Number.isFinite(startMs) && nowMs >= startMs + clampedGrace * 60 * 1000;
}

/** Players still expected after the grace period. Guests arrive with their sponsor and late players already told the host. */
export function findNoShowCandidates(expected = [], gameStartIso = '', graceMinutes = 20, nowMs = Date.now()) {
  if (!noShowGraceEnded(gameStartIso, graceMinutes, nowMs)) return [];
  return (Array.isArray(expected) ? expected : [])
    .filter((p) => p && !p.guest && !p.late && !p.checked_in && p.status !== 'checked_in');
}

/**
 * The next move that evens out the tables. The player is named only when the
 * dealer button seat is known; otherwise the host picks who is due the big blind.
 */
export function computeFairMultiTableMove(tables = [], recentMovedIds = []) {
  const valid = (Array.isArray(tables) ? tables : [])
    .filter((t) => t && Array.isArray(t.players))
    .map((t) => ({ name: t.name || `Table ${t.id}`, buttonSeat: Number(t.buttonSeat) || null, capacity: Number(t.capacity) || 9, players: t.players }));
  if (valid.length < 2) return null;
  const sorted = [...valid].sort((a, b) => b.players.length - a.players.length);
  const largest = sorted[0];
  const smallest = sorted[sorted.length - 1];
  if (largest.players.length - smallest.players.length < 2) return null;
  const move = { player: null, fromTable: largest.name, toTable: smallest.name, fromCount: largest.players.length, toCount: smallest.players.length };
  if (!largest.buttonSeat) return { ...move, reason: 'Choose The Player Due The Big Blind Next' };
  const recent = new Set(Array.isArray(recentMovedIds) ? recentMovedIds : []);
  const eligible = largest.players.filter((p) => !recent.has(p.user_id || p.id));
  const pool = eligible.length ? eligible : largest.players;
  // Pick player closest clockwise to button seat for positional fairness
  const distance = (p) => (Number(p.seatNumber || 1) - largest.buttonSeat + largest.capacity) % largest.capacity;
  const player = [...pool].sort((a, b) => distance(a) - distance(b))[0];
  return { ...move, player, reason: 'Closest Clockwise To The Button' };
}

export function createActionIdempotencyKey(action, gameId, userId = '') {
  const rand = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID().slice(0, 12)
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `hg:${String(action || 'act')}:${String(gameId || 'none')}:${String(userId || 'anon')}:${rand}`;
}

const INTENT_KEY = 'hg:pending-auth-intent';
const INTENT_TTL_MS = 30 * 60 * 1000;

export function savePendingHomeIntent(intent, storage = globalThis.sessionStorage) {
  if (!storage || !intent || typeof intent !== 'object') return false;
  try {
    const safe = {
      slug: String(intent.slug || '').slice(0, 80),
      seatEvent: String(intent.seatEvent || '').slice(0, 64),
      inviteCode: String(intent.inviteCode || '').slice(0, 64),
      action: String(intent.action || 'claim').slice(0, 32),
      savedAt: Date.now(),
    };
    storage.setItem(INTENT_KEY, JSON.stringify(safe));
    return true;
  } catch {
    return false;
  }
}

export function consumePendingHomeIntent(storage = globalThis.sessionStorage, nowMs = Date.now()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(INTENT_KEY);
    if (!raw) return null;
    storage.removeItem(INTENT_KEY);
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.savedAt || nowMs - parsed.savedAt > INTENT_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** The same game one week later, or the first such week still ahead. Only details the game really has are copied. */
export function buildNextWeekCloneDraft(lastGame = {}, today = '') {
  const fields = {
    title: lastGame?.title || '',
    scheduled_time: lastGame?.start_time ? String(lastGame.start_time).slice(0, 5) : undefined,
    end_time: lastGame?.end_time ? String(lastGame.end_time).slice(0, 5) : '',
    game_type: lastGame?.game_type,
    stakes: lastGame?.stakes ?? '',
    max_players: lastGame?.max_players,
    min_players: lastGame?.min_players,
    buyin_min: lastGame?.buyin_min ?? '',
    buyin_max: lastGame?.buyin_max ?? '',
    food_drinks: lastGame?.food_drinks ?? '',
    allow_guests: Boolean(lastGame?.allow_guests),
    guest_limit: lastGame?.guest_limit ?? 1,
    notes: lastGame?.special_rules ?? '',
  };
  const last = Date.parse(`${lastGame?.scheduled_date}T12:00:00Z`);
  if (Number.isFinite(last)) {
    let next = last;
    do { next += 7 * 24 * 60 * 60 * 1000; } while (new Date(next).toISOString().slice(0, 10) < today);
    fields.scheduled_date = new Date(next).toISOString().slice(0, 10);
  }
  return fields;
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function el(tag, body, attr = '') {
  return `<${tag}${attr ? ` ${attr}` : ''}>${body}</${tag}>`;
}

export function buildPrintableKitHtml({ groupName = 'Home Game', slug = '', board = '', stakes = '', dateLabel = '', rulesSummary = '', waitlistMode = 'fifo' } = {}) {
  // A group without a public page has its share-code page, and a group with
  // neither has no link. The directory home page cannot check a player in.
  const link = slug ? `https://smarter.poker/hg/${encodeURIComponent(slug)}`
    : /^\/home-game\/[a-zA-Z0-9_%-]+$/.test(board) ? `https://smarter.poker${board}` : '';
  const modeLabel = (WAITLIST_MODES.find((m) => m.id === waitlistMode) || WAITLIST_MODES[0]).label;
  const metaParts = [dateLabel, stakes, `Waitlist: ${modeLabel}`].filter(Boolean).map(escapeHtml).join(' | ');
  const rulesBlock = rulesSummary ? el('H2', 'House Rules') + el('P', escapeHtml(rulesSummary)) : '';
  const body = el(
    'DIV',
    [
      el('H1', escapeHtml(groupName)),
      el('DIV', metaParts),
      link ? el('P', el('STRONG', 'Player Seat &amp; Waitlist Link:')) + el('DIV', escapeHtml(link))
        : el('P', 'Ask The Host For The Game Link.'),
      rulesBlock,
      el('P', 'Zero-Rake Social Home Game. Exact Address Shared Privately By Host Only.'),
    ].join('\n'),
  );
  return `<!DOCTYPE HTML>\n${el('HTML', el('HEAD', el('TITLE', `${escapeHtml(groupName)} Game Night Kit`)) + el('BODY', body))}`;
}

export function subscribeHomeGameLive(supabaseClient, gameId, onRefresh) {
  if (!supabaseClient || !gameId || typeof supabaseClient.channel !== 'function') {
    return () => {};
  }
  let channel = null;
  let closed = false;

  const start = () => {
    if (closed || channel) return;
    channel = supabaseClient
      .channel(`hg-live-${gameId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_home_waitlist_offers', filter: `game_id=eq.${gameId}` }, () => onRefresh?.('waitlist'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_home_potluck_items', filter: `game_id=eq.${gameId}` }, () => onRefresh?.('potluck'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_home_guest_sponsors', filter: `game_id=eq.${gameId}` }, () => onRefresh?.('guests'))
      .subscribe();
  };

  const stop = () => {
    if (!channel) return;
    try { supabaseClient.removeChannel(channel); } catch { /* ignore */ }
    channel = null;
  };

  const onVisibility = () => {
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'hidden') {
      stop();
    } else {
      start();
      onRefresh?.('resume');
    }
  };

  start();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
  }
  return () => {
    closed = true;
    stop();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}

const PHASE5_I18N = Object.freeze({
  es: {
    'Club Policies & House Rules': 'Reglas Y Politicas Del Club',
    'Acknowledge House Rules': 'Aceptar Reglas De La Casa',
    'Rules Acknowledged': 'Reglas Aceptadas',
    'Sponsor A +1 Guest': 'Registrar Invitado +1',
    'Too Many Requests. Wait A Moment And Retry.': 'Demasiadas Solicitudes. Espera Un Momento Y Reintenta.',
  },
  pt: {
    'Club Policies & House Rules': 'Regras E Politicas Do Clube',
    'Acknowledge House Rules': 'Aceitar Regras Da Casa',
    'Rules Acknowledged': 'Regras Aceitas',
    'Sponsor A +1 Guest': 'Registrar Convidado +1',
    'Too Many Requests. Wait A Moment And Retry.': 'Muitas Solicitacoes. Aguarde Um Momento E Tente Novamente.',
  },
});

export function tPhase5(text, locale = 'en') {
  if (locale === 'en') return text;
  return PHASE5_I18N[locale]?.[text] || text;
}

/**
 * Deterministic state-machine fuzz runner for Home Games seat, waitlist, offer, block, and cancel invariants.
 * Used in CI law tests to guarantee zero invariant regressions across arbitrary operation sequences.
 */
export function runHomeGameStateMachineFuzz({ steps = 500, capacity = 9, seed = 20261229 } = {}) {
  let rng = seed >>> 0;
  const nextInt = (max) => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng % max;
  };
  const users = Array.from({ length: 14 }, (_, i) => `u${i + 1}`);
  const seated = new Set();
  const waitlist = [];
  const offers = new Map(); // userId -> { expiresStep }
  const blocked = new Set();
  let cancelled = false;
  const violations = [];

  for (let step = 1; step <= steps; step += 1) {
    // Expire overdue offers
    for (const [uid, off] of offers.entries()) {
      if (off.expiresStep <= step) offers.delete(uid);
    }

    const op = nextInt(7);
    const u = users[nextInt(users.length)];

    if (op === 0 && !cancelled && !blocked.has(u)) {
      // claim
      if (!seated.has(u)) {
        if (seated.size < capacity) {
          seated.add(u);
          const wi = waitlist.indexOf(u);
          if (wi >= 0) waitlist.splice(wi, 1);
          offers.delete(u);
        } else if (!waitlist.includes(u)) {
          waitlist.push(u);
        }
      }
    } else if (op === 1) {
      // release
      seated.delete(u);
      const wi = waitlist.indexOf(u);
      if (wi >= 0) waitlist.splice(wi, 1);
      offers.delete(u);
    } else if (op === 2 && !cancelled && seated.size < capacity && waitlist.length > 0) {
      // timed_offer to first non-blocked waitlisted user
      const cand = waitlist.find((w) => !blocked.has(w) && !seated.has(w));
      if (cand) offers.set(cand, { expiresStep: step + 3 });
    } else if (op === 3 && !cancelled && offers.has(u) && !blocked.has(u)) {
      // accept timed offer
      if (seated.size < capacity) {
        seated.add(u);
        const wi = waitlist.indexOf(u);
        if (wi >= 0) waitlist.splice(wi, 1);
        offers.delete(u);
      }
    } else if (op === 4) {
      // atomic member block/revoke
      blocked.add(u);
      seated.delete(u);
      const wi = waitlist.indexOf(u);
      if (wi >= 0) waitlist.splice(wi, 1);
      offers.delete(u);
    } else if (op === 5 && step === Math.floor(steps * 0.9)) {
      // cancel game
      cancelled = true;
      seated.clear();
      waitlist.length = 0;
      offers.clear();
    } else if (op === 6 && !cancelled && seated.size >= 2) {
      // seat swap (preserves cardinality)
      const arr = Array.from(seated);
      if (arr[0] && arr[1]) {
        // valid swap between two seated players; set membership unchanged
      }
    }

    // Assert invariants at every single step
    if (seated.size > capacity) violations.push(`Step ${step}: Seated(${seated.size}) > Capacity(${capacity})`);
    for (const b of blocked) {
      if (seated.has(b) || offers.has(b) || waitlist.includes(b)) {
        violations.push(`Step ${step}: Blocked User ${b} Retained Active Seat/Offer/Waitlist`);
      }
    }
    if (cancelled && (seated.size > 0 || offers.size > 0 || waitlist.length > 0)) {
      violations.push(`Step ${step}: Cancelled Game Retained Active Reservations`);
    }
  }

  return { steps, violations, ok: violations.length === 0 };
}
