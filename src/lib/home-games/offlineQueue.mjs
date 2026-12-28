// Game-night offline mode for the host desk (2026-12-18).
//
// Basements and garages lose signal. A host's check-ins, late marks, seat
// moves and releases made while offline are kept on this phone, in order,
// each with its own idempotency key, and sent when the connection returns.
// Players never queue: a seat claim is contested and must be confirmed live
// (HomeGameLineup refuses offline claims by design).
//
// Storage is sessionStorage: it survives a reload on a dead connection but is
// gone when the tab closes, and it is cleared on sign-out. The last verified
// board is kept beside it so the desk can still show the lineup offline.
// Pinned by __tests__/home-game-offline-queue.test.mjs.

export const QUEUEABLE = Object.freeze(['checkin', 'late', 'move', 'release']);
const MAX_QUEUE = 200;

// A refusal from the server (a decision), as opposed to a lost connection.
// Only a decision may drop a queued change. Each browser words a dead request
// differently (Chromium 'Failed to fetch', Safari 'Load failed', Firefox
// 'NetworkError'), so the HTTP status decides when there is one: none, an
// expired session, throttling and server trouble are all worth sending again.
export function isRefusal(error) {
  if (!error) return false;
  if (error.name === 'TypeError' || /TypeError|AbortError|load failed|fetch|network|offline|connection|timed? ?out/i.test(String(error.message || ''))) return false;
  if (Number.isInteger(error.status) && (error.status < 400 || [401, 408, 429].includes(error.status) || error.status >= 500)) return false;
  return Boolean(error.code || error.message);
}

// One replay per queue at a time, across every mounted lineup: a second
// 'online' event or a remount joins the replay already running, so no change
// is ever sent twice by this phone.
const replaying = new Map();
// An answer can arrive just as storage becomes read-only. A remount in this
// tab must acknowledge the same entry before trying to send anything again.
const acknowledged = new WeakMap();
const QUEUE_TTL_MS = 24 * 60 * 60 * 1000;
const storeCache = new WeakMap();
function persistentStore() {
  try {
    const local = globalThis.localStorage;
    const session = globalThis.sessionStorage;
    if (!local) return session || null;
    if (!session) return local;
    let cached = storeCache.get(session);
    if (cached && cached._local === local) return cached;
    cached = {
      _local: local,
      getItem(k) {
        const sessVal = session.getItem(k);
        const locVal = local.getItem(k);
        if (sessVal != null) {
          if (locVal == null) { try { local.setItem(k, sessVal); } catch { /* ignore */ } }
          return sessVal;
        }
        if (locVal != null) {
          try { session.setItem(k, locVal); } catch { /* ignore */ }
        }
        return locVal;
      },
      setItem(k, v) {
        session.setItem(k, v);
        try { local.setItem(k, v); } catch { /* ignore */ }
      },
      removeItem(k) {
        try { session.removeItem(k); } catch { /* ignore */ }
        try { local.removeItem(k); } catch { /* ignore */ }
      },
    };
    storeCache.set(session, cached);
    return cached;
  } catch {
    try { return globalThis.sessionStorage; } catch { return null; }
  }
}

const newKey = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : 'idem-' + Date.now() + '-' + Math.random().toString(36).slice(2));

