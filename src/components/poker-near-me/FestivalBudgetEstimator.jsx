import React, { useMemo, useState } from 'react';

const BUDGET_PRESETS = [1000, 2500, 5000, 10000];

function parseBuyIn(ev) {
  const raw = ev?.buy_in ?? ev?.buyin ?? ev?.main_event_buyin ?? 0;
  const n = Number(String(raw).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function parseGtd(ev) {
  const raw = ev?.guarantee ?? ev?.guaranteed ?? ev?.main_event_guaranteed ?? 0;
  const n = Number(String(raw).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Interactive Festival Trip Budget & Event-Count Estimator.
 * Lets players pick a buy-in roll and see how many published series/tour events fit
 * plus the combined guaranteed prize pool across those events.
 */
export default function FestivalBudgetEstimator({ events = [], title = 'Festival Trip Budget Estimator' }) {
  const [buyinRoll, setBuyinRoll] = useState(2500);
  const [travelBudget, setTravelBudget] = useState(600);

  const stats = useMemo(() => {
    const priced = (Array.isArray(events) ? events : [])
      .map((e) => ({ ev: e, buyin: parseBuyIn(e), gtd: parseGtd(e) }))
      .filter((x) => x.buyin > 0)
      .sort((a, b) => a.buyin - b.buyin);

    let remaining = buyinRoll;
    let count = 0;
    let totalBuyins = 0;
    let totalGtd = 0;

    for (const item of priced) {
      if (item.buyin <= remaining) {
        remaining -= item.buyin;
        count += 1;
        totalBuyins += item.buyin;
        totalGtd += item.gtd;
      }
    }

    return {
      totalPriced: priced.length,
      playableCount: count,
      totalBuyins,
      totalGtd,
      totalTripCost: totalBuyins + travelBudget,
    };
  }, [events, buyinRoll, travelBudget]);

  if (!Array.isArray(events) || events.length === 0) return null;

  return (
    <section
      aria-label="Festival Trip Budget Estimator"
      data-testid="festival-budget-estimator"
      style={{
        margin: '16px 0',
        padding: '14px 16px',
        borderRadius: '12px',
        border: '1px solid rgba(56, 189, 248, 0.3)',
        background: 'rgba(15, 23, 42, 0.88)',
        color: '#f8fafc',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#ffffff' }}>{title}</h3>
          <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#cbd5e1' }}>
            Pick Your Tournament Buy-In Roll &amp; Travel Estimate To Plan Your Stop
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {BUDGET_PRESETS.map((amt) => (
            <button
              key={amt}
              type="button"
              aria-pressed={buyinRoll === amt ? 'true' : 'false'}
              onClick={() => setBuyinRoll(amt)}
              style={{
                minHeight: '44px',
                padding: '0 12px',
                borderRadius: '8px',
                border: buyinRoll === amt ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.3)',
                background: buyinRoll === amt ? '#0369a1' : 'rgba(30, 41, 59, 0.85)',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ${amt.toLocaleString()} Roll
            </button>
          ))}
          {[0, 600, 1500].map((tr) => (
            <button
              key={tr}
              type="button"
              aria-pressed={travelBudget === tr ? 'true' : 'false'}
              onClick={() => setTravelBudget(tr)}
              style={{
                minHeight: '44px',
                padding: '0 12px',
                borderRadius: '8px',
                border: travelBudget === tr ? '1px solid #34d399' : '1px solid rgba(148, 163, 184, 0.3)',
                background: travelBudget === tr ? '#065f46' : 'rgba(30, 41, 59, 0.85)',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {tr === 0 ? 'Local ($0 Travel)' : `+$${tr.toLocaleString()} Travel`}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px' }}>
        <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.72)' }}>
          <div style={{ fontSize: '12px', color: '#94a3b8' }}>Events In Budget</div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#38bdf8' }}>
            {stats.playableCount} Of {stats.totalPriced}
          </div>
        </div>
        <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.72)' }}>
          <div style={{ fontSize: '12px', color: '#94a3b8' }}>Combined Guarantees</div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#34d399' }}>
            {stats.totalGtd > 0 ? `$${stats.totalGtd.toLocaleString()}` : 'Published At Floor'}
          </div>
        </div>
        <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.72)' }}>
          <div style={{ fontSize: '12px', color: '#94a3b8' }}>Est. Total Trip Outlay</div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#ffffff' }}>
            ${stats.totalTripCost.toLocaleString()}
          </div>
        </div>
      </div>
    </section>
  );
}
