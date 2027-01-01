import React, { useMemo, useState } from 'react';

import { budgetEntries, festivalAmount as parseMoneyValue } from '../../lib/poker-near-me/festivalCosts.mjs';

const BUDGET_PRESETS = [1000, 2500, 5000, 10000];

function parseBuyInRange(rangeStr) {
  if (!rangeStr) return [];
  const matches = String(rangeStr).match(/\$?\d[\d,]*(?:\.\d+)?\s*[kKmM]?/g) || [];
  return matches.map(parseMoneyValue).filter((n) => n > 0).sort((a, b) => a - b);
}

export default function FestivalBudgetEstimator({ events = [], metadata = null, currency = 'USD', title = 'Festival Trip Budget Estimator' }) {
  const currencyCode = /^[A-Z]{3}$/.test(currency) ? currency : 'USD';
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: currencyCode, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format;
  const [buyinRoll, setBuyinRoll] = useState(2500);
  const [travelBudget, setTravelBudget] = useState(600);

  const [lodging, setLodging] = useState(0);
  const [extras, setExtras] = useState(0);
  const expenses = Number(travelBudget) + Number(lodging) + Number(extras);
  const stats = useMemo(() => {
    const priced = budgetEntries(events, buyinRoll, currencyCode);
    if (Array.isArray(events) && events.length) {
      return {
        ...priced, mode: 'events', totalGtd: priced.highestGtd,
        totalTripCost: priced.totalBuyins + expenses, stopsCount: 0,
      };
    }

    if (!metadata || typeof metadata !== 'object') {
      return { mode: 'none', totalPriced: 0, playableCount: 0, totalBuyins: 0, totalGtd: 0, totalTripCost: expenses, mainCovered: null, stopsCount: 0 };
    }

    const rangeVals = parseBuyInRange(metadata.buyInRange);
    const minBuyin = parseMoneyValue(metadata.buyinMin) || rangeVals[0] || 0;
    const mainBuyin = parseMoneyValue(metadata.mainEventBuyin);
    const totalGtd = parseMoneyValue(metadata.totalGuaranteed);
    const stopsCount = Array.isArray(metadata.stops) ? metadata.stops.length : Number(metadata.stopsCount || 0);
    const eventCount = Number(metadata.eventCount || 0);
    const unitBuyin = minBuyin || mainBuyin || 0;
    const playableEst = unitBuyin > 0 ? Math.floor(Number(buyinRoll) * 100 / Math.round(unitBuyin * 100)) : 0;
    const cappedPlayable = eventCount > 0 ? Math.min(playableEst, eventCount) : playableEst;
    const estBuyins = unitBuyin > 0 ? cappedPlayable * Math.round(unitBuyin * 100) / 100 : 0;

    return {
      mode: (unitBuyin > 0 || stopsCount > 0 || totalGtd > 0 || eventCount > 0) ? 'metadata' : 'none',
      totalPriced: eventCount || stopsCount,
      playableCount: cappedPlayable,
      totalBuyins: estBuyins,
      totalGtd,
      totalTripCost: estBuyins + expenses,
      mainCovered: mainBuyin > 0 ? buyinRoll >= mainBuyin : null,
      mainBuyin,
      minBuyin,
      stopsCount,
    };
  }, [events, metadata, buyinRoll, expenses, currencyCode]);

  if (stats.mode === 'none') return null;

  return (
    <section
      aria-label="Festival Trip Budget Estimator"
      data-testid="festival-budget-estimator"
      style={{
        margin: '16px 0',
        padding: '14px 16px',
        borderRadius: '12px',
        border: '1px solid rgba(56, 189, 248, 0.3)',
        background: 'linear-gradient(145deg,#172e48,#081423 70%)', boxShadow: 'inset 0 1px 0 #ffffff20,0 10px 24px #0004',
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
              {money(amt)} Roll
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
                border: travelBudget === tr ? '1px solid #7dd3fc' : '1px solid rgba(148, 163, 184, 0.3)',
                background: travelBudget === tr ? '#063a5f' : 'rgba(30, 41, 59, 0.85)',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {tr === 0 ? 'Local trip' : `+${money(tr)} Travel`}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(125px,1fr))', gap: 10, marginBottom: 12 }}>
        {[['Entry limit', buyinRoll, setBuyinRoll], ['Travel', travelBudget, setTravelBudget],
          ['Lodging', lodging, setLodging], ['Other costs', extras, setExtras]].map(([label, value, update]) => (
          <label key={label} style={{ color: '#bfdbfe', fontSize: 13 }}>
            {label} ({currencyCode})
            <input inputMode="numeric" value={value} onChange={e => {
              if (/^\d{0,7}$/.test(e.target.value)) update(e.target.value === '' ? '' : Number(e.target.value));
            }} onBlur={() => { if (value === '') update(0); }}
              style={{ display: 'block', width: '100%', boxSizing: 'border-box', minHeight: 44, marginTop: 4,
                fontSize: 16, background: '#050f20', color: '#fff', borderRadius: 9, padding: 10, border: '1px solid #365376' }} />
          </label>
        ))}
      </div>
      <p aria-live="polite" style={{ fontSize: 13, color: '#c6e3ff' }}>
        {stats.mode === 'events' ? 'Lowest priced entries in this currency first. Check flight times for conflicts.' : 'Estimate based on published prices. Check the event schedule before booking.'}
        {' '}Estimated Entries {money(stats.totalBuyins)} · Other Expenses {money(expenses)}
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px' }}>
        <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.72)' }}>
          <div style={{ fontSize: '12px', color: '#94a3b8' }}>
            {stats.mode === 'events' ? 'Events In Budget' : stats.mainBuyin > 0 ? 'Main Event Fit' : 'Est. Entries In Roll'}
          </div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#38bdf8' }}>
            {stats.mode === 'events'
              ? `${stats.playableCount} Of ${stats.totalPriced}`
              : stats.mainBuyin > 0
                ? (stats.mainCovered ? `Covers ${money(stats.mainBuyin)} Main` : `${stats.playableCount} Side Entries`)
                : `${stats.playableCount} Entries`}
          </div>
        </div>
        <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.72)' }}>
          <div style={{ fontSize: '12px', color: '#94a3b8' }}>
            {stats.totalGtd > 0 ? (stats.mode === 'events' ? 'Largest Selected Guarantee' : 'Published Guarantee') : stats.stopsCount > 0 ? 'Published Tour Stops' : 'Guarantee'}
          </div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#7dd3fc' }}>
            {stats.totalGtd > 0
              ? `${money(stats.totalGtd)}`
              : stats.stopsCount > 0
                ? `${stats.stopsCount} Stops`
                : 'Unconfirmed'}
          </div>
        </div>
        <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.72)' }}>
          <div style={{ fontSize: '12px', color: '#94a3b8' }}>Est. Total Trip Outlay</div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#ffffff' }}>
            {money(stats.totalTripCost)}
          </div>
        </div>
        <div
          data-testid="festival-breakeven-guidance"
          style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.72)' }}
        >
          <div style={{ fontSize: '12px', color: '#94a3b8' }}>Break-Even &amp; Risk Profile</div>
          <div style={{ fontSize: '15px', fontWeight: 800, color: '#7dd3fc' }}>
            {stats.totalTripCost > 0
              ? `${money(stats.totalTripCost)} Cash To Break Even`
              : 'No costs selected'}
          </div>
          <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
            {stats.playableCount ? 'Reentries and unlisted fees can increase this estimate.' : 'No priced entries included. Only expenses are counted.'}
          </div>
        </div>
      </div>
    </section>
  );
}
