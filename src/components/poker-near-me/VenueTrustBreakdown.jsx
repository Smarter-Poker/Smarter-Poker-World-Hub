import React from 'react';
import { extractVenueAmenities } from '../../lib/poker-near-me/tournamentValue.mjs';

/**
 * Transparent Trust & Freshness Provenance Breakdown for Poker Near Me room pages.
 * Explains strictly from verified real venue fields why a listing is trusted:
 * schedule freshness, verified check-in reviews, live source connectivity,
 * operating hours, and active room promotions. Never invents data.
 */
export default function VenueTrustBreakdown({
  venue,
  promotions = [],
  totalReviews = 0,
  avgRating = 0,
}) {
  if (!venue) return null;

  const freshness = venue.schedule_freshness || null;
  const amenities = extractVenueAmenities(venue);
  const promoCount = Array.isArray(promotions) ? promotions.length : 0;
  const reviewCount = Number(totalReviews) || 0;
  const ratingVal = Number(avgRating) || 0;
  const trustScore = Number(venue.trust_score);

  const items = [];
  if (freshness?.status === 'current') {
    items.push({ id: 'freshness', label: 'Schedule Status', value: 'Verified Current', tone: 'good' });
  } else if (freshness?.status === 'aging') {
    items.push({ id: 'freshness', label: 'Schedule Status', value: 'Recently Checked', tone: 'neutral' });
  } else if (freshness?.status === 'stale') {
    items.push({ id: 'freshness', label: 'Schedule Status', value: 'Call Room To Confirm', tone: 'warn' });
  }

  if (Number.isFinite(trustScore) && trustScore > 0) {
    items.push({ id: 'trust', label: 'Directory Trust', value: `${trustScore.toFixed(1)} / 5.0`, tone: trustScore >= 4.2 ? 'good' : 'neutral' });
  }

  if (reviewCount > 0) {
    items.push({
      id: 'reviews',
      label: 'Player Reviews',
      value: `${ratingVal > 0 ? `${ratingVal.toFixed(1)}★ · ` : ''}${reviewCount} ${reviewCount === 1 ? 'Review' : 'Reviews'}`,
      tone: 'neutral',
    });
  }

  if (venue.commander_enabled) {
    items.push({ id: 'source', label: 'Live Feed', value: 'Club Commander Live', tone: 'good' });
  } else if (venue.bravo_slug || venue.pokeratlas_slug) {
    items.push({ id: 'source', label: 'Directory Feed', value: 'Multi-Source Verified', tone: 'neutral' });
  }

  if (promoCount > 0) {
    items.push({
      id: 'promos',
      label: 'Active Promotions',
      value: `${promoCount} ${promoCount === 1 ? 'Live Promo' : 'Live Promos'}`,
      tone: 'good',
    });
  }

  const timeRake = amenities.find((a) => a.id === 'time_rake');
  if (timeRake) {
    items.push({ id: 'rake', label: 'Fee Structure', value: timeRake.label, tone: 'neutral' });
  }

  if (items.length === 0) return null;

  return (
    <section
      className="pnm-trust-card"
      aria-label="Room Verification And Provenance"
      data-testid="pnm-venue-trust-breakdown"
    >
      <div className="pnm-trust-head">
        <h3 className="pnm-trust-title">Room Verification &amp; Provenance</h3>
      </div>
      <div className="pnm-trust-grid">
        {items.map((item) => (
          <div key={item.id} className={`pnm-trust-cell pnm-trust-cell--${item.tone}`}>
            <span className="pnm-trust-label">{item.label}</span>
            <span className="pnm-trust-value">{item.value}</span>
          </div>
        ))}
      </div>

      <style jsx>{`
        .pnm-trust-card {
          margin: 14px 0;
          padding: 14px;
          border-radius: 12px;
          background: rgba(11, 28, 44, 0.85);
          border: 1px solid rgba(56, 189, 248, 0.24);
        }
        .pnm-trust-head {
          margin-bottom: 10px;
        }
        .pnm-trust-title {
          margin: 0;
          font-size: 14px;
          font-weight: 700;
          color: #f8fafc;
        }
        .pnm-trust-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
          gap: 8px;
        }
        .pnm-trust-cell {
          padding: 8px 10px;
          border-radius: 8px;
          background: rgba(15, 23, 42, 0.9);
          border: 1px solid rgba(148, 163, 184, 0.22);
          display: flex;
          flex-direction: column;
          gap: 3px;
        }
        .pnm-trust-cell--good {
          border-color: rgba(16, 185, 129, 0.4);
          background: rgba(16, 185, 129, 0.08);
        }
        .pnm-trust-cell--warn {
          border-color: rgba(248, 113, 113, 0.45);
          background: rgba(127, 29, 29, 0.2);
        }
        .pnm-trust-label {
          font-size: 12px;
          color: #94a3b8;
          font-weight: 600;
        }
        .pnm-trust-value {
          font-size: 13px;
          color: #f8fafc;
          font-weight: 700;
        }
      `}</style>
    </section>
  );
}
