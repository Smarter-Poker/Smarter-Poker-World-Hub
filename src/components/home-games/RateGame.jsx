import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { rate } from '../../lib/home-games/reputation.mjs';
import { trustErrorMessage } from '../../lib/home-games/trustMessages.mjs';

const pill = (on, tone) => ({
  minHeight: 44, minWidth: 64, padding: '6px 14px', borderRadius: 999, cursor: 'pointer', fontWeight: 800, color: '#fff',
  border: '1px solid ' + (on ? (tone === 'up' ? '#7fe3a5' : '#ff9a9a') : '#8099b6'),
  background: on ? (tone === 'up' ? 'linear-gradient(#2e9c5c,#0f4d2b)' : 'linear-gradient(#c43a3a,#6d1111)') : 'linear-gradient(#234564,#0b1b33)',
  boxShadow: 'inset 0 1px #c7edff70' + (on ? ', 0 0 10px ' + (tone === 'up' ? '#36d17a66' : '#ff3b3b55') : ''),
});

// Thumbs up or down for each person of a completed game. `people` is
// [{ userId, name }]. The database decides eligibility; refusals show its words.
export default function RateGame({ gameId, people, title = 'How Did It Go?', db = supabase }) {
  const [given, setGiven] = useState({});
  const [message, setMessage] = useState('');
  if (!gameId || !people?.length) return null;
  async function choose(userId, up) {
    setMessage('');
    try {
      await rate(db, { game: gameId, user: userId, up });
      setGiven((old) => ({ ...old, [userId]: up }));
    } catch (error) {
      setMessage(trustErrorMessage(error) || 'Your Rating Was Not Saved. Try Again.');
    }
  }
  return <section aria-label={title} style={{ margin: '12px 0' }}>
    <h3>{title}</h3>
    <p style={{ fontSize: '.85rem', color: '#cfe3ff' }}>Only Hosts See These, And Only As Totals.</p>
    {people.map((p) => <div key={p.userId} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '6px 0' }}>
      <span style={{ flex: '1 1 140px', fontWeight: 700 }}>{p.name || 'Player'}</span>
      <button type="button" aria-pressed={given[p.userId] === true} aria-label={'Thumbs Up For ' + (p.name || 'Player')} style={pill(given[p.userId] === true, 'up')} onClick={() => choose(p.userId, true)}>Thumbs Up</button>
      <button type="button" aria-pressed={given[p.userId] === false} aria-label={'Thumbs Down For ' + (p.name || 'Player')} style={pill(given[p.userId] === false, 'down')} onClick={() => choose(p.userId, false)}>Thumbs Down</button>
    </div>)}
    {message && <p role="alert">{message}</p>}
  </section>;
}
