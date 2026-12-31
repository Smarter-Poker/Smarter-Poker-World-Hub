import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  CHARITY_COMPLIANCE_DISCLAIMER,
  STATE_CHARITY_GUIDES,
  getStateCharityGuide,
} from '../../../lib/growth/stateCharityGuides.mjs';

const EVENT_TYPE_TABS = [
  { key: 'all', label: 'All Events' },
  { key: 'charity', label: 'Charity Fundraisers' },
  { key: 'bar', label: 'Free Bar Leagues' },
];

const CURATED_EQUIPMENT_PARTNERS = [
  {
    id: 'partner-lone-star-tables',
    name: 'Lone Star Charity Casino & Table Fleet',
    coverage: 'TX, OK, LA & Southwest Nonprofits',
    states: ['TX', 'OK', 'LA', 'NM'],
    fleetSummary: 'Up To 35 Regulation Tables · Certified Dealers · 4K Smart TV Gala Clocks',
    badge: 'Co-Branded Smart TV Clocks',
  },
  {
    id: 'partner-midwest-charitable-gaming',
    name: 'Great Lakes Charitable Gaming & Gala Rentals',
    coverage: 'IL, MI, OH, IN & Midwest 501(c)(3) Nights',
    states: ['IL', 'MI', 'OH', 'IN', 'WI', 'MN'],
    fleetSummary: 'Up To 40 Gala Tables · Sponsor Table-Tent QR Kit · Turnkey Floor Directors',
    badge: '501(c)(3) Turnkey Fleet',
  },
  {
    id: 'partner-coastal-casino-events',
    name: 'Atlantic & West Coast Casino Night Productions',
    coverage: 'CA, FL, NY, NJ & Nationwide Corporate Galas',
    states: ['CA', 'FL', 'NY', 'NJ', 'PA', 'NV', 'AZ'],
    fleetSummary: '10 To 60 Tables · Donated Prize-In-Kind & Charity Split Ready · Live Donor Leaderboards',
    badge: 'Nationwide Gala Partner',
  },
];

