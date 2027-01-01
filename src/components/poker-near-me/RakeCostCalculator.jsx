import React, { useMemo, useState } from 'react';
import { calculateHourlyRakeCost } from '../../lib/poker-near-me/tournamentValue.mjs';

const STAKE_PRESETS = [
  { id: '1-2', label: '$1/$2 NLH', avgRake: 4.5, promo: 2, seatFee: 12 },
  { id: '1-3', label: '$1/$3 NLH', avgRake: 5, promo: 2, seatFee: 13 },
  { id: '2-5', label: '$2/$5 NLH', avgRake: 5, promo: 2, seatFee: 14 },
  { id: '5-10', label: '$5/$10 NLH', avgRake: 6, promo: 1, seatFee: 16 },
];

/**
 * Side-By-Side True Hourly Rake vs. Time-Charge Cost Calculator.
 * Helps players compare Texas flat seat-fee rooms against standard casino pot-rake rooms.
 */
export default function RakeCostCalculator() {
  const [stakeId, setStakeId] = useState('1-3');
  const [handsPerHour, setHandsPerHour] = useState(28);

  const preset = STAKE_PRESETS.find((p) => p.id === stakeId) || STAKE_PRESETS[1];
  const potRake = useMemo(
    () =>
      calculateHourlyRakeCost({
        model: 'pot_rake',
        handsPerHour,
        avgRakePerWonPot: preset.avgRake,
        promoDropPerPot: preset.promo,
      }),
    [handsPerHour, preset],
  );
  const timeCharge = useMemo(
    () =>
      calculateHourlyRakeCost({
        model: 'time_charge',
        handsPerHour,
        seatFeePerHour: preset.seatFee,
      }),
    [handsPerHour, preset],
  );

  const delta = Number((potRake.hourlyCost - timeCharge.hourlyCost).toFixed(2));
  const cheaperLabel = delta > 0
    ? `Time-Charge Saves ~$${Math.abs(delta).toFixed(2)}/Hr At ${handsPerHour} Hands/Hr`
    : delta < 0
      ? `Pot-Rake Saves ~$${Math.abs(delta).toFixed(2)}/Hr At ${handsPerHour} Hands/Hr`
      : 'Both Models Cost Roughly The Same Per Hour';

  return (
    <section
      aria-label="Effective Rake Versus Time Charge Calculator"
      data-testid="rake-cost-calculator"
      style={{
        margin: '18px 0',
        padding: '16px 18px',
        borderRadius: '14px',
        border: '1px solid rgba(56, 189, 248, 0.3)',
        background: 'rgba(15, 23, 42, 0.88)',
        color: '#f8fafc',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#ffffff' }}>
            True Hourly Cost: Pot-Rake Vs. Time-Charge
          </h3>
          <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#cbd5e1' }}>
            Compare Standard Casino Pot Rake Against Flat Hourly Seat-Fee Clubs
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {STAKE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={stakeId === p.id ? 'true' : 'false'}
              onClick={() => setStakeId(p.id)}
              style={{
                minHeight: '44px',
                padding: '0 12px',
                borderRadius: '8px',
                border: stakeId === p.id ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.3)',
                background: stakeId === p.id ? '#0369a1' : 'rgba(30, 41, 59, 0.8)',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {p.label}
            </button>
          ))}
          {[20, 28, 35].map((hph) => (
            <button
              key={hph}
              type="button"
              aria-pressed={handsPerHour === hph ? 'true' : 'false'}
              onClick={() => setHandsPerHour(hph)}
              style={{
                minHeight: '44px',
                padding: '0 12px',
                borderRadius: '8px',
                border: handsPerHour === hph ? '1px solid #78c2ff' : '1px solid rgba(148, 163, 184, 0.3)',
                background: handsPerHour === hph ? '#245780' : 'rgba(30, 41, 59, 0.8)',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {hph} Hands/Hr
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
        <div style={{ padding: '12px 14px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.72)', border: '1px solid rgba(56, 189, 248, 0.2)' }}>
          <div style={{ fontSize: '12px', fontWeight: 700, color: '#7dd3fc' }}>Pot-Rake Casino Model</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#ffffff', margin: '4px 0' }}>${potRake.hourlyCost.toFixed(2)}/Hr</div>
          <div style={{ fontSize: '12px', color: '#cbd5e1' }}>{potRake.summary} · ${potRake.costPer100Hands}/100 Hands</div>
        </div>
        <div style={{ padding: '12px 14px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.72)', border: '1px solid rgba(120, 194, 255, 0.25)' }}>
          <div style={{ fontSize: '12px', fontWeight: 700, color: '#a7d8ff' }}>Time-Charge Club Model</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#ffffff', margin: '4px 0' }}>${timeCharge.hourlyCost.toFixed(2)}/Hr</div>
          <div style={{ fontSize: '12px', color: '#cbd5e1' }}>{timeCharge.summary} · ${timeCharge.costPer100Hands}/100 Hands</div>
        </div>
      </div>
      <div style={{ marginTop: '10px', fontSize: '13px', fontWeight: 700, color: '#38bdf8' }}>
        {cheaperLabel}
      </div>
    </section>
  );
}