export function createOfflineQueue({ storage = persistentStore(), groupId, userId = '', makeKey = newKey }) {
  // Kept per account: one host's waiting changes are never sent as another's.
  const owner = groupId + (userId ? ':' + userId : '');
  const key = 'hg-offline-queue:' + owner;
  const boardKey = 'hg-offline-board:' + owner;
  if (storage && !acknowledged.has(storage)) acknowledged.set(storage,new Map());
  const answers = acknowledged.get(storage);
  const read = () => {
    try {
      if (!storage) return null;
      const raw = JSON.parse(storage.getItem(key) ?? '[]');
      if (!Array.isArray(raw) || raw.length > MAX_QUEUE ||
          raw.some(e=>!e?.id || !e.game || !QUEUEABLE.includes(e.action)) ||
          new Set(raw.map(e=>e.id)).size !== raw.length) return null;
      const cutoff = Date.now() - QUEUE_TTL_MS;
      return raw.filter(e => !Number.isFinite(e.at) || e.at >= cutoff);
    } catch { return null; }
  };
  const write = list => {
    try {
      const value = JSON.stringify(list);
      storage.setItem(key,value);
      return storage.getItem(key) === value;
    } catch { return false; }
  };
  async function run(send) {
    const sent = []; const refused = [];
    const blocked = () => ({sent,refused,stopped:true,storageProblem:true,left:read()?.length ?? null});
    // Read again every time: the host can add a change while one is in flight.
    for (;;) {
      const list = read();
      if (!list) return blocked();
      const entry = list[0];
      if (!entry) return {sent,refused,stopped:false,left:0};
      if (answers.get(key) !== entry.id) {
        try {
          await send(entry);
          sent.push(entry);
        } catch (error) {
          if (!isRefusal(error)) return {sent,refused,stopped:true,left:read()?.length ?? null};
          refused.push({entry,code:error.code || error.message});
        }
      }
      const latest = read();
      if (!latest) { answers.set(key,entry.id); return blocked(); }
      if (latest[0]?.id !== entry.id) return {sent,refused,stopped:!!latest.length,left:latest.length};
      if (!write(latest.slice(1))) { answers.set(key,entry.id); return blocked(); }
      answers.delete(key);
    }
  }
  return {
    pending: () => read() ?? [],
    size: () => read()?.length ?? 0,
    enqueue(game, action, input = {}) {
      if (!QUEUEABLE.includes(action)) throw Object.assign(new Error('This Change Needs A Connection'), { code: 'NEEDS_CONNECTION' });
      const list = read();
      const unavailable = () => Object.assign(new Error('Cannot Save Offline. Check Storage And Reconnect Before Making Changes.'),{code:'STORAGE_UNAVAILABLE'});
      if (!list) throw unavailable();
      if (list.length >= MAX_QUEUE) throw Object.assign(new Error('Too Many Changes Waiting. Reconnect To Send Them.'), { code: 'QUEUE_FULL' });
      const entry = { id: makeKey(), game, action, input, at: Date.now() };
      if (!game || !entry.id || list.some(e=>e.id===entry.id) || !write([...list,entry])) throw unavailable();
      return entry;
    },
    // Sends in order. A lost connection stops the replay and keeps the rest;
    // a refusal is recorded and dropped so one stale move never blocks the night.
    replay(send) {
      if (!replaying.has(key)) replaying.set(key, run(send).finally(() => replaying.delete(key)));
      return replaying.get(key);
    },
    saveBoard(board) { try { storage?.setItem(boardKey, JSON.stringify({ at: Date.now(), board })); } catch { /* ignore */ } },
    loadBoard() { try { return JSON.parse(storage?.getItem(boardKey) || 'null'); } catch { return null; } },
    forgetBoard() { try { storage?.removeItem(boardKey); } catch { /* blocked */ } },
    clear() {
      answers?.delete(key);
      for (const k of [boardKey,key]) { try { storage?.removeItem(k); } catch { /* blocked */ } }
    },
  };
}

// The server call for one queued change: the same RPC the live desk uses, with
// the change's own key. When only the answer was lost, sending it again cannot
// apply it twice: hg_lineup_action checks a player in once, moves them only
// from the seat this screen showed (from), and releases only a held seat.
export function lineupSender(db) {
  return async (entry) => {
    const { error, status } = await db.rpc('hg_lineup_action', { p_game: entry.game, p_action: entry.action, p_input: { ...entry.input, idem: entry.id } });
    if (error) throw Object.assign(new Error(error.message || 'Unconfirmed'), { code: error.code, status });
  };
}

// Applies a queued change to the cached board so the host sees at once what
// hg_lineup_action will do: a check-in records the arrival (the seat stays
// reserved until play starts), a move changes the seat, so a second move
// starts from the right one, and a release empties it.
export function applyLocally(board, entry) {
  if (!board?.events) return board;
  const { reservation, table, seat: target } = entry.input || {};
  const held = (s) => Boolean(reservation) && (s.manage ?? s.reservation ?? s.mine) === reservation;
  const events = board.events.map((g) => {
    if (g.id !== entry.game) return g;
    const row = g.tables.flatMap((t) => t.seats).find(held);
    if (!row) return g;
    if (entry.action === 'move') {
      const table = g.tables.find(t=>t.id===entry.input.table);
      if (!table || !Number.isSafeInteger(target) || target<1 || target>table.capacity ||
          table.offers?.includes(target) || table.seats.some(s=>s.seat===target && !held(s))) return g;
    }
    const at = new Date(entry.at || Date.now()).toISOString();
    const next = { ...row, pending: true };
    if (entry.action === 'checkin') Object.assign(next, { arrival: row.arrival || at, late: null });
    if (entry.action === 'late') next.late = new Date(Math.max(Date.parse(at), Date.parse(g.starts) || 0) + ((g.arrivalMinutes || 0) + 15) * 60000).toISOString();
    if (entry.action === 'move') next.seat = target;
    return { ...g, tables: g.tables.map((t) => {
      const here = entry.action === 'move' ? t.id === table : t.seats.some(held);
      const seats = t.seats.filter((s) => !held(s));
      if (here && entry.action !== 'release') seats.push(next);
      return { ...t, seats: seats.sort((a, b) => a.seat - b.seat) };
    }) };
  });
  return { ...board, events };
}
