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

function parseMoneyValue(raw) {
  if (raw == null) return 0;
  const str = String(raw).replace(/[$,\s]/g, '').toLowerCase();
  const kMatch = str.match(/^(\d+(?:\.\d+)?)k$/);
  if (kMatch) return Math.round(Number(kMatch[1]) * 1000);
  const mMatch = str.match(/^(\d+(?:\.\d+)?)m$/);
  if (mMatch) return Math.round(Number(mMatch[1]) * 1000000);
  const n = Number(str.replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function parseBuyInRange(rangeStr) {
  if (!rangeStr) return [];
  const matches = String(rangeStr).match(/\$?\d[\d,]*(?:\.\d+)?\s*[kKmM]?/g) || [];
  return matches.map(parseMoneyValue).filter((n) => n > 0).sort((a, b) => a - b);
}

/**
 * Interactive Festival Trip Budget & Event-Count Estimator.
 * Lets players pick a buy-in roll and see how many published series/tour events fit
 * plus the combined guaranteed prize pool across those events.
 * Supports both per-event schedules and tour/series metadata fallbacks.
 */
export default function FestivalBudgetEstimator({ events = [], metadata = null, title = 'Festival Trip Budget Estimator' }) {
  const [buyinRoll, setBuyinRoll] = useState(2500);
  const [travelBudget, setTravelBudget] = useState(600);

  const stats = useMemo(() => {
    const priced = (Array.isArray(events) ? events : [])
      .map((e) => ({ ev: e, buyin: parseBuyIn(e), gtd: parseGtd(e) }))
      .filter((x) => x.buyin > 0)
      .sort((a, b) => a.buyin - b.buyin);

    if (priced.length > 0) {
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
        mode: 'events',
        totalPriced: priced.length,
        playableCount: count,
        totalBuyins,
        totalGtd,
        totalTripCost: totalBuyins + travelBudget,
        mainCovered: null,
        stopsCount: 0,
      };
    }

    if (!metadata || typeof metadata !== 'object') {
      return { mode: 'none', totalPriced: 0, playableCount: 0, totalBuyins: 0, totalGtd: 0, totalTripCost: travelBudget, mainCovered: null, stopsCount: 0 };
    }

    const rangeVals = parseBuyInRange(metadata.buyInRange);
    const minBuyin = parseMoneyValue(metadata.buyinMin) || rangeVals[0] || 0;
    const mainBuyin = parseMoneyValue(metadata.mainEventBuyin) || parseMoneyValue(metadata.buyinMax) || rangeVals[rangeVals.length - 1] || 0;
    const totalGtd = parseMoneyValue(metadata.totalGuaranteed);
    const stopsCount = Array.isArray(metadata.stops) ? metadata.stops.length : Number(metadata.stopsCount || 0);
    const eventCount = Number(metadata.eventCount || 0);
    const unitBuyin = minBuyin || mainBuyin || 0;
    const playableEst = unitBuyin > 0 ? Math.floor(buyinRoll / unitBuyin) : 0;
    const cappedPlayable = eventCount > 0 ? Math.min(playableEst, eventCount) : playableEst;
    const estBuyins = unitBuyin > 0 ? cappedPlayable * unitBuyin : 0;

    return {
      mode: (unitBuyin > 0 || stopsCount > 0 || totalGtd > 0 || eventCount > 0) ? 'metadata' : 'none',
      totalPriced: eventCount || stopsCount,
      playableCount: cappedPlayable,
      totalBuyins: estBuyins,
      totalGtd,
      totalTripCost: (estBuyins || buyinRoll) + travelBudget,
      mainCovered: mainBuyin > 0 ? buyinRoll >= mainBuyin : null,
      mainBuyin,
      minBuyin,
      stopsCount,
    };
  }, [events, metadata, buyinRoll, travelBudget]);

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
          <div style={{ fontSize: '12px', color: '#94a3b8' }}>
            {stats.mode === 'events' ? 'Events In Budget' : stats.mainBuyin > 0 ? 'Main Event Fit' : 'Est. Entries In Roll'}
          </div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#38bdf8' }}>
            {stats.mode === 'events'
              ? `${stats.playableCount} Of ${stats.totalPriced}`
              : stats.mainBuyin > 0
                ? (stats.mainCovered ? `Covers $${stats.mainBuyin.toLocaleString()} Main` : `${stats.playableCount} Side Entries`)
                : `${stats.playableCount} Entries`}
          </div>
        </div>
        <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.72)' }}>
          <div style={{ fontSize: '12px', color: '#94a3b8' }}>
            {stats.totalGtd > 0 ? 'Combined Guarantees' : stats.stopsCount > 0 ? 'Published Tour Stops' : 'Combined Guarantees'}
          </div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#34d399' }}>
            {stats.totalGtd > 0
              ? `$${stats.totalGtd.toLocaleString()}`
              : stats.stopsCount > 0
                ? `${stats.stopsCount} Stops`
                : 'Published At Floor'}
          </div>
        </div>
        <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.72)' }}>
          <div style={{ fontSize: '12px', color: '#94a3b8' }}>Est. Total Trip Outlay</div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#ffffff' }}>
            ${stats.totalTripCost.toLocaleString()}
          </div>
        </div>
        <div
          data-testid="festival-breakeven-guidance"
          style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.72)' }}
        >
          <div style={{ fontSize: '12px', color: '#94a3b8' }}>Break-Even &amp; Risk Profile</div>
          <div style={{ fontSize: '15px', fontWeight: 800, color: '#7dd3fc' }}>
            {stats.totalTripCost > 0
              ? `$${stats.totalTripCost.toLocaleString()} Cash To Break Even`
              : 'Local Grinder Session'}
          </div>
          <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
            {buyinRoll >= 5000 ? 'Conservative Multi-Bullet Roll' : buyinRoll >= 2500 ? 'Balanced Weekend Stop Roll' : 'Shot-Taking Single-Bullet Roll'}
          </div>
        </div>
      </div>
    </section>
  );
}
