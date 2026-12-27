import { useEffect, useState } from 'react';
import { getAuthUser, getFreshAccessToken } from '../../lib/authUtils';

const cardStyle = {
  display: 'grid',
  gap: 8,
  width: '100%',
  padding: 16,
  borderRadius: 8,
  border: '1px solid rgba(134, 218, 255, 0.45)',
  background: 'rgba(8, 20, 40, 0.88)',
  color: '#f2f7ff',
  textAlign: 'left',
  cursor: 'pointer',
  minHeight: 88,
};

export default function FeaturedSurveyCard() {
  const [offer, setOffer] = useState(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!getAuthUser()) return;
      let token = null;
      try {
        token = await getFreshAccessToken();
      } catch {
        token = null;
      }
      if (!token) return;
      try {
        const response = await fetch('/api/player-survey/status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const payload = await response.json();
        if (cancelled) return;
        if (payload?.rewarded || !payload?.featured) {
          setHidden(true);
          setOffer(null);
          return;
        }
        setOffer(payload.featured);
      } catch {
        if (!cancelled) setOffer(null);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (hidden || !offer) return null;

  return (
    <button
      type="button"
      data-featured-micro-task="player-survey"
      style={cardStyle}
      onClick={() => {
        window.location.assign('/hub/player-survey');
      }}
    >
      <span style={{ color: '#86daff', fontSize: 12, letterSpacing: '0.04em' }}>Featured Micro Task</span>
      <strong style={{ fontSize: 18 }}>{offer.title}</strong>
      <span style={{ color: '#bdd0e2' }}>{offer.description}</span>
      <span style={{ color: '#86daff', fontVariantNumeric: 'tabular-nums' }}>
        {offer.payoutDiamonds} Diamonds · {offer.estimatedMinutes} Min
      </span>
    </button>
  );
}
