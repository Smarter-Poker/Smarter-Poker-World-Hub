import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { summarizeAddressViews } from '../../lib/home-games/addressViews.mjs';

// Host: who has opened this game's address, newest first.
export default function AddressViews({ gameId, db = supabase }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  if (!gameId) return null;
  return <details onToggle={async (e) => {
    if (!e.currentTarget.open || rows) return;
    setError('');
    const { data, error: failed } = await db.rpc('hg_address_view_log', { p_game: gameId });
    if (failed) { setError('The Address Log Is Unavailable Right Now.'); return; }
    setRows(summarizeAddressViews(data));
  }}>
    <summary>Who Has Seen The Address</summary>
    <p>Everyone Who Opened The Address Or Arrival Details For This Game. Only Hosts See This.</p>
    {error && <p role="alert">{error}</p>}
    {rows && !rows.length && <p>No One Has Opened The Address Yet.</p>}
    {rows?.length > 0 && <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 }}>{rows.map((r) => <li key={r.key} style={{ overflowWrap: 'normal', wordBreak: 'normal' }}>
      <strong style={{ display: 'block' }}>{r.name}</strong>{new Date(r.last).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
      {r.views > 1 ? ' · ' + r.views + ' Views' : ''}{r.approved === false && <strong style={{ display: 'block', color: '#ff9a9a' }}>Not An Approved Player</strong>}
    </li>)}</ul>}
  </details>;
}
