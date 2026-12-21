import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { readReputation, reputationLine } from '../../lib/home-games/reputation.mjs';

// What a host sees beside a join request: games played, thumbs and no-shows.
export default function ReputationChip({ userId, db = supabase }) {
  const [state, setState] = useState({ loading: true, summary: null, failed: false });
  useEffect(() => {
    let live = true;
    if (!userId) return undefined;
    readReputation(db, userId).then((summary) => live && setState({ loading: false, summary, failed: false }))
      .catch(() => live && setState({ loading: false, summary: null, failed: true }));
    return () => { live = false; };
  }, [userId, db]);
  if (!userId) return null;
  const text = state.loading ? 'Checking History' : state.failed ? 'History Unavailable' : reputationLine(state.summary);
  return <span style={{ display: 'inline-block', marginTop: 4, padding: '2px 10px', borderRadius: 999, fontSize: '.8rem', fontWeight: 700,
    color: '#dcefff', border: '1px solid #6d86a3', background: 'linear-gradient(#2a3a4f,#101b2b)', boxShadow: 'inset 0 1px #d6ecff44' }}
    aria-live="polite">{text}</span>;
}
