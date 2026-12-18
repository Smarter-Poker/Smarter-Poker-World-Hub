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
export function isRefusal(error) {
  if (!error) return false;
  if (error.name === 'TypeError' || /fetch|network|offline|timed? ?out/i.test(String(error.message || ''))) return false;
  return Boolean(error.code || error.message);
}

const newKey = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : 'idem-' + Date.now() + '-' + Math.random().toString(36).slice(2));

export function createOfflineQueue({ storage = globalThis.sessionStorage, groupId, makeKey = newKey }) {
  const key = 'hg-offline-queue:' + groupId;
  const boardKey = 'hg-offline-board:' + groupId;
  const read = () => {
    try { const v = JSON.parse(storage?.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
  };
  const write = (list) => { try { storage?.setItem(key, JSON.stringify(list)); } catch { /* full or blocked */ } };
  return {
    pending: read,
    size: () => read().length,
    enqueue(game, action, input = {}) {
      if (!QUEUEABLE.includes(action)) throw Object.assign(new Error('This Change Needs A Connection'), { code: 'NEEDS_CONNECTION' });
      const list = read();
      if (list.length >= MAX_QUEUE) throw Object.assign(new Error('Too Many Changes Waiting. Reconnect To Send Them.'), { code: 'QUEUE_FULL' });
      const entry = { id: makeKey(), game, action, input, at: Date.now() };
      list.push(entry); write(list);
      return entry;
    },
    // Sends in order. A lost connection stops the replay and keeps the rest;
    // a refusal is recorded and dropped so one stale move never blocks the night.
    async replay(send) {
      const sent = []; const refused = [];
      let list = read();
      while (list.length) {
        const entry = list[0];
        try {
          await send(entry);
          sent.push(entry);
        } catch (error) {
          if (!isRefusal(error)) return { sent, refused, stopped: true, left: list.length };
          refused.push({ entry, code: error.code || error.message });
        }
        list = list.slice(1); write(list);
      }
      return { sent, refused, stopped: false, left: 0 };
    },
    saveBoard(board) { try { storage?.setItem(boardKey, JSON.stringify({ at: Date.now(), board })); } catch { /* ignore */ } },
    loadBoard() { try { return JSON.parse(storage?.getItem(boardKey) || 'null'); } catch { return null; } },
    clear() { try { storage?.removeItem(key); storage?.removeItem(boardKey); } catch { /* ignore */ } },
  };
}

// The server call for one queued change: the same RPC the live desk uses,
// carrying the idempotency key so a replay after a lost reply is not applied twice.
export function lineupSender(db) {
  return async (entry) => {
    const { error } = await db.rpc('hg_lineup_action', { p_game: entry.game, p_action: entry.action, p_input: { ...entry.input, idem: entry.id } });
    if (error) throw error;
  };
}

// Applies a queued change to the cached board so the host sees it at once.
export function applyLocally(board, entry) {
  if (!board?.events) return board;
  const events = board.events.map((g) => {
    if (g.id !== entry.game) return g;
    return { ...g, tables: g.tables.map((t) => ({ ...t, seats: t.seats.map((s) => {
      if (!entry.input?.reservation || (s.manage ?? s.reservation) !== entry.input.reservation) return s;
      if (entry.action === 'checkin') return { ...s, status: 'seated', pending: true };
      if (entry.action === 'late') return { ...s, late: true, pending: true };
      if (entry.action === 'release') return { ...s, released: true, pending: true };
      return { ...s, pending: true };
    }) })) };
  });
  return { ...board, events };
}
