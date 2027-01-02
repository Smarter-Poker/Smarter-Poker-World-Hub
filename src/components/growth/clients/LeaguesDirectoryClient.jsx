import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { STATE_CHARITY_GUIDES } from '../../../lib/growth/stateCharityGuides.mjs';
import { inferVerticalFromTableCode } from '../../../lib/growth/pokerLeadEngine.mjs';

const VERTICAL_FILTER_TABS = [
  { id: 'all', label: 'All Leagues' },
  { id: 'bar_leagues', label: 'Bar & Pub Leagues' },
  { id: 'college_corporate', label: 'Campus & Corporate' },
  { id: 'creators', label: 'Creator Viewer Leagues' },
];

const QUICK_STATE_CODES = ['TX', 'FL', 'CA', 'NV', 'IL', 'MI', 'NY', 'OH', 'PA'];

function classifyLeagueVertical(row) {
  const code = String(row?.table_code || '').trim().toUpperCase();
  const inferred = inferVerticalFromTableCode(code, row?.vertical || 'bar_leagues');
  if (inferred === 'creators' || code.startsWith('CR-')) return 'creators';
  if (inferred === 'college_corporate' || code.startsWith('CC-')) return 'college_corporate';
  return 'bar_leagues';
}

function formatLeagueCategoryBadge(cat) {
  if (cat === 'creators') return 'Creator Viewer League';
  if (cat === 'college_corporate') return 'Campus & Corporate League';
  return 'No-Cost Bar & Pub League';
}

