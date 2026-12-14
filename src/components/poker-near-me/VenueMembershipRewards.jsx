import React, { useEffect, useState } from 'react';
import { fetchVenueOfferings } from '../../lib/poker-near-me/venueOfferings.mjs';

/**
 * Club detail: the room's published Club Commander Membership Plans and Earned
 * Rewards ladder. Renders nothing unless the room opted in to publishing.
 */

const FRAME = {
  margin: '14px 0',
  padding: '14px',
  borderRadius: '12px',
  border: '1px solid rgba(148, 163, 184, 0.35)',
  background: 'linear-gradient(180deg, rgba(10, 16, 28, 0.96), rgba(4, 8, 16, 0.98))',
  color: '#F2F7FF',
};

const HEADING = {
  margin: 0,
  fontSize: '15px',
  fontWeight: 800,
  letterSpacing: '0.02em',
  color: '#F2F7FF',
};

const SUB = {
  margin: '12px 0 8px',
  fontSize: '12px',
  fontWeight: 700,
  letterSpacing: '0.02em',
  color: '#94A3B8',
};

function PlanCard({ plan }) {
  return (
    <li
      data-testid="venue-membership-plan"
      style={{
        listStyle: 'none',
        padding: '12px',
        borderRadius: '10px',
        border: `1px solid ${plan.color}`,
        background: 'rgba(15, 23, 42, 0.85)',
      }}
    >
      <div style={{ fontSize: '14px', fontWeight: 800, color: '#F2F7FF' }}>{plan.name}</div>
      {plan.price && (
        <div style={{ marginTop: '4px', fontSize: '18px', fontWeight: 900, color: '#5EEAD4' }}>{plan.price}</div>
      )}
      {plan.description && (
        <div style={{ marginTop: '6px', fontSize: '12px', color: '#CBD5E1', lineHeight: 1.35 }}>{plan.description}</div>
      )}
      {plan.perks.length > 0 && (
        <ul style={{ margin: '8px 0 0', padding: 0, display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {plan.perks.map((perk) => (
            <li
              key={perk}
              style={{
                listStyle: 'none',
                fontSize: '12px',
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: '999px',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#E0F2FE',
              }}
            >
              {perk}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function RewardsLadder({ rewards }) {
  const earn = [
    rewards.pointsPerHour > 0 ? `${rewards.pointsPerHour} Points / Hour` : '',
    rewards.pointsPerTournament > 0 ? `${rewards.pointsPerTournament} Points / Tournament` : '',
    rewards.cadence,
  ].filter(Boolean);
  return (
    <div data-testid="venue-rewards-ladder">
      <h3 style={SUB}>{rewards.name}</h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
        {earn.map((t) => (
          <span key={t} style={{ fontSize: '12px', fontWeight: 700, color: '#CBD5E1' }}>{t}</span>
        ))}
        {rewards.promo && (
          <span
            data-testid="venue-rewards-promo"
            style={{ fontSize: '12px', fontWeight: 800, color: '#04101E', background: '#5EEAD4', padding: '2px 8px', borderRadius: '999px' }}
          >
            {rewards.promo}
          </span>
        )}
      </div>
      <ol style={{ margin: 0, padding: 0 }}>
        {rewards.tiers.map((t) => (
          <li
            key={t.key || t.label}
            data-testid="venue-rewards-tier"
            style={{
              listStyle: 'none',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              minHeight: '44px',
              padding: '8px 10px',
              borderTop: '1px solid rgba(148, 163, 184, 0.18)',
            }}
          >
            <span aria-hidden="true" style={{ width: '10px', height: '10px', borderRadius: '50%', background: t.color, flex: '0 0 auto' }} />
            <span style={{ fontSize: '13px', fontWeight: 800, minWidth: '84px' }}>{t.label}</span>
            <span style={{ fontSize: '12px', color: '#94A3B8', minWidth: '72px' }}>
              {t.points > 0 ? `${t.points.toLocaleString('en-US')} Pts` : 'Start'}
            </span>
            {t.perk && <span style={{ fontSize: '12px', color: '#E2E8F0', flex: 1 }}>{t.perk}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function VenueMembershipRewards({ venueId, enabled = true }) {
  const [receipt, setReceipt] = useState(null);
  const scope = enabled ? String(venueId ?? '') : '';

  useEffect(() => {
    let alive = true;
    if (!/^[1-9]\d{0,15}$/.test(scope)) return undefined;
    fetchVenueOfferings(scope).then((offerings) => {
      if (alive) setReceipt({ scope, offerings });
    });
    return () => {
      alive = false;
    };
  }, [scope]);

  const offerings = scope && receipt?.scope === scope ? receipt.offerings : null;
  if (!offerings) return null;
  const { plans, rewards } = offerings;

  return (
    <section data-testid="venue-membership-rewards" aria-labelledby="venue-membership-rewards-title" style={FRAME}>
      <h2 id="venue-membership-rewards-title" style={HEADING}>
        {plans.length && rewards ? 'Memberships & Rewards' : plans.length ? 'Membership Plans' : 'Player Rewards'}
      </h2>
      {plans.length > 0 && (
        <>
          <h3 style={SUB}>Membership Plans</h3>
          <ul
            style={{
              margin: 0,
              padding: 0,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
              gap: '10px',
            }}
          >
            {plans.map((p) => <PlanCard key={p.key || p.name} plan={p} />)}
          </ul>
        </>
      )}
      {rewards && (
        <>
          <RewardsLadder rewards={rewards} />
          <a
            href={`/commander/rewards/${encodeURIComponent(scope)}`}
            data-testid="check-my-rewards-cta"
            style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', marginTop: '10px', color: '#E0F2FE', fontWeight: 700 }}
          >
            Check My Rewards
          </a>
        </>
      )}
    </section>
  );
}