export default function CharityDirectoryClient({
  initialCharityEvents = [],
  initialBarLeagues = [],
  initialVerifiedPartners = [],
  initialStateFilter = '',
}) {
  const router = useRouter();
  const [selectedState, setSelectedState] = useState(() =>
    String(initialStateFilter || '').trim().toUpperCase().slice(0, 2)
  );
  const [eventTypeFilter, setEventTypeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [demandCity, setDemandCity] = useState('');
  const [demandState, setDemandState] = useState(() =>
    String(initialStateFilter || '').trim().toUpperCase().slice(0, 2)
  );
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
      setDemandError('Enter Your City To Request Local Charity & Bar Poker Alerts.');
      return;
    }
    if (!trimmedContact) {
      setDemandError('Enter Your Email Address Or Mobile Number To Request Local Game Alerts.');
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
          vertical: 'charities',
          source: 'charity_directory',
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
  }, [router.isReady, router.query.state]);

  const activeStateGuide = useMemo(
    () => (selectedState ? getStateCharityGuide(selectedState) : null),
    [selectedState]
  );

  const filteredCharities = useMemo(() => {
    if (eventTypeFilter === 'bar') return [];
    const list = Array.isArray(initialCharityEvents) ? initialCharityEvents : [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((ev) => {
      if (!ev || !ev.slug) return false;
      if (selectedState) {
        const evState = String(ev.state || '').trim().toUpperCase();
        if (evState !== selectedState.toUpperCase()) return false;
      }
      if (q) {
        const hay = [ev.event_title, ev.organization_name, ev.city, ev.state]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [initialCharityEvents, eventTypeFilter, selectedState, searchQuery]);

  const filteredBarLeagues = useMemo(() => {
    if (eventTypeFilter === 'charity') return [];
    const list = Array.isArray(initialBarLeagues) ? initialBarLeagues : [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((row) => {
      if (!row || !row.table_code) return false;
      if (row.is_public_league === false) return false;
      const rowMeta = Array.isArray(row.payout_structure)
        ? row.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true)
        : null;
      if (rowMeta && (rowMeta.is_public_league === false || rowMeta.isPublicLeague === false)) {
        return false;
      }
      if (selectedState) {
        const barState = String(
          row.league_state || row.state || rowMeta?.league_state || rowMeta?.leagueState || ''
        )
          .trim()
          .toUpperCase();
        if (barState !== selectedState.toUpperCase()) return false;
      }
      if (q) {
        const hay = [
          row.event_title,
          row.cobrand_vendor_name,
          row.table_code,
          row.league_city,
          row.league_state,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [initialBarLeagues, eventTypeFilter, selectedState, searchQuery]);

  const verifiedPartnersToDisplay = useMemo(() => {
    const merged = [];
    const seen = new Set();
    const pushPartner = (item) => {
      if (!item || !item.name) return;
      const norm = String(item.name).trim().toLowerCase();
      if (!norm || seen.has(norm)) return;
      seen.add(norm);
      merged.push(item);
    };

    if (Array.isArray(initialVerifiedPartners)) {
      for (const p of initialVerifiedPartners) {
        if (!p || typeof p !== 'object') continue;
        pushPartner({
          id: p.id || `prop-${p.name}`,
          name: p.name || p.organization_name,
          coverage:
            [p.city, p.state].filter(Boolean).join(', ') ||
            p.coverage ||
            'Verified Regional Gala Fleet',
          states: p.state ? [String(p.state).toUpperCase()] : [],
          fleetSummary:
            p.fleetSummary ||
            'Regulation Poker Tables · Professional Gala Dealers · Co-Branded Smart TV Clocks',
          badge: p.badge || 'Verified Equipment Partner',
        });
      }
    }

    for (const ev of Array.isArray(initialCharityEvents) ? initialCharityEvents : []) {
      if (ev?.cobrand_vendor_name) {
        pushPartner({
          id: `ev-vendor-${ev.slug || ev.cobrand_vendor_name}`,
          name: ev.cobrand_vendor_name,
          coverage: [ev.city, ev.state].filter(Boolean).join(', ') || 'Verified Gala Partner',
          states: ev.state ? [String(ev.state).toUpperCase()] : [],
          fleetSummary:
            'Active Co-Branded Charity Gala Provider · Smart TV Blind Clocks & Sponsor QR Tents',
          badge: 'Active Gala Co-Host',
        });
      }
    }

    for (const curated of CURATED_EQUIPMENT_PARTNERS) {
      pushPartner(curated);
    }

    if (selectedState) {
      const stateMatches = merged.filter(
        (p) => Array.isArray(p.states) && p.states.includes(selectedState.toUpperCase())
      );
      if (stateMatches.length > 0) return stateMatches;
    }
    return merged.slice(0, 6);
  }, [initialVerifiedPartners, initialCharityEvents, selectedState]);

  const stateGuidesToDisplay = useMemo(() => {
    if (activeStateGuide) return [activeStateGuide];
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const matches = STATE_CHARITY_GUIDES.filter(
        (g) =>
          g.name.toLowerCase().includes(q) ||
          g.code.toLowerCase() === q ||
          g.agencyName.toLowerCase().includes(q)
      );
      if (matches.length > 0) return matches.slice(0, 12);
    }
    return STATE_CHARITY_GUIDES.slice(0, 12);
  }, [activeStateGuide, searchQuery]);

  return (
    <div
      style={{
        background: '#060d1a',
        color: '#f8fafc',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
        padding: '22px 16px 36px',
      }}
    >
      <div style={{ maxWidth: '1140px', margin: '0 auto' }}>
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

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <Link
              href={
                selectedState
                  ? `/start/charity-poker?state=${encodeURIComponent(selectedState)}`
                  : '/start/charity-poker'
              }
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '46px',
                padding: '0 18px',
                borderRadius: '12px',
                background: '#1d4ed8',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#f8fafc',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '14px',
              }}
            >
              Host A Charity Gala
            </Link>

            <Link
              href="/start/bar-league"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '46px',
                padding: '0 18px',
                borderRadius: '12px',
                background: '#0c192e',
                border: '1px solid rgba(16, 185, 129, 0.45)',
                color: '#10b981',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '14px',
              }}
            >
              Launch A Free Bar League
            </Link>
          </div>
        </header>

        {/* HERO */}
        <section style={{ padding: '28px 0 20px' }}>
          <div
            style={{
              display: 'inline-block',
              padding: '5px 12px',
              borderRadius: '999px',
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.36)',
              color: '#10b981',
              fontSize: '12px',
              fontWeight: 800,
              textTransform: 'uppercase',
              marginBottom: '12px',
            }}
          >
            Public Nonprofit Galas, Table Sponsorships &amp; Free Weeknight Pub Poker
          </div>

          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.5vw, 40px)', fontWeight: 900 }}>
            Charity Poker Fundraisers And Free Bar Leagues Directory
          </h1>

          <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '840px' }}>
            Reserve A Donor Seat, Pledge An Official Table Sponsorship For Verified Nonprofit Fundraisers, Or Check Into Free Weeknight Pub Poker Leagues Across All 50 States.
          </p>
        </section>

        {/* FILTER BAR */}
        <section
          aria-label="Charity And Bar League Filters"
          style={{
            background: '#081121',
            border: '1px solid rgba(148, 184, 224, 0.28)',
            borderRadius: '16px',
            padding: '16px',
            marginBottom: '22px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <div
            role="group"
            aria-label="Event Category Toggle"
            style={{
              display: 'inline-flex',
              flexWrap: 'wrap',
              gap: '6px',
              background: '#060d1a',
              border: '1px solid rgba(148, 184, 224, 0.24)',
              borderRadius: '12px',
              padding: '4px',
            }}
          >
            {EVENT_TYPE_TABS.map((tab) => {
              const active = eventTypeFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setEventTypeFilter(tab.key)}
                  style={{
                    minHeight: '38px',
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

          <select
            value={selectedState}
            onChange={(e) => setSelectedState(e.target.value)}
            aria-label="Filter By US State"
            style={{
              minHeight: '44px',
              borderRadius: '12px',
              border: '1px solid rgba(148, 184, 224, 0.28)',
              background: '#060d1a',
              color: '#f8fafc',
              padding: '0 14px',
              fontSize: '16px',
              fontWeight: 700,
            }}
          >
            <option value="">All 50 States + DC</option>
            {STATE_CHARITY_GUIDES.map((g) => (
              <option key={g.code} value={g.code}>
                {`${g.name} (${g.code})`}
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
            placeholder="Search Nonprofit, Event Title, Bar League, Or City"
            aria-label="Search Events Or Cities"
            style={{
              flex: 1,
              minWidth: '220px',
              minHeight: '44px',
              borderRadius: '12px',
              border: '1px solid rgba(148, 184, 224, 0.28)',
              background: '#060d1a',
              color: '#f8fafc',
              padding: '0 14px',
              fontSize: '16px',
            }}
          />
        </section>

        {/* #17b: 1-TAP LOCAL PLAYER & ONLINE WARMUP CAPTURE FLYWHEEL BAR */}
        <section
          aria-label="Local Poker Alerts And Online Warmup Club Capture"
          data-testid="directory-player-capture-bar"
          style={{
            background: 'linear-gradient(135deg, #0c192e 0%, #081121 100%)',
            border: '1px solid rgba(16, 185, 129, 0.45)',
            borderRadius: '16px',
            padding: '16px 18px',
            marginBottom: '22px',
            display: 'grid',
            gap: '12px',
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
                  color: '#10b981',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                Local Gala Alerts &amp; Year-Round Online Warmup Club
              </div>
              <div style={{ fontSize: '15.5px', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
                Get Notified When Charity Galas &amp; Pub Nights Open Near You + Practice Between Live Nights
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
                border: '1px solid rgba(16, 185, 129, 0.5)',
                borderRadius: '12px',
                padding: '12px 14px',
              }}
            >
              <span style={{ fontSize: '14px', fontWeight: 800, color: '#34d399' }}>
                Local Poker Alerts Activated! Jump Into Practice &amp; Warmup Tables Anytime.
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
                  background: '#10b981',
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
                  background: '#10b981',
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

        {/* SELECTED STATE COMPLIANCE BANNER */}
        {activeStateGuide ? (
          <section
            style={{
              background: '#0c192e',
              border: '1px solid rgba(56, 189, 248, 0.36)',
              borderRadius: '16px',
              padding: '18px 20px',
              marginBottom: '22px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '14px',
            }}
          >
            <div style={{ maxWidth: '720px' }}>
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                {`${activeStateGuide.name} (${activeStateGuide.code}) Charitable Gaming Reference`}
              </div>
              <h2 style={{ margin: '4px 0 6px', fontSize: '19px', fontWeight: 900 }}>
                {activeStateGuide.agencyName}
              </h2>
              <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
                {activeStateGuide.summary}
              </p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <Link
                href={`/guides/charity-poker-by-state/${activeStateGuide.slug}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  background: '#1d4ed8',
                  color: '#f8fafc',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '13.5px',
                }}
              >
                {`Read ${activeStateGuide.name} Permit Guide`}
              </Link>

              <Link
                href={`/start/charity-poker?state=${encodeURIComponent(activeStateGuide.code)}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: '1px solid rgba(16, 185, 129, 0.45)',
                  background: '#081121',
                  color: '#10b981',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '13.5px',
                }}
              >
                {`Plan ${activeStateGuide.code} Charity Night`}
              </Link>
            </div>
          </section>
        ) : null}

        {/* CHARITY FUNDRAISERS GRID */}
        {eventTypeFilter !== 'bar' ? (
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
                Upcoming Public Charity Poker Galas &amp; Table Sponsorships
              </h2>
              <span style={{ fontSize: '13px', color: '#94a3b8', fontWeight: 700 }}>
                {`${filteredCharities.length} Listed Fundraiser(s)`}
              </span>
            </div>

            {filteredCharities.length === 0 ? (
              <div
                style={{
                  background: '#081121',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  borderRadius: '16px',
                  padding: '24px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px',
                }}
              >
                <div style={{ maxWidth: '640px' }}>
                  <div style={{ fontSize: '17px', fontWeight: 800, color: '#f8fafc', marginBottom: '6px' }}>
                    {selectedState
                      ? `Be The First Nonprofit To Publish A Public ${selectedState} Charity Poker Gala`
                      : 'Launch Your Public Charity Poker Fundraiser & Sponsor RSVP Page In 60 Seconds'}
                  </div>
                  <p style={{ margin: 0, fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                    {'Every Nonprofit Organizer Unlocks A Dedicated /charity/your-event Donor Seat & Table-Sponsor Page, 3.5-Hour Projector Blind Clock, And Printable Sponsor QR Table-Tents At Zero Cost.'}
                  </p>
                </div>

                <Link
                  href={
                    selectedState
                      ? `/start/charity-poker?state=${encodeURIComponent(selectedState)}`
                      : '/start/charity-poker'
                  }
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '48px',
                    padding: '0 20px',
                    borderRadius: '12px',
                    background: '#1d4ed8',
                    color: '#f8fafc',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '14.5px',
                  }}
                >
                  Host A Charity Gala
                </Link>
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
                  gap: '16px',
                }}
              >
                {filteredCharities.map((ev) => {
                  const stGuide = ev.state ? getStateCharityGuide(ev.state) : null;
                  const loc = [ev.city, ev.state].filter(Boolean).join(', ');
                  const isPrizeInKind = ev.prize_mode === 'prize_in_kind';
                  return (
                    <article
                      key={ev.id || ev.slug}
                      style={{
                        background: '#081121',
                        border: '1px solid rgba(148, 184, 224, 0.28)',
                        borderRadius: '16px',
                        padding: '20px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '14px',
                      }}
                    >
                      <div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '8px',
                            marginBottom: '10px',
                          }}
                        >
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            <span
                              style={{
                                padding: '4px 10px',
                                borderRadius: '999px',
                                background: 'rgba(16, 185, 129, 0.15)',
                                color: '#10b981',
                                fontSize: '11.5px',
                                fontWeight: 800,
                              }}
                            >
                              {isPrizeInKind ? 'Donated Prize-In-Kind' : 'Charity Split Gala'}
                            </span>
                            {ev.listing_origin === 'public_unclaimed' ? (
                              <span
                                style={{
                                  padding: '4px 10px',
                                  borderRadius: '999px',
                                  background: 'rgba(56, 189, 248, 0.16)',
                                  border: '1px solid rgba(56, 189, 248, 0.45)',
                                  color: '#38bdf8',
                                  fontSize: '11px',
                                  fontWeight: 900,
                                }}
                              >
                                Unclaimed Public Event Listing
                              </span>
                            ) : null}
                          </div>
                          {ev.event_date ? (
                            <span style={{ fontSize: '12.5px', color: '#38bdf8', fontWeight: 700 }}>
                              {ev.event_date}
                            </span>
                          ) : null}
                        </div>

                        <h3 style={{ margin: '0 0 6px', fontSize: '19px', fontWeight: 900 }}>
                          {ev.event_title || 'Charity Poker Fundraiser Night'}
                        </h3>

                        <div style={{ fontSize: '13.5px', color: '#cbd5e1', fontWeight: 700 }}>
                          {`Benefiting ${ev.organization_name || 'Verified Nonprofit'}${loc ? ` · ${loc}` : ''}`}
                        </div>

                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(3, 1fr)',
                            gap: '8px',
                            marginTop: '14px',
                            background: '#0c192e',
                            borderRadius: '12px',
                            padding: '10px',
                          }}
                        >
                          <div>
                            <div style={{ fontSize: '11px', color: '#94a3b8' }}>Goal</div>
                            <div style={{ fontSize: '15px', fontWeight: 900, color: '#10b981' }}>
                              {`$${Number(ev.target_raise_dollars || 5000).toLocaleString()}`}
                            </div>
                          </div>
                          <div>
                            <div style={{ fontSize: '11px', color: '#94a3b8' }}>Donor Seat</div>
                            <div style={{ fontSize: '15px', fontWeight: 800, color: '#f8fafc' }}>
                              {`$${Number(ev.suggested_buyin_dollars || 100).toLocaleString()}`}
                            </div>
                          </div>
                          <div>
                            <div style={{ fontSize: '11px', color: '#94a3b8' }}>Table Sponsor</div>
                            <div style={{ fontSize: '15px', fontWeight: 800, color: '#38bdf8' }}>
                              {`$${Number(ev.table_sponsor_dollars || 300).toLocaleString()}`}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'grid', gap: '8px' }}>
                        <Link
                          href={`/charity/${encodeURIComponent(ev.slug)}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '46px',
                            borderRadius: '10px',
                            background: '#1d4ed8',
                            color: '#f8fafc',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '14px',
                          }}
                        >
                          Reserve Donor Seat Or Sponsor Table
                        </Link>

                        {stGuide ? (
                          <Link
                            href={`/guides/charity-poker-by-state/${stGuide.slug}`}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minHeight: '38px',
                              borderRadius: '10px',
                              border: '1px solid rgba(148, 184, 224, 0.25)',
                              background: '#060d1a',
                              color: '#94a3b8',
                              textDecoration: 'none',
                              fontWeight: 700,
                              fontSize: '12.5px',
                            }}
                          >
                            {`${stGuide.name} Charitable Gaming Guide`}
                          </Link>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : null}

        {/* FREE BAR LEAGUES SECTION */}
        {eventTypeFilter !== 'charity' ? (
          <section style={{ marginBottom: '32px' }}>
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
                Active Free Bar &amp; Pub Poker Nights
              </h2>
              <span style={{ fontSize: '13px', color: '#94a3b8', fontWeight: 700 }}>
                {`${filteredBarLeagues.length} Active League Clock(s)`}
              </span>
            </div>

            {filteredBarLeagues.length === 0 ? (
              <div
                style={{
                  background: '#081121',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  borderRadius: '16px',
                  padding: '22px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px',
                }}
              >
                <div style={{ maxWidth: '640px' }}>
                  <div style={{ fontSize: '17px', fontWeight: 800, color: '#f8fafc', marginBottom: '6px' }}>
                    Start A Free Weeknight Bar Or Tavern Poker League In Your City
                  </div>
                  <p style={{ margin: 0, fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                    Pitch Local Sports Bars With Printable F&amp;B Tab Revenue Proposals, Run 2.5-Hour 4K Bar TV Clocks, And Track Multi-Week Season Points Leaderboards At Zero Cost.
                  </p>
                </div>

                <Link
                  href="/start/bar-league"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '48px',
                    padding: '0 20px',
                    borderRadius: '12px',
                    border: '1px solid rgba(16, 185, 129, 0.45)',
                    background: '#0c192e',
                    color: '#10b981',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '14.5px',
                  }}
                >
                  Launch A Free Bar League
                </Link>
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
                  gap: '14px',
                }}
              >
                {filteredBarLeagues.map((bar) => (
                  <article
                    key={bar.table_code}
                    style={{
                      background: '#081121',
                      border: '1px solid rgba(148, 184, 224, 0.28)',
                      borderRadius: '16px',
                      padding: '18px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '3px 10px',
                            borderRadius: '999px',
                            background: 'rgba(56, 189, 248, 0.14)',
                            color: '#38bdf8',
                            fontSize: '11.5px',
                            fontWeight: 800,
                          }}
                        >
                          {`FREE PUB LEAGUE · ${bar.table_code}`}
                        </span>
                        {bar.listing_origin === 'public_unclaimed' ? (
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 10px',
                              borderRadius: '999px',
                              background: 'rgba(16, 185, 129, 0.16)',
                              border: '1px solid rgba(16, 185, 129, 0.45)',
                              color: '#34d399',
                              fontSize: '11px',
                              fontWeight: 900,
                            }}
                          >
                            Unclaimed Public Event Listing
                          </span>
                        ) : null}
                      </div>
                      <h3 style={{ margin: '0 0 4px', fontSize: '18px', fontWeight: 800 }}>
                        {bar.event_title || 'Free Bar Poker League Night'}
                      </h3>
                      <div style={{ fontSize: '13px', color: '#94a3b8' }}>
                        {bar.cobrand_vendor_name
                          ? `Hosted By ${bar.cobrand_vendor_name}`
                          : `Up To ${Number(bar.max_seats || 27)} Free-To-Play Seats`}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <Link
                        href={`/league/${encodeURIComponent(bar.table_code)}`}
                        style={{
                          flex: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '42px',
                          borderRadius: '10px',
                          background: '#1d4ed8',
                          color: '#f8fafc',
                          textDecoration: 'none',
                          fontWeight: 800,
                          fontSize: '13px',
                        }}
                      >
                        Season Standings
                      </Link>
                      <Link
                        href={`/table-scan/${encodeURIComponent(bar.table_code)}`}
                        style={{
                          flex: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '42px',
                          borderRadius: '10px',
                          border: '1px solid rgba(148, 184, 224, 0.3)',
                          background: '#0c192e',
                          color: '#38bdf8',
                          textDecoration: 'none',
                          fontWeight: 800,
                          fontSize: '13px',
                        }}
                      >
                        Door Check-In
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {/* VERIFIED CHARITY & CASINO-NIGHT EQUIPMENT PARTNERS SPOTLIGHT */}
        <section
          aria-label="Verified Charity And Casino-Night Equipment Partners"
          data-testid="verified-charity-partners-spotlight"
          style={{
            marginBottom: '26px',
            background: '#081121',
            border: '1px solid rgba(56, 189, 248, 0.38)',
            borderRadius: '18px',
            padding: '22px',
            display: 'grid',
            gap: '16px',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <div style={{ maxWidth: '720px' }}>
              <div
                style={{
                  fontSize: '11.5px',
                  fontWeight: 800,
                  color: '#38bdf8',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  marginBottom: '4px',
                }}
              >
                {'Turnkey Tables, Certified Dealers & Co-Branded Smart TV Clocks'}
              </div>
              <h2 style={{ margin: '0 0 6px', fontSize: '20px', fontWeight: 900, color: '#f8fafc' }}>
                Verified Charity &amp; Casino-Night Equipment Partners
              </h2>
              <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
                {'Book Experienced Casino-Night Rental Fleets Pre-Equipped With Smarter.Poker Co-Branded 4K Projector Clocks, Donor Seat Check-In QR Tents, And Table Sponsorship Displays.'}
              </p>
            </div>

            <Link
              href="/start/casino-vendor"
              data-testid="charity-partner-get-listed-link"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '46px',
                padding: '10px 16px',
                borderRadius: '12px',
                border: '1px solid #10b981',
                background: 'rgba(16, 185, 129, 0.16)',
                color: '#34d399',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '13px',
              }}
            >
              {'Run A Casino-Night Rental Company? Get Listed Free With Co-Branded Smart TV Clocks'}
            </Link>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
              gap: '12px',
            }}
          >
            {verifiedPartnersToDisplay.map((partner) => (
              <article
                key={partner.id}
                style={{
                  background: '#060d1a',
                  border: '1px solid rgba(148, 184, 224, 0.26)',
                  borderRadius: '14px',
                  padding: '16px',
                  display: 'grid',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      padding: '3px 9px',
                      borderRadius: '999px',
                      background: 'rgba(56, 189, 248, 0.15)',
                      color: '#38bdf8',
                      fontSize: '11px',
                      fontWeight: 800,
                    }}
                  >
                    {partner.badge}
                  </span>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#10b981' }}>
                    {partner.coverage}
                  </span>
                </div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#f8fafc' }}>
                  {partner.name}
                </h3>
                <div style={{ fontSize: '12.5px', color: '#cbd5e1', lineHeight: 1.45 }}>
                  {partner.fleetSummary}
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* #16: ZERO-RESULT OR COMPACT CITY DEMAND CAPTURE CARD */}
        <section
          aria-label="Local City Charity And Bar Poker Demand Alerts"
          data-testid={
            filteredCharities.length + filteredBarLeagues.length === 0
              ? 'charity-zero-result-city-demand-card'
              : 'charity-footer-city-demand-card'
          }
          style={{
            marginBottom: '24px',
            background: '#081121',
            border:
              filteredCharities.length + filteredBarLeagues.length === 0
                ? '2px solid #10b981'
                : '1px solid rgba(56, 189, 248, 0.36)',
            borderRadius: '18px',
            padding: '20px',
            display: 'grid',
            gap: '12px',
            minWidth: 0,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
            <div>
              <div style={{ fontSize: '17px', fontWeight: 900, color: '#f8fafc' }}>
                {"Don't See Your City Yet? Get Local Game Alerts"}
              </div>
              <div style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '3px' }}>
                Get Notified When Verified Nonprofit Poker Galas Or Free Pub Leagues Launch In Your City.
              </div>
            </div>
            <a
              href="/hub/club-arena"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '42px',
                padding: '0 16px',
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
              placeholder="Your City (Dallas)"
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
              {STATE_CHARITY_GUIDES.map((g) => (
                <option key={g.code} value={g.code}>
                  {g.code}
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
                background: '#10b981',
                color: '#060d1a',
                fontWeight: 900,
                fontSize: '13.5px',
                cursor: demandSubmitting ? 'wait' : 'pointer',
              }}
            >
              {demandSubmitting ? 'Requesting...' : 'Get Local Game Alerts'}
            </button>
          </form>

          <div style={{ fontSize: '11.5px', color: '#94a3b8', lineHeight: 1.45 }}>
            By Entering A Mobile Number, You Consent To Automated SMS Local Game &amp; Seat Alerts From Smarter.Poker. Msg &amp; Data Rates May Apply. Reply STOP Anytime To Opt Out.
          </div>

          {demandError ? (
            <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>{demandError}</div>
          ) : null}
          {demandResult ? (
            <div role="status" style={{ fontSize: '13.5px', fontWeight: 900, color: '#10b981' }}>
              {`${demandResult.playerRequestCount} Local ${
                demandResult.playerRequestCount === 1 ? 'Player' : 'Players'
              } Waiting In ${demandResult.city}`}
            </div>
          ) : null}
        </section>

        {/* 50-STATE CHARITY LAW & STRUCTURE GUIDES */}
        <section
          style={{
            background: '#081121',
            border: '1px solid rgba(148, 184, 224, 0.28)',
            borderRadius: '18px',
            padding: '22px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
              marginBottom: '14px',
            }}
          >
            <div>
              <h2 style={{ margin: '0 0 4px', fontSize: '20px', fontWeight: 900 }}>
                State Charitable Gaming Law &amp; Structure Guides
              </h2>
              <p style={{ margin: 0, fontSize: '13px', color: '#94a3b8' }}>
                {CHARITY_COMPLIANCE_DISCLAIMER}
              </p>
            </div>

            <Link
              href="/guides/charity-poker-by-state"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '42px',
                padding: '0 16px',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.38)',
                background: '#0c192e',
                color: '#38bdf8',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '13px',
              }}
            >
              View All 51 State Guides
            </Link>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
              gap: '12px',
            }}
          >
            {stateGuidesToDisplay.map((g) => (
              <Link
                key={g.code}
                href={`/guides/charity-poker-by-state/${g.slug}`}
                style={{
                  background: '#060d1a',
                  border: '1px solid rgba(148, 184, 224, 0.24)',
                  borderRadius: '12px',
                  padding: '14px',
                  textDecoration: 'none',
                  color: '#f8fafc',
                  display: 'grid',
                  gap: '6px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <strong style={{ fontSize: '15px' }}>{`${g.name} (${g.code})`}</strong>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      color: g.recommendedPrizeMode === 'prize_in_kind' ? '#38bdf8' : '#10b981',
                    }}
                  >
                    {g.recommendedPrizeMode === 'prize_in_kind' ? 'Prize-In-Kind' : 'Cash Split'}
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: '#94a3b8', lineHeight: 1.4 }}>
                  {g.agencyName}
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
