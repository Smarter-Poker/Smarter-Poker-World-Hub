/** Server-owned live occupancies and the authenticated caller's pool RPC. */
export function activePokerSeats(seats, sessions) {
  const rooms = Array.isArray(sessions) ? sessions.filter(s => s.pool_session_id && s.cluster_id) : [];
  const poolClusters = new Set(rooms.map(s => s.cluster_id));
  const candidates = rooms.map(s => ({id: s.pool_session_id, name: s.name || 'Lightning', gameId: `cluster:${s.cluster_id}`}));
  for (const seat of seats || []) {
    const table = Array.isArray(seat.tables) ? seat.tables[0] : seat.tables;
    if (!seat.id || !seat.table_id || seat.left_at || !table || table.is_deleted || table.lifecycle === 'closed' || table.status === 'closed' || poolClusters.has(table.cluster_id)) continue;
    candidates.push({id:seat.table_id,name:table.name || 'Your Game',gameId:table.tournament_id ? `tournament:${table.tournament_id}` : table.cluster_id ? `cluster:${table.cluster_id}` : `table:${seat.table_id}`});
  }
  const seen = new Set();
  return candidates.filter(s => !seen.has(s.id) && seen.add(s.id)).map(s => ({...s,href:`/hub/club-arena/table/${encodeURIComponent(s.id)}`}));
}

/** Coalesce background seat re-reads and defer hidden-tab work until visible. */
export function createRefreshGate(run, { isHidden = () => false } = {}) {
  let running = false;
  let queued = null;
  let deferred = null;
  const merge = (slot, catchUp) => ({ catchUp: !!(slot?.catchUp || catchUp) });
  async function start(catchUp) {
    running = true;
    try { await run(catchUp); } catch { /* load() reports its own failure */ } finally { running = false; }
    if (queued) {
      const next = queued;
      queued = null;
      if (isHidden()) { deferred = merge(deferred, next.catchUp); return; }
      await start(next.catchUp);
    }
  }
  return {
    request(catchUp = false) {
      if (isHidden()) { deferred = merge(deferred, catchUp); return 'deferred'; }
      if (running) { queued = merge(queued, catchUp); return 'queued'; }
      void start(!!catchUp);
      return 'started';
    },
    wake(catchUp = false) {
      const pending = deferred;
      deferred = null;
      if (!pending && !catchUp) return 'idle';
      return this.request(!!(catchUp || pending?.catchUp));
    },
  };
}