export default function LeaguesDirectoryClient({
  initialLeagues = [],
  initialStateFilter = '',
}) {
  const router = useRouter();
  const [selectedState, setSelectedState] = useState(initialStateFilter || '');
  const [verticalTab, setVerticalTab] = useState('all');
  const [selectedCircuit, setSelectedCircuit] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [demandCity, setDemandCity] = useState('');
  const [demandState, setDemandState] = useState(initialStateFilter || '');
  const [demandContact, setDemandContact] = useState('');
  const [demandSubmitting, setDemandSubmitting] = useState(false);
  const [demandError, setDemandError] = useState('');
  const [demandResult, setDemandResult] = useState(null);

  const [flywheelEmail, setFlywheelEmail] = useState('');
  const [flywheelLocation, setFlywheelLocation] = useState(() =>
    String(initialStateFilter || '').trim().toUpperCase().slice(0, 2)
  );
  const [flywheelLocationTouched, setFlywheelLocationTouched] = useState(false);
  const [flywheelSubmitting, setFlywheelSubmitting] = useState(false);
  const [flywheelError, setFlywheelError] = useState('');
  const [flywheelCaptured, setFlywheelCaptured] = useState(false);

  const handleSubmitPlayerFlywheel = async (e) => {
    e.preventDefault();
    const cleanEmail = flywheelEmail.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setFlywheelError('Enter A Valid Email Address To Get Local Game Alerts & Warmup Tables.');
      return;
    }
    const rawLoc = flywheelLocation.trim();
    let parsedCity;
    let parsedState = selectedState ? selectedState.trim().toUpperCase().slice(0, 2) : undefined;
    if (rawLoc) {
      const upperLoc = rawLoc.toUpperCase();
      const exactCode = STATE_CHARITY_GUIDES.find((g) => g.code === upperLoc);
      const exactName = STATE_CHARITY_GUIDES.find(
        (g) => g.name.toLowerCase() === rawLoc.toLowerCase()
      );
      if (exactCode) {
        parsedState = exactCode.code;
      } else if (exactName) {
        parsedState = exactName.code;
      } else if (rawLoc.includes(',')) {
        const [cPart, sPart] = rawLoc.split(',');
        if (cPart && cPart.trim()) parsedCity = cPart.trim();
        const stCand = (sPart || '').trim().toUpperCase().slice(0, 2);
        if (stCand) parsedState = stCand;
      } else {
        const trailingSt = /^(.+?)\s+([A-Za-z]{2})$/.exec(rawLoc);
        if (
          trailingSt &&
          STATE_CHARITY_GUIDES.some((g) => g.code === trailingSt[2].toUpperCase())
        ) {
          parsedCity = trailingSt[1].trim();
          parsedState = trailingSt[2].toUpperCase();
        } else {
          parsedCity = rawLoc;
        }
      }
    }

    setFlywheelSubmitting(true);
    setFlywheelError('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vertical: 'online_players',
          roleType: 'online_player',
          email: cleanEmail,
          state: parsedState || undefined,
          city: parsedCity || undefined,
          onlineOptIn: true,
          utmSource: 'public_directory_flywheel',
          utmMedium: 'directory_banner',
          utmCampaign: 'charity_or_leagues_directory',
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setFlywheelError(body?.error || 'Could Not Save Local Game Alert Subscription.');
        return;
      }
      setFlywheelCaptured(true);
    } catch {
      setFlywheelError('Network Error Saving Local Game Alert Subscription.');
    } finally {
      setFlywheelSubmitting(false);
    }
  };

  const handleSubmitCityDemand = async (e) => {
    e.preventDefault();
    const cleanCity = demandCity.trim();
    const cleanState = demandState.trim().toUpperCase().slice(0, 2);
    const trimmedContact = demandContact.trim();
    if (!cleanCity) {
      setDemandError('Enter Your City To Request Local League Alerts.');
      return;
    }
    if (!trimmedContact) {
      setDemandError('Enter Your Email Address Or Mobile Number To Request Local League Alerts.');
      return;
    }
    setDemandSubmitting(true);
    setDemandError('');
    const isEmail = trimmedContact.includes('@');
    try {
      const res = await fetch('/api/growth/venue-demand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          city: cleanCity,
          state: cleanState || undefined,
          contact: trimmedContact,
          email: isEmail ? trimmedContact : undefined,
          phone: !isEmail ? trimmedContact : undefined,
          smsOptIn: !trimmedContact.includes('@'),
          vertical: 'bar_leagues',
          source: 'leagues_directory',
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setDemandError(body?.error || 'Could Not Save Local Game Alert Request.');
        return;
      }
      setDemandResult({
        city: body.city || cleanCity,
        state: body.state || cleanState,
        playerRequestCount: Number(
          body.playerRequestCount ?? body.player_request_count ?? 1
        ),
      });
    } catch {
      setDemandError('Network Error Submitting Local Game Alert Request.');
    } finally {
      setDemandSubmitting(false);
    }
  };

  useEffect(() => {
    setDemandState(selectedState);
    if (!flywheelLocationTouched) {
      setFlywheelLocation(selectedState || '');
    }
  }, [selectedState, flywheelLocationTouched]);

  useEffect(() => {
    if (!router.isReady) return;
    if (typeof router.query.state === 'string') {
      setSelectedState(router.query.state.trim().toUpperCase().slice(0, 2));
    }
    if (typeof router.query.circuit === 'string' && router.query.circuit.trim()) {
      setSelectedCircuit(router.query.circuit.trim().toUpperCase());
    }
    if (typeof router.query.vertical === 'string') {
      const v = router.query.vertical.trim().toLowerCase();
      if (VERTICAL_FILTER_TABS.some((t) => t.id === v)) {
        setVerticalTab(v);
      }
    }
  }, [router.isReady, router.query.state, router.query.circuit, router.query.vertical]);

  const normalizedLeagues = useMemo(() => {
    const list = Array.isArray(initialLeagues) ? initialLeagues : [];
    return list
      .filter((row) => row && row.table_code)
      .map((row) => {
        const category = classifyLeagueVertical(row);
        const circuitCode =
          typeof row.circuit_code === 'string' && row.circuit_code.trim()
            ? row.circuit_code.trim().toUpperCase()
            : '';
        return {
          ...row,
          table_code: String(row.table_code).trim().toUpperCase(),
          category,
          circuitCode,
          qualifyingSpots: Number(row.qualifying_spots) > 0 ? Number(row.qualifying_spots) : null,
          city: row.league_city || '',
          state: row.league_state ? String(row.league_state).toUpperCase() : '',
        };
      });
  }, [initialLeagues]);

  const availableCircuits = useMemo(() => {
    const set = new Set();
    for (const lg of normalizedLeagues) {
      if (lg.circuitCode) set.add(lg.circuitCode);
    }
    return [...set].sort();
  }, [normalizedLeagues]);

  const filteredLeagues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return normalizedLeagues.filter((lg) => {
      if (verticalTab !== 'all' && lg.category !== verticalTab) return false;
      if (selectedState && lg.state !== selectedState.toUpperCase()) return false;
      if (selectedCircuit && lg.circuitCode !== selectedCircuit.toUpperCase()) return false;
      if (q) {
        const hay = [
          lg.event_title,
          lg.cobrand_vendor_name,
          lg.table_code,
          lg.circuitCode,
          lg.city,
          lg.state,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [normalizedLeagues, verticalTab, selectedState, selectedCircuit, searchQuery]);

  return (
    <div
      style={{
        background: '#060d1a',
        color: '#f8fafc',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
        padding: '22px 16px 36px',
        boxSizing: 'border-box',
        maxWidth: '100%',
        overflowX: 'hidden',
      }}
    >
      <div style={{ maxWidth: '1140px', margin: '0 auto', minWidth: 0 }}>
        {/* HEADER NAVIGATION */}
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
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '14px' }}>
            <Link
              href="/start/hub"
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
              {'<- All 8 Poker Organizer Suites'}
            </Link>

            <Link
              href="/charity"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid rgba(148, 184, 224, 0.28)',
                background: '#081121',
                color: '#cbd5e1',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '13.5px',
              }}
            >
              Charity Poker Directory
            </Link>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <Link
              href="/start/bar-league"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '46px',
                padding: '0 16px',
                borderRadius: '12px',
                background: '#38bdf8',
                color: '#060d1a',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '13.5px',
              }}
            >
              Launch Bar League
            </Link>

            <Link
              href="/start/campus-league"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '46px',
                padding: '0 16px',
                borderRadius: '12px',
                background: '#1d4ed8',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#f8fafc',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '13.5px',
              }}
            >
              Launch Campus League
            </Link>

            <Link
              href="/start/creator"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '46px',
                padding: '0 16px',
                borderRadius: '12px',
                background: '#0c192e',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#38bdf8',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '13.5px',
              }}
            >
              Creator Viewer League
            </Link>
          </div>
        </header>

        {/* HERO */}
        <section style={{ padding: '26px 0 20px' }}>
          <div
            style={{
              display: 'inline-block',
              padding: '5px 12px',
              borderRadius: '999px',
              background: 'rgba(56, 189, 248, 0.14)',
              border: '1px solid rgba(56, 189, 248, 0.38)',
              color: '#38bdf8',
              fontSize: '12px',
              fontWeight: 800,
              textTransform: 'uppercase',
              marginBottom: '12px',
            }}
          >
            Live Season Standings · Regional Circuits · No-Cost Weeknight Poker
          </div>

          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.5vw, 40px)', fontWeight: 900 }}>
            Public Bar, Campus &amp; Creator Poker Leagues Directory
          </h1>

          <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '860px' }}>
            Explore Active No-Cost Pub Poker Nights, University &amp; Corporate Semester Leagues, And Streamer Viewer Circuits With Live Season Championship Playoff Cutlines.
          </p>
        </section>

        {/* SEARCH, VERTICAL TABS, US STATE & REGIONAL CIRCUIT FILTERS */}
        <section
          aria-label="Poker Leagues Directory Filters"
          style={{
            background: '#081121',
            border: '1px solid rgba(148, 184, 224, 0.28)',
            borderRadius: '16px',
            padding: '16px',
            marginBottom: '22px',
            display: 'grid',
            gap: '14px',
            minWidth: 0,
          }}
        >
          <div
            role="group"
            aria-label="League Vertical Tabs"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px',
              background: '#060d1a',
              border: '1px solid rgba(148, 184, 224, 0.24)',
              borderRadius: '12px',
              padding: '4px',
            }}
          >
            {VERTICAL_FILTER_TABS.map((tab) => {
              const active = verticalTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setVerticalTab(tab.id)}
                  style={{
                    minHeight: '40px',
                    padding: '0 14px',
                    borderRadius: '9px',
                    border: 'none',
                    background: active ? '#1d4ed8' : 'transparent',
                    color: active ? '#f8fafc' : '#cbd5e1',
                    fontWeight: 800,
                    fontSize: '13px',
                    cursor: 'pointer',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
              gap: '10px',
              alignItems: 'center',
            }}
          >
            <select
              value={selectedState}
              onChange={(e) => setSelectedState(e.target.value)}
              aria-label="Filter Leagues By US State"
              style={{
                width: '100%',
                minHeight: '46px',
                borderRadius: '12px',
                border: '1px solid rgba(148, 184, 224, 0.28)',
                background: '#060d1a',
                color: '#f8fafc',
                padding: '0 14px',
                fontSize: '16px',
                fontWeight: 700,
                boxSizing: 'border-box',
              }}
            >
              <option value="">All States</option>
              {STATE_CHARITY_GUIDES.map((st) => (
                <option key={st.code} value={st.code}>
                  {`${st.name} (${st.code})`}
                </option>
              ))}
            </select>

            <input
              type="search"
              autoComplete="off"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setSearchQuery('');
                }
              }}
              placeholder="Search League Name, Tavern, City, Code, Or Circuit"
              aria-label="Search Poker Leagues"
              style={{
                width: '100%',
                minHeight: '46px',
                borderRadius: '12px',
                border: '1px solid rgba(148, 184, 224, 0.28)',
                background: '#060d1a',
                color: '#f8fafc',
                padding: '0 14px',
                fontSize: '16px',
                boxSizing: 'border-box',
              }}
            />
          </div>

          {/* QUICK US STATE PILLS + REGIONAL CIRCUIT FILTER BADGES */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 800, color: '#cbd5e1' }}>Quick State:</span>
            <button
              type="button"
              onClick={() => setSelectedState('')}
              style={{
                minHeight: '34px',
                padding: '0 10px',
                borderRadius: '999px',
                border: !selectedState ? '1px solid #38bdf8' : '1px solid rgba(148, 184, 224, 0.24)',
                background: !selectedState ? '#1d4ed8' : '#060d1a',
                color: '#f8fafc',
                fontSize: '12px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              All States
            </button>
            {QUICK_STATE_CODES.map((code) => {
              const active = selectedState === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setSelectedState(active ? '' : code)}
                  style={{
                    minHeight: '34px',
                    padding: '0 10px',
                    borderRadius: '999px',
                    border: active ? '1px solid #38bdf8' : '1px solid rgba(148, 184, 224, 0.24)',
                    background: active ? '#1d4ed8' : '#060d1a',
                    color: active ? '#f8fafc' : '#cbd5e1',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {code}
                </button>
              );
            })}

            {availableCircuits.length > 0 || selectedCircuit ? (
              <>
                <span style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', marginLeft: '6px' }}>
                  Regional Circuit:
                </span>
                {selectedCircuit && !availableCircuits.includes(selectedCircuit) ? (
                  <button
                    type="button"
                    onClick={() => setSelectedCircuit('')}
                    style={{
                      minHeight: '34px',
                      padding: '0 12px',
                      borderRadius: '999px',
                      border: '1px solid #38bdf8',
                      background: 'rgba(56, 189, 248, 0.2)',
                      color: '#38bdf8',
                      fontSize: '12px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {`${selectedCircuit} (Clear)`}
                  </button>
                ) : null}
                {availableCircuits.map((circ) => {
                  const active = selectedCircuit === circ;
                  return (
                    <button
                      key={circ}
                      type="button"
                      onClick={() => setSelectedCircuit(active ? '' : circ)}
                      style={{
                        minHeight: '34px',
                        padding: '0 12px',
                        borderRadius: '999px',
                        border: active ? '1px solid #f4f8ff' : '1px solid rgba(56, 189, 248, 0.35)',
                        background: active ? '#38bdf8' : '#0c192e',
                        color: active ? '#060d1a' : '#38bdf8',
                        fontSize: '12px',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      {circ}
                    </button>
                  );
                })}
              </>
            ) : null}
          </div>
        </section>

        {/* #17b: 1-TAP LOCAL PLAYER & ONLINE WARMUP CAPTURE FLYWHEEL BAR */}
        <section
          aria-label="Local Poker Alerts And Online Warmup Club Capture"
          data-testid="directory-player-capture-bar"
          style={{
            background: 'linear-gradient(135deg, #0c192e 0%, #081121 100%)',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            borderRadius: '16px',
            padding: '16px 18px',
            marginBottom: '22px',
            display: 'grid',
            gap: '12px',
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
            }}
          >
            <div>
              <div
                style={{
                  fontSize: '11.5px',
                  fontWeight: 800,
                  color: '#38bdf8',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                Local League Alerts &amp; Year-Round Online Warmup Club
              </div>
              <div style={{ fontSize: '15.5px', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
                Get Notified When Pub, Campus &amp; Creator Leagues Launch Near You + Practice Between League Nights
              </div>
            </div>
          </div>

          {flywheelCaptured ? (
            <div
              role="status"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                background: '#060d1a',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                borderRadius: '12px',
                padding: '12px 14px',
              }}
            >
              <span style={{ fontSize: '14px', fontWeight: 800, color: '#5cc8fb' }}>
                Local League Alerts Activated! Jump Into Practice &amp; Warmup Tables Anytime.
              </span>
              <a
                href="/hub/club-arena/?warmup=1"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 18px',
                  borderRadius: '10px',
                  background: '#38bdf8',
                  color: '#060d1a',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '13.5px',
                }}
              >
                Open Year-Round Online Warmup Club
              </a>
            </div>
          ) : (
            <form
              onSubmit={handleSubmitPlayerFlywheel}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
                gap: '10px',
                alignItems: 'center',
              }}
            >
              <input
                type="email"
                required
                value={flywheelEmail}
                onChange={(e) => setFlywheelEmail(e.target.value)}
                placeholder="Enter Your Email Address"
                aria-label="Email Address"
                style={{
                  width: '100%',
                  minHeight: '44px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.32)',
                  background: '#060d1a',
                  color: '#f8fafc',
                  padding: '0 12px',
                  fontSize: '16px',
                  boxSizing: 'border-box',
                }}
              />

              <input
                type="text"
                value={flywheelLocation}
                onChange={(e) => {
                  setFlywheelLocationTouched(true);
                  setFlywheelLocation(e.target.value);
                }}
                placeholder="City Or State (Optional)"
                aria-label="City Or State"
                style={{
                  width: '100%',
                  minHeight: '44px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.32)',
                  background: '#060d1a',
                  color: '#f8fafc',
                  padding: '0 12px',
                  fontSize: '16px',
                  boxSizing: 'border-box',
                }}
              />

              <button
                type="submit"
                disabled={flywheelSubmitting}
                style={{
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#38bdf8',
                  color: '#060d1a',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  cursor: flywheelSubmitting ? 'wait' : 'pointer',
                }}
              >
                {flywheelSubmitting
                  ? 'Activating Alerts...'
                  : 'Get Local Game Alerts & Play Warmup Tables'}
              </button>
            </form>
          )}

          {flywheelError ? (
            <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
              {flywheelError}
            </div>
          ) : null}
        </section>

        {/* ACTIVE LEAGUES GRID */}
        <section style={{ marginBottom: '30px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
              marginBottom: '14px',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '21px', fontWeight: 900 }}>
              {selectedCircuit
                ? `Regional Circuit Standings Venues (${selectedCircuit})`
                : selectedState
                  ? `Active Public Poker Leagues In ${selectedState}`
                  : 'Active Public Poker Leagues & Season Leaderboards'}
            </h2>
            <span style={{ fontSize: '13px', color: '#cbd5e1', fontWeight: 700 }}>
              {`${filteredLeagues.length} Listed League(s)`}
            </span>
          </div>

          {filteredLeagues.length === 0 ? (
            <div
              style={{
                background: '#081121',
                border: '1px solid rgba(148, 184, 224, 0.28)',
                borderRadius: '18px',
                padding: '24px',
                display: 'grid',
                gap: '14px',
              }}
            >
              <div>
                <div style={{ fontSize: '18px', fontWeight: 900, color: '#f8fafc', marginBottom: '6px' }}>
                  {selectedState
                    ? `Be The First Organizer To List A Public ${selectedState} Poker League`
                    : 'Launch Your Own No-Cost Poker League & Public Standings Page In 60 Seconds'}
                </div>
                <p style={{ margin: 0, fontSize: '14px', color: '#cbd5e1', lineHeight: 1.55, maxWidth: '760px' }}>
                  Provision A Live 4K TV Blind Clock, Door QR Check-In, Regional Circuit Rollup Standings, And Season Playoff Cutline At Zero Software Cost.
                </p>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                <Link
                  href="/start/bar-league"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '46px',
                    padding: '0 18px',
                    borderRadius: '12px',
                    background: '#38bdf8',
                    color: '#060d1a',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '14px',
                  }}
                >
                  Launch No-Cost Bar League
                </Link>

                <Link
                  href="/start/campus-league"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '46px',
                    padding: '0 18px',
                    borderRadius: '12px',
                    background: '#1d4ed8',
                    color: '#f8fafc',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '14px',
                  }}
                >
                  Launch Campus Or Team League
                </Link>

                <a
                  href="/hub/club-arena"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '46px',
                    padding: '0 18px',
                    borderRadius: '12px',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    background: '#0c192e',
                    color: '#38bdf8',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '14px',
                  }}
                >
                  Play Online Free Tonight In Club Arena
                </a>
              </div>

              {/* #16: ZERO-RESULT CITY DEMAND CAPTURE */}
              <form
                onSubmit={handleSubmitCityDemand}
                data-testid="zero-result-city-demand-form"
                style={{
                  background: '#0c192e',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                  borderRadius: '14px',
                  padding: '16px',
                  display: 'grid',
                  gap: '10px',
                  minWidth: 0,
                }}
              >
                <div style={{ fontSize: '15px', fontWeight: 900, color: '#f8fafc' }}>
                  {"Don't See Your City Yet? Get Local Game Alerts"}
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
                    gap: '8px',
                  }}
                >
                  <input
                    type="text"
                    value={demandCity}
                    onChange={(e) => setDemandCity(e.target.value)}
                    placeholder="Your City (Austin)"
                    aria-label="Your City"
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148, 184, 224, 0.3)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                  <select
                    value={demandState}
                    onChange={(e) => setDemandState(e.target.value)}
                    aria-label="Your State"
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148, 184, 224, 0.3)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  >
                    <option value="">State</option>
                    {STATE_CHARITY_GUIDES.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.code}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={demandContact}
                    onChange={(e) => setDemandContact(e.target.value)}
                    placeholder="Email Or SMS Mobile"
                    aria-label="Email Or SMS Mobile"
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148, 184, 224, 0.3)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={demandSubmitting}
                    style={{
                      minHeight: '44px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      border: 'none',
                      background: '#38bdf8',
                      color: '#060d1a',
                      fontWeight: 900,
                      fontSize: '13.5px',
                      cursor: demandSubmitting ? 'wait' : 'pointer',
                    }}
                  >
                    {demandSubmitting ? 'Requesting...' : 'Get Local Game Alerts'}
                  </button>
                </div>
                <div style={{ fontSize: '11.5px', color: '#94a3b8', lineHeight: 1.45 }}>
                  By Entering A Mobile Number, You Consent To Automated SMS Local Game &amp; Seat Alerts From Smarter.Poker. Msg &amp; Data Rates May Apply. Reply STOP Anytime To Opt Out.
                </div>
                {demandError ? (
                  <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
                    {demandError}
                  </div>
                ) : null}
                {demandResult ? (
                  <div
                    role="status"
                    style={{ fontSize: '13.5px', fontWeight: 900, color: '#38bdf8' }}
                  >
                    {`${demandResult.playerRequestCount} Local ${
                      demandResult.playerRequestCount === 1 ? 'Player' : 'Players'
                    } Waiting In ${demandResult.city}`}
                  </div>
                ) : null}
              </form>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
                gap: '16px',
              }}
            >
              {filteredLeagues.map((lg) => {
                const loc = [lg.city, lg.state].filter(Boolean).join(', ');
                return (
                  <article
                    key={lg.table_code}
                    style={{
                      background: '#081121',
                      border: '1px solid rgba(148, 184, 224, 0.28)',
                      borderRadius: '16px',
                      padding: '20px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '14px',
                      minWidth: 0,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                        <span
                          style={{
                            padding: '4px 10px',
                            borderRadius: '999px',
                            background: 'rgba(56, 189, 248, 0.14)',
                            color: '#38bdf8',
                            fontSize: '11.5px',
                            fontWeight: 800,
                          }}
                        >
                          {`${formatLeagueCategoryBadge(lg.category)} · ${lg.table_code}`}
                        </span>

                        {lg.listing_origin === 'public_unclaimed' ? (
                          <span
                            style={{
                              padding: '4px 10px',
                              borderRadius: '999px',
                              background: 'rgba(56, 189, 248, 0.16)',
                              border: '1px solid rgba(56, 189, 248, 0.45)',
                              color: '#5cc8fb',
                              fontSize: '11px',
                              fontWeight: 900,
                            }}
                          >
                            Unclaimed Public Event Listing
                          </span>
                        ) : null}

                        {lg.circuitCode ? (
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedCircuit((prev) => (prev === lg.circuitCode ? '' : lg.circuitCode))
                            }
                            style={{
                              padding: '4px 10px',
                              borderRadius: '999px',
                              border: '1px solid rgba(56, 189, 248, 0.45)',
                              background: 'rgba(56, 189, 248, 0.16)',
                              color: '#38bdf8',
                              fontSize: '11.5px',
                              fontWeight: 900,
                              cursor: 'pointer',
                            }}
                          >
                            {lg.circuitCode}
                          </button>
                        ) : null}
                      </div>

                      <h3 style={{ margin: '0 0 6px', fontSize: '19px', fontWeight: 900, color: '#f8fafc' }}>
                        {lg.event_title}
                      </h3>

                      <div style={{ fontSize: '13.5px', color: '#cbd5e1', fontWeight: 700 }}>
                        {lg.cobrand_vendor_name
                          ? `Hosted By ${lg.cobrand_vendor_name}`
                          : `Up To ${lg.max_seats} No-Cost Seats`}
                        {loc ? ` · ${loc}` : ''}
                      </div>

                      <div
                        style={{
                          marginTop: '12px',
                          background: '#0c192e',
                          border: '1px solid rgba(148, 184, 224, 0.2)',
                          borderRadius: '12px',
                          padding: '10px 12px',
                          display: 'flex',
                          flexWrap: 'wrap',
                          justifyContent: 'space-between',
                          gap: '8px',
                          fontSize: '12.5px',
                        }}
                      >
                        <span style={{ color: '#38bdf8', fontWeight: 800 }}>
                          {lg.qualifyingSpots ? `Playoff Cutline: Top ${lg.qualifyingSpots}` : ''}
                        </span>
                        <span style={{ color: '#cbd5e1', fontWeight: 700 }}>
                          {lg.championship_date
                            ? `Finale: ${lg.championship_date}`
                            : `${lg.max_seats} Max Seats`}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gap: '8px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '8px' }}>
                        <Link
                          href={`/league/${encodeURIComponent(lg.table_code)}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '44px',
                            borderRadius: '10px',
                            background: '#1d4ed8',
                            color: '#f8fafc',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '13px',
                            textAlign: 'center',
                            padding: '0 8px',
                          }}
                        >
                          Season Standings
                        </Link>

                        <Link
                          href={`/table-scan/${encodeURIComponent(lg.table_code)}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '44px',
                            borderRadius: '10px',
                            background: '#38bdf8',
                            color: '#060d1a',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '13px',
                            textAlign: 'center',
                            padding: '0 8px',
                          }}
                        >
                          Door Check-In
                        </Link>
                      </div>

                      <Link
                        href={`/embed/league-standings?code=${encodeURIComponent(lg.table_code)}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '38px',
                          borderRadius: '10px',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          background: '#060d1a',
                          color: '#38bdf8',
                          textDecoration: 'none',
                          fontWeight: 800,
                          fontSize: '12.5px',
                        }}
                      >
                        Embed Live Standings Widget
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* LAUNCH YOUR OWN NO-COST LEAGUE CTA BANNER */}
        <section
          style={{
            background: '#0c192e',
            border: '1px solid rgba(56, 189, 248, 0.38)',
            borderRadius: '18px',
            padding: '22px',
            display: 'grid',
            gap: '16px',
          }}
        >
          <div>
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
              No-Cost League Organizer Suite
            </div>
            <h2 style={{ margin: '4px 0 6px', fontSize: '22px', fontWeight: 900, color: '#f8fafc' }}>
              Launch Your Own No-Cost League
            </h2>
            <p style={{ margin: 0, fontSize: '14px', color: '#cbd5e1', lineHeight: 1.55, maxWidth: '820px' }}>
              Run Multi-Venue Pub Poker Circuits, University &amp; Corporate Semester Series, Or Twitch And YouTube Creator Viewer Sub-Games With 4K Smart TV Clocks, OBS Overlays, And Automatic Season Points.
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
              gap: '10px',
            }}
          >
            <Link
              href="/start/bar-league"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '48px',
                borderRadius: '12px',
                background: '#38bdf8',
                color: '#060d1a',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '14px',
                padding: '0 16px',
                textAlign: 'center',
              }}
            >
              Start A Bar Or Pub League
            </Link>

            <Link
              href="/start/campus-league"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '48px',
                borderRadius: '12px',
                background: '#1d4ed8',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#f8fafc',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '14px',
                padding: '0 16px',
                textAlign: 'center',
              }}
            >
              Start A Campus Or Corporate League
            </Link>

            <Link
              href="/start/creator"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '48px',
                borderRadius: '12px',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                background: '#081121',
                color: '#38bdf8',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '14px',
                padding: '0 16px',
                textAlign: 'center',
              }}
            >
              Start A Creator Viewer League
            </Link>
          </div>
        </section>

        {/* #16: COMPACT FOOTER CITY DEMAND ALERT CARD */}
        {filteredLeagues.length > 0 ? (
          <section
            aria-label="Local City Poker League Demand Alerts"
            data-testid="leagues-footer-city-demand-card"
            style={{
              marginTop: '20px',
              background: '#081121',
              border: '1px solid rgba(56, 189, 248, 0.36)',
              borderRadius: '16px',
              padding: '18px 20px',
              display: 'grid',
              gap: '12px',
              minWidth: 0,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
              <div>
                <div style={{ fontSize: '16px', fontWeight: 900, color: '#f8fafc' }}>
                  {"Don't See Your City Yet? Get Local Game Alerts"}
                </div>
                <div style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '2px' }}>
                  Request New Pub &amp; Campus Leagues In Your Area Or Play Free Online Tonight.
                </div>
              </div>
              <a
                href="/hub/club-arena"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: '40px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  background: '#1d4ed8',
                  color: '#f8fafc',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '13px',
                }}
              >
                Play Online Free Tonight In Club Arena
              </a>
            </div>
            <form
              onSubmit={handleSubmitCityDemand}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
                gap: '8px',
              }}
            >
              <input
                type="text"
                value={demandCity}
                onChange={(e) => setDemandCity(e.target.value)}
                placeholder="City"
                aria-label="Footer Demand City"
                style={{
                  width: '100%',
                  minHeight: '44px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  background: '#060d1a',
                  color: '#f8fafc',
                  padding: '0 12px',
                  fontSize: '16px',
                  boxSizing: 'border-box',
                }}
              />
              <select
                value={demandState || selectedState}
                onChange={(e) => setDemandState(e.target.value)}
                aria-label="Footer Demand State"
                style={{
                  width: '100%',
                  minHeight: '44px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  background: '#060d1a',
                  color: '#f8fafc',
                  padding: '0 12px',
                  fontSize: '16px',
                  boxSizing: 'border-box',
                }}
              >
                <option value="">State</option>
                {STATE_CHARITY_GUIDES.map((st) => (
                  <option key={st.code} value={st.code}>
                    {st.code}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={demandContact}
                onChange={(e) => setDemandContact(e.target.value)}
                placeholder="Email Or SMS Mobile"
                aria-label="Footer Demand Contact"
                style={{
                  width: '100%',
                  minHeight: '44px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  background: '#060d1a',
                  color: '#f8fafc',
                  padding: '0 12px',
                  fontSize: '16px',
                  boxSizing: 'border-box',
                }}
              />
              <button
                type="submit"
                disabled={demandSubmitting}
                style={{
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#38bdf8',
                  color: '#060d1a',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  cursor: demandSubmitting ? 'wait' : 'pointer',
                }}
              >
                {demandSubmitting ? 'Saving...' : 'Notify Me'}
              </button>
            </form>
            {demandError ? (
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>{demandError}</div>
            ) : null}
            {demandResult ? (
              <div role="status" style={{ fontSize: '13px', fontWeight: 900, color: '#38bdf8' }}>
                {`${demandResult.playerRequestCount} local players waiting in ${demandResult.city}`}
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}
