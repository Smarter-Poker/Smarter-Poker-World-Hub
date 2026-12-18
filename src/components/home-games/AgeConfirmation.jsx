import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { PLAYER_AGE_STATEMENT, hasAcceptedHomeGameTerms } from '../../lib/home-games/terms.mjs';

// One checkbox shown before a player asks to join a Home Game. When the
// signed-in player already confirmed the current version it reports
// confirmed and shows a short line instead. The join handler passes the
// value to ensurePlayerAge(), which records it before the request.
export default function AgeConfirmation({ checked, onChange, compact = false }) {
  const [known, setKnown] = useState(false);
  useEffect(() => {
    let live = true;
    hasAcceptedHomeGameTerms(supabase, 'player_age').then(accepted => {
      if (!live || !accepted) return;
      setKnown(true);
      onChange?.(true);
    });
    return () => { live = false; };
    // onChange is a state setter from the parent; checking once per mount is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (known) return null;
  return (
    <label
      data-hg-age-confirmation="true"
      style={{
        display: 'flex', alignItems: 'flex-start', gap: 10, minHeight: 44, padding: compact ? '6px 0' : '10px 12px',
        borderRadius: 10, border: compact ? 'none' : '1px solid rgba(148,163,184,.25)', background: compact ? 'transparent' : 'rgba(15,23,42,.35)',
        color: '#E2E8F0', fontSize: 14, lineHeight: 1.4, cursor: 'pointer', textAlign: 'left', maxWidth: '100%', boxSizing: 'border-box',
      }}
    >
      <input
        type="checkbox"
        checked={Boolean(checked)}
        onChange={event => onChange?.(event.target.checked)}
        style={{ width: 20, height: 20, marginTop: 1, flex: '0 0 auto', accentColor: '#1877F2' }}
      />
      <span>{PLAYER_AGE_STATEMENT}</span>
    </label>
  );
}
