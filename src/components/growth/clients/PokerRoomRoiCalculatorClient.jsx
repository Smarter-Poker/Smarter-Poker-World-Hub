import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';

const COMMANDER_FLAT_MONTHLY_USD = 299;
const COMMANDER_CHARITY_MONTHLY_USD = 199;

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export default function PokerRoomRoiCalculatorClient() {
  const router = useRouter();
  const [roomName, setRoomName] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [venueId, setVenueId] = useState('');
  const [outreachToken, setOutreachToken] = useState('');
  const [tierMode, setTierMode] = useState('club');

  const [tables, setTables] = useState(14);
  const [dailyTournaments, setDailyTournaments] = useState(2);
  const [legacyPerTableFee, setLegacyPerTableFee] = useState(85);
  const [legacyServerSupportMonthly, setLegacyServerSupportMonthly] = useState(180);

  useEffect(() => {
    if (!router.isReady) return;
    const qOrg = typeof router.query.org === 'string' ? router.query.org.trim() : '';
    const qCity = typeof router.query.city === 'string' ? router.query.city.trim() : '';
    const qState = typeof router.query.state === 'string' ? router.query.state.trim().toUpperCase() : '';
    const qVenueId =
      typeof router.query.venue_id === 'string'
        ? router.query.venue_id.trim()
        : typeof router.query.venueId === 'string'
          ? router.query.venueId.trim()
          : '';
    const qOutreach =
      typeof router.query.outreach === 'string' ? router.query.outreach.trim() : '';
    const qTier = typeof router.query.tier === 'string' ? router.query.tier.trim().toLowerCase() : '';

    if (qOrg) setRoomName((prev) => prev || qOrg.slice(0, 120));
    if (qCity) setCity((prev) => prev || qCity.slice(0, 80));
    if (/^[A-Z]{2}$/.test(qState)) setStateCode((prev) => prev || qState);
    if (/^\d+$/.test(qVenueId)) setVenueId((prev) => prev || qVenueId);
    if (/^ao_[a-f0-9]{16,64}$/i.test(qOutreach)) setOutreachToken((prev) => prev || qOutreach);
    if (qTier === 'charity' || qTier === 'club') setTierMode(qTier);

    if (router.query.tables !== undefined) {
      setTables(clampInt(router.query.tables, 1, 120, 14));
    }
    if (router.query.tournaments !== undefined) {
      setDailyTournaments(clampInt(router.query.tournaments, 0, 12, 2));
    }
    if (router.query.fee !== undefined) {
      setLegacyPerTableFee(clampInt(router.query.fee, 25, 250, 85));
    }
  }, [
    router.isReady,
    router.query.org,
    router.query.city,
    router.query.state,
    router.query.venue_id,
    router.query.venueId,
    router.query.outreach,
    router.query.tier,
    router.query.tables,
    router.query.tournaments,
    router.query.fee,
  ]);

  const metrics = useMemo(() => {
    const commanderMonthly =
      tierMode === 'charity' ? COMMANDER_CHARITY_MONTHLY_USD : COMMANDER_FLAT_MONTHLY_USD;
    const legacyTableMonthly = tables * legacyPerTableFee;
    const legacyTournamentModuleMonthly = dailyTournaments > 0 ? dailyTournaments * 35 : 0;
    const legacyTotalMonthly =
      legacyTableMonthly + legacyTournamentModuleMonthly + legacyServerSupportMonthly;

    const legacyAnnual = legacyTotalMonthly * 12;
    const commanderAnnual = commanderMonthly * 12;
    const monthlySavings = Math.max(0, legacyTotalMonthly - commanderMonthly);
    const annualSavings = Math.max(0, legacyAnnual - commanderAnnual);
    const threeYearSavings = annualSavings * 3;
    const deskHoursRecoveredMonthly = Math.round(tables * 1.5 + dailyTournaments * 12);

    return {
      commanderMonthly,
      commanderAnnual,
      legacyTableMonthly,
      legacyTournamentModuleMonthly,
      legacyTotalMonthly,
      legacyAnnual,
      monthlySavings,
      annualSavings,
      threeYearSavings,
      deskHoursRecoveredMonthly,
    };
  }, [tables, dailyTournaments, legacyPerTableFee, legacyServerSupportMonthly, tierMode]);

  const selfServeTrialHref = useMemo(() => {
    const params = new URLSearchParams();
    params.set('tier', tierMode === 'charity' ? 'charity' : 'club');
    params.set('tables', String(tables));
    if (venueId) params.set('venue_id', venueId);
    if (roomName.trim()) params.set('org', roomName.trim());
    if (city.trim()) params.set('city', city.trim());
    if (/^[A-Z]{2}$/.test(stateCode.trim())) params.set('state', stateCode.trim().toUpperCase());
    if (outreachToken) params.set('outreach', outreachToken);
    params.set('from', 'roi_calculator');
    return `/commander/register?${params.toString()}`;
  }, [tierMode, tables, venueId, roomName, city, stateCode, outreachToken]);

  const sampleFloorHref = useMemo(() => {
    const params = new URLSearchParams();
    params.set('tables', String(tables));
    if (venueId) params.set('venueId', venueId);
    if (roomName.trim()) params.set('org', roomName.trim());
    if (city.trim()) params.set('city', city.trim());
    if (/^[A-Z]{2}$/.test(stateCode.trim())) params.set('state', stateCode.trim().toUpperCase());
    if (outreachToken) params.set('outreach', outreachToken);
    return `/commander/demo?${params.toString()}`;
  }, [tables, venueId, roomName, city, stateCode, outreachToken]);

  const claimRoomHref = useMemo(() => {
    const params = new URLSearchParams();
    params.set('tables', String(tables));
    if (roomName.trim()) params.set('org', roomName.trim());
    if (city.trim()) params.set('city', city.trim());
    if (/^[A-Z]{2}$/.test(stateCode.trim())) params.set('state', stateCode.trim().toUpperCase());
    if (outreachToken) params.set('outreach', outreachToken);
    return `/start/poker-club?${params.toString()}`;
  }, [tables, roomName, city, stateCode, outreachToken]);

  return (
    <div
      data-testid="poker-room-roi-calculator"
      style={{
        background: '#060d1a',
        color: '#f8fafc',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
        padding: '22px 16px 36px',
      }}
    >
      <div style={{ maxWidth: '1080px', margin: '0 auto' }}>
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            paddingBottom: '18px',
            borderBottom: '1px solid rgba(148, 184, 224, 0.22)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <Link
              href="/start/poker-club"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '44px',
                color: '#38bdf8',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '14.5px',
              }}
            >
              {'<- Poker Room Directory & Claim'}
            </Link>
            <Link
              href="/club-commander"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '44px',
                color: '#cbd5e1',
                textDecoration: 'none',
                fontWeight: 700,
                fontSize: '13.5px',
              }}
            >
              Club Commander Overview
            </Link>
          </div>

          <div
            role="group"
            aria-label="Select Room Operating Tier"
            style={{
              display: 'inline-flex',
              borderRadius: '10px',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              background: '#081121',
              padding: '3px',
              gap: '4px',
            }}
          >
            {[
              { key: 'club', label: 'Commercial Club ($299 Flat)' },
              { key: 'charity', label: 'Charity Room ($199 Flat)' },
            ].map((opt) => {
              const active = tierMode === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setTierMode(opt.key)}
                  style={{
                    minHeight: '38px',
                    padding: '0 12px',
                    borderRadius: '8px',
                    border: 'none',
                    background: active ? '#0284c7' : 'transparent',
                    color: '#f8fafc',
                    fontSize: '12.5px',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </header>

        <section style={{ padding: '26px 0 20px' }}>
          <div
            style={{
              display: 'inline-block',
              padding: '5px 12px',
              borderRadius: '999px',
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.38)',
              color: '#10b981',
              fontSize: '12px',
              fontWeight: 800,
              textTransform: 'uppercase',
              marginBottom: '12px',
            }}
          >
            Per-Table Fee Replacement &amp; Cloud Floor Economics
          </div>

          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
            Poker Room Software ROI &amp; Per-Table Savings Calculator
          </h1>

          <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '820px' }}>
            Benchmark Legacy Per-Table Licensing, Tournament Clock Add-Ons, And On-Premise Server Maintenance Against Club Commander Flat-Rate Cloud Operations.
          </p>
        </section>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
            gap: '22px',
            alignItems: 'start',
          }}
        >
          {/* LEFT: SLIDERS & FLOOR CONFIGURATION */}
          <section
            aria-label="Floor Configuration Controls"
            style={{
              background: '#081121',
              border: '1px solid rgba(148, 184, 224, 0.28)',
              borderRadius: '16px',
              padding: '22px',
              display: 'grid',
              gap: '18px',
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
                <label htmlFor="roi-tables-slider" style={{ fontSize: '14px', fontWeight: 800, color: '#f8fafc' }}>
                  Active Poker Tables
                </label>
                <span data-testid="roi-tables-value" style={{ fontSize: '20px', fontWeight: 900, color: '#38bdf8' }}>
                  {`${tables} ${tables === 1 ? 'Table' : 'Tables'}`}
                </span>
              </div>
              <input
                id="roi-tables-slider"
                data-testid="roi-tables-slider"
                type="range"
                min={1}
                max={120}
                value={tables}
                onChange={(e) => setTables(clampInt(e.target.value, 1, 120, 14))}
                aria-label="Active Poker Tables"
                style={{ width: '100%', accentColor: '#38bdf8', cursor: 'pointer' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>
                <span>1 Table Boutique</span>
                <span>30 Table Card Club</span>
                <span>120 Table Casino</span>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
                <label htmlFor="roi-tournaments-slider" style={{ fontSize: '14px', fontWeight: 800, color: '#f8fafc' }}>
                  Daily Scheduled Tournaments
                </label>
                <span data-testid="roi-tournaments-value" style={{ fontSize: '20px', fontWeight: 900, color: '#38bdf8' }}>
                  {`${dailyTournaments} Per Day`}
                </span>
              </div>
              <input
                id="roi-tournaments-slider"
                data-testid="roi-tournaments-slider"
                type="range"
                min={0}
                max={12}
                value={dailyTournaments}
                onChange={(e) => setDailyTournaments(clampInt(e.target.value, 0, 12, 2))}
                aria-label="Daily Scheduled Tournaments"
                style={{ width: '100%', accentColor: '#38bdf8', cursor: 'pointer' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>
                <span>Cash Only (0)</span>
                <span>4 Daily Events</span>
                <span>12 Series Flights</span>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
                <label htmlFor="roi-legacy-fee-slider" style={{ fontSize: '14px', fontWeight: 800, color: '#f8fafc' }}>
                  Legacy Monthly Fee Per Table
                </label>
                <span data-testid="roi-legacy-fee-value" style={{ fontSize: '20px', fontWeight: 900, color: '#10b981' }}>
                  {`$${legacyPerTableFee} / Table`}
                </span>
              </div>
              <input
                id="roi-legacy-fee-slider"
                data-testid="roi-legacy-fee-slider"
                type="range"
                min={25}
                max={250}
                step={5}
                value={legacyPerTableFee}
                onChange={(e) => setLegacyPerTableFee(clampInt(e.target.value, 25, 250, 85))}
                aria-label="Legacy Monthly Fee Per Table"
                style={{ width: '100%', accentColor: '#10b981', cursor: 'pointer' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>
                <span>$25 Basic</span>
                <span>$85 Industry Avg</span>
                <span>$250 Enterprise</span>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
                <label htmlFor="roi-server-support-slider" style={{ fontSize: '14px', fontWeight: 800, color: '#f8fafc' }}>
                  Legacy Server &amp; Display Box Maintenance
                </label>
                <span style={{ fontSize: '17px', fontWeight: 800, color: '#cbd5e1' }}>
                  {`$${legacyServerSupportMonthly} / Mo`}
                </span>
              </div>
              <input
                id="roi-server-support-slider"
                type="range"
                min={0}
                max={600}
                step={20}
                value={legacyServerSupportMonthly}
                onChange={(e) => setLegacyServerSupportMonthly(clampInt(e.target.value, 0, 600, 180))}
                aria-label="Legacy Server And Display Box Maintenance"
                style={{ width: '100%', accentColor: '#0ea5e9', cursor: 'pointer' }}
              />
            </div>

            <div
              style={{
                borderTop: '1px solid rgba(148, 184, 224, 0.2)',
                paddingTop: '14px',
                display: 'grid',
                gap: '10px',
              }}
            >
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                Personalize Your Self-Serve Trial Or Sample Floor (Optional)
              </div>
              <input
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Enter Poker Room Or Social Club Name"
                aria-label="Poker Room Or Social Club Name"
                style={{
                  width: '100%',
                  minHeight: '44px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  background: '#060d1a',
                  color: '#f8fafc',
                  padding: '0 12px',
                  fontSize: '15px',
                  boxSizing: 'border-box',
                }}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '8px' }}>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City (Austin)"
                  aria-label="Room City"
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 184, 224, 0.28)',
                    background: '#060d1a',
                    color: '#f8fafc',
                    padding: '0 12px',
                    fontSize: '15px',
                    boxSizing: 'border-box',
                  }}
                />
                <input
                  type="text"
                  maxLength={2}
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                  placeholder="State"
                  aria-label="Room State"
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 184, 224, 0.28)',
                    background: '#060d1a',
                    color: '#f8fafc',
                    padding: '0 12px',
                    fontSize: '15px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>
          </section>

          {/* RIGHT: SAVINGS BREAKDOWN & 1-CLICK SELF-SERVE CTAS */}
          <section
            aria-label="Projected Annual Room Savings"
            style={{
              background: '#081121',
              border: '1.5px solid rgba(56, 189, 248, 0.45)',
              borderRadius: '16px',
              padding: '22px',
              display: 'grid',
              gap: '16px',
            }}
          >
            <div
              style={{
                background: 'linear-gradient(135deg, #0c192e 0%, #071b24 100%)',
                border: '1px solid rgba(16, 185, 129, 0.5)',
                borderRadius: '14px',
                padding: '18px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#10b981', textTransform: 'uppercase' }}>
                Projected Annual Room Software Savings
              </div>
              <div
                data-testid="roi-annual-savings-amount"
                style={{ fontSize: 'clamp(32px, 5vw, 44px)', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}
              >
                {`$${metrics.annualSavings.toLocaleString()} / Year`}
              </div>
              <div style={{ fontSize: '13.5px', color: '#cbd5e1', marginTop: '6px' }}>
                {`$${metrics.threeYearSavings.toLocaleString()} Saved Over 36 Months · Est. ${metrics.deskHoursRecoveredMonthly} Brush Desk Hours Recovered Monthly`}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div
                style={{
                  background: '#060d1a',
                  border: '1px solid rgba(148, 184, 224, 0.24)',
                  borderRadius: '12px',
                  padding: '14px',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#94a3b8' }}>
                  Legacy Seat &amp; Table Stack
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#cbd5e1', marginTop: '4px' }}>
                  {`$${metrics.legacyTotalMonthly.toLocaleString()} / Mo`}
                </div>
                <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>
                  {`$${metrics.legacyAnnual.toLocaleString()} Annual Spend`}
                </div>
              </div>

              <div
                style={{
                  background: '#0c192e',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  borderRadius: '12px',
                  padding: '14px',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8' }}>
                  Club Commander Flat Tier
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#10b981', marginTop: '4px' }}>
                  {`$${metrics.commanderMonthly.toLocaleString()} / Mo`}
                </div>
                <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '4px' }}>
                  Unlimited Tables &amp; Smart TVs
                </div>
              </div>
            </div>

            <div
              style={{
                background: '#060d1a',
                border: '1px solid rgba(148, 184, 224, 0.2)',
                borderRadius: '12px',
                padding: '14px',
                display: 'grid',
                gap: '8px',
                fontSize: '13px',
                color: '#cbd5e1',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{`Per-Table Licensing (${tables} x $${legacyPerTableFee})`}</span>
                <strong style={{ color: '#f8fafc' }}>{`$${metrics.legacyTableMonthly.toLocaleString()}/Mo`}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{`Daily Tournament Modules (${dailyTournaments}/Day)`}</span>
                <strong style={{ color: '#f8fafc' }}>{`$${metrics.legacyTournamentModuleMonthly.toLocaleString()}/Mo`}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>On-Premise Server &amp; Display Hardware Maintenance</span>
                <strong style={{ color: '#f8fafc' }}>{`$${legacyServerSupportMonthly.toLocaleString()}/Mo`}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid rgba(148, 184, 224, 0.18)', paddingTop: '8px' }}>
                <span style={{ color: '#10b981', fontWeight: 800 }}>Club Commander All-Inclusive Cloud Rate</span>
                <strong style={{ color: '#10b981' }}>{`$${metrics.commanderMonthly}/Mo Flat`}</strong>
              </div>
            </div>

            <div style={{ display: 'grid', gap: '10px' }}>
              <a
                href={selfServeTrialHref}
                data-testid="roi-launch-self-serve-trial-cta"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '50px',
                  padding: '0 18px',
                  borderRadius: '12px',
                  background: '#10b981',
                  color: '#060d1a',
                  fontWeight: 900,
                  fontSize: '15px',
                  textDecoration: 'none',
                  textAlign: 'center',
                }}
              >
                Launch Free 14-Day Self-Serve Trial
              </a>

              <a
                href={sampleFloorHref}
                data-testid="roi-test-live-sample-floor-cta"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '48px',
                  padding: '0 18px',
                  borderRadius: '12px',
                  border: '1px solid #38bdf8',
                  background: '#0c192e',
                  color: '#38bdf8',
                  fontWeight: 900,
                  fontSize: '14.5px',
                  textDecoration: 'none',
                  textAlign: 'center',
                }}
              >
                Test 24/7 Live Sample Floor
              </a>

              <Link
                href={claimRoomHref}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  background: 'transparent',
                  color: '#cbd5e1',
                  fontWeight: 700,
                  fontSize: '13.5px',
                  textDecoration: 'none',
                  textAlign: 'center',
                }}
              >
                Claim Listed Room &amp; Check Local Player Demand
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
