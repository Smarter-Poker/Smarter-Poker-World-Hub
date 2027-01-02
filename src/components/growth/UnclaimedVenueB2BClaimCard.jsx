import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { estimateMetroActivePlayerDemand } from '../../lib/growth/structureSheetImporter.mjs';

export default function UnclaimedVenueB2BClaimCard({
  venueId = null,
  venueName = '',
  venueSlug = '',
  city = '',
  state = '',
  pokerTables = 8,
  initialPlayerRequestCount = null,
}) {
  const mountedAtRef = useRef(Date.now());
  const [contactInput, setContactInput] = useState('');
  const [commanderDemoRequested, setCommanderDemoRequested] = useState(true);
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [claimResult, setClaimResult] = useState(null);

  const [playerRequestCount, setPlayerRequestCount] = useState(
    Number.isFinite(Number(initialPlayerRequestCount)) && Number(initialPlayerRequestCount) >= 0
      ? Math.round(Number(initialPlayerRequestCount))
      : 0
  );
  const [requestingWaitlist, setRequestingWaitlist] = useState(false);
  const [playerRequestedDone, setPlayerRequestedDone] = useState(false);
  const [playerDemandError, setPlayerDemandError] = useState('');

  const cleanName = String(venueName || '').trim();
  const cleanSlug = String(venueSlug || '').trim();
  const cleanCity = String(city || '').trim();
  const cleanState = String(state || '').trim().toUpperCase();
  const resolvedTableCount = Number(pokerTables) > 0 ? Math.round(Number(pokerTables)) : 8;
  const localDemand = useMemo(
    () =>
      estimateMetroActivePlayerDemand({
        city: cleanCity,
        state: cleanState,
        tableCount: resolvedTableCount,
      }),
    [cleanCity, cleanState, resolvedTableCount]
  );

  useEffect(() => {
    if (initialPlayerRequestCount !== null && initialPlayerRequestCount !== undefined) return undefined;
    if (!cleanSlug || typeof fetch !== 'function') return undefined;
    let cancelled = false;
    fetch(`/api/growth/venue-demand?venueSlug=${encodeURIComponent(cleanSlug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (cancelled || !body?.ok) return;
        if (Number.isFinite(Number(body.playerRequestCount))) {
          setPlayerRequestCount(Math.max(0, Math.round(Number(body.playerRequestCount))));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [cleanSlug, initialPlayerRequestCount]);

  const handleRequestLiveWaitlist = async () => {
    if (requestingWaitlist || playerRequestedDone) return;
    setRequestingWaitlist(true);
    setPlayerDemandError('');
    try {
      const res = await fetch('/api/growth/venue-demand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId: venueId || undefined,
          venueSlug: cleanSlug || (venueId ? `venue-${venueId}` : 'local-poker-room'),
          venueName: cleanName || 'Listed Poker Room',
          city: cleanCity || 'Local Area',
          state: /^[A-Z]{2}$/.test(cleanState) ? cleanState : undefined,
          honeypot,
          website_url: honeypot,
          elapsedMs: Math.max(1600, Date.now() - mountedAtRef.current),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body?.ok === false) {
        setPlayerDemandError(body?.error || 'Unable To Record Waitlist Request Right Now.');
        return;
      }
      const nextCount = Number.isFinite(Number(body.playerRequestCount))
        ? Math.max(1, Math.round(Number(body.playerRequestCount)))
        : playerRequestCount + 1;
      setPlayerRequestCount(nextCount);
      setPlayerRequestedDone(true);
    } catch {
      setPlayerDemandError('Network Error Recording Player Waitlist Request.');
    } finally {
      setRequestingWaitlist(false);
    }
  };

  const personalizedPreviewHref = useMemo(() => {
    const slugOrId = cleanSlug || (venueId ? String(venueId) : '');
    return slugOrId ? `/preview/${encodeURIComponent(slugOrId)}` : '/club-commander/demo';
  }, [cleanSlug, venueId]);

  const fullClubSetupHref = useMemo(
    () =>
      `/start/poker-club?venue=${encodeURIComponent(cleanSlug)}&city=${encodeURIComponent(
        cleanCity
      )}&state=${encodeURIComponent(cleanState)}&q=${encodeURIComponent(cleanName)}`,
    [cleanSlug, cleanCity, cleanState, cleanName]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    const rawContact = contactInput.trim();
    if (!rawContact) {
      setErrorMsg('Enter A Work Email Address Or Mobile Phone Number To Claim.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    const isEmail = rawContact.includes('@');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 1,
          vertical: 'poker_clubs',
          roleType: 'club_manager',
          email: isEmail ? rawContact : '',
          phone: isEmail ? '' : rawContact,
          smsOptIn: !isEmail,
          onlineOptIn: true,
          organizationName: cleanName || 'Listed Poker Room',
          venueName: cleanName || undefined,
          venueSlug: cleanSlug || undefined,
          city: cleanCity || undefined,
          state: cleanState || undefined,
          tableCount: resolvedTableCount,
          honeypot,
          website_url: honeypot,
          elapsedMs: Math.max(1500, Date.now() - mountedAtRef.current),
          utmSource: 'world_hub_venue_page',
          utmMedium: 'unclaimed_venue_card',
          utm_source: 'world_hub_venue_page',
          utm_medium: 'unclaimed_venue_card',
          landingPath:
            typeof window !== 'undefined' ? window.location.pathname : '/poker-rooms',
          toolConfig: {
            matchedVenueId: venueId || null,
            matchedVenueSlug: cleanSlug || null,
            commanderDemoRequested: Boolean(commanderDemoRequested),
          },
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setErrorMsg(body?.error || 'Could Not Submit Venue Claim Request. Please Check Contact.');
        return;
      }
      setClaimResult({
        tableCode: body.tableCode || '',
        // Only what the server saved. Ticking the box is not the same as a saved request.
        demoAsked: Boolean(commanderDemoRequested),
        demoSaved: body.demoRequested === true,
      });
    } catch {
      setErrorMsg('Network Error Submitting Room Claim. Use Full Club Setup Kit Below.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Claim And Manage This Poker Room"
      data-testid="unclaimed-venue-b2b-claim-card"
      style={{
        background: '#081121',
        border: '1.5px solid rgba(56, 189, 248, 0.42)',
        borderRadius: '14px',
        padding: '20px',
        marginBottom: '22px',
        display: 'grid',
        gap: '14px',
        minWidth: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        <div style={{ minWidth: 0, flex: '1 1 320px' }}>
          <div
            style={{
              fontSize: '11.5px',
              fontWeight: 900,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#7dd3fc',
              marginBottom: '4px',
            }}
          >
            Official Venue Management &amp; Club Commander Suite
          </div>
          <h2 style={{ margin: '0 0 6px', fontSize: '20px', fontWeight: 900, color: '#f8fafc' }}>
            {`Own Or Manage ${cleanName || 'This Poker Room'}?`}
          </h2>
          <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.55 }}>
            Activate Your Complimentary Directory Listing, 4K TV Tournament Clock, Local Player Demand Alerts, And 1-Click Live Sample Floor Preview For {[cleanCity, cleanState].filter(Boolean).join(', ') || 'Your Floor'}.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <a
            href="https://commander.smarter.poker/commander/demo"
            data-testid="unclaimed-venue-live-jaqk-link"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 14px',
              borderRadius: '10px',
              border: '1px solid rgba(56, 189, 248, 0.5)',
              background: 'rgba(56, 189, 248, 0.16)',
              color: '#7dd3fc',
              textDecoration: 'none',
              fontWeight: 900,
              fontSize: '13px',
              whiteSpace: 'nowrap',
            }}
          >
            Launch 24/7 Live Club JAQK Sample Floor
          </a>

          <Link
            href={personalizedPreviewHref}
            prefetch={false}
            data-testid="unclaimed-venue-personalized-preview-link"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 14px',
              borderRadius: '10px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: '#0c192e',
              color: '#38bdf8',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '13px',
              whiteSpace: 'nowrap',
            }}
          >
            Manage This Room? Preview Your Live Floor
          </Link>

          <Link
            href={fullClubSetupHref}
            prefetch={false}
            data-testid="unclaimed-venue-full-setup-link"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 16px',
              borderRadius: '10px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: '#1d4ed8',
              color: '#f8fafc',
              textDecoration: 'none',
              fontWeight: 900,
              fontSize: '13.5px',
              whiteSpace: 'nowrap',
            }}
          >
            Full Club Setup Kit
          </Link>
        </div>
      </div>

      {/* HYPER-LOCAL 25-MILE DEMAND PROOF BANNER */}
      <div
        data-testid="unclaimed-venue-25mi-demand"
        style={{
          background: '#050d1a',
          border: '1px solid rgba(56, 189, 248, 0.4)',
          borderRadius: '12px',
          padding: '10px 14px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <span style={{ fontSize: '12.5px', fontWeight: 800, color: '#e2e8f0' }}>
          {localDemand.demandHeadline}
        </span>
        <span style={{ fontSize: '12px', fontWeight: 900, color: '#7dd3fc' }}>
          {`${localDemand.activePlayers25Mi.toLocaleString()} Active Players (25 Mi)`}
        </span>
      </div>

      {/* PLAYER-DRIVEN DEMAND SIEGE BAR: 1-TAP LIVE WAITLIST REQUEST */}
      <div
        data-testid="unclaimed-venue-player-demand-bar"
        style={{
          background: '#060d1a',
          border: '1px solid rgba(56, 189, 248, 0.36)',
          borderRadius: '12px',
          padding: '12px 14px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
        }}
      >
        <div style={{ display: 'grid', gap: '2px' }}>
          <div style={{ fontSize: '13.5px', fontWeight: 900, color: '#f8fafc' }}>
            Play Here? Ask Management To Turn On Live Mobile Waitlists
          </div>
          <div
            data-testid="unclaimed-venue-demand-counter"
            style={{ fontSize: '12.5px', fontWeight: 800, color: '#7dd3fc' }}
          >
            {playerRequestCount > 0
              ? `${playerRequestCount} Local Player${playerRequestCount === 1 ? '' : 's'} Requested Live Waitlist At ${cleanName || 'This Room'}`
              : `Be The First Local Player To Request Live Mobile Waitlists At ${cleanName || 'This Room'}`}
          </div>
          {playerDemandError ? (
            <div role="alert" style={{ fontSize: '12px', fontWeight: 800, color: '#fca5a5' }}>
              {playerDemandError}
            </div>
          ) : null}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            disabled={requestingWaitlist || playerRequestedDone}
            onClick={handleRequestLiveWaitlist}
            data-testid="request-live-waitlist-btn"
            aria-label="Request Live Waitlist At This Room"
            style={{
              minHeight: '44px',
              padding: '0 16px',
              borderRadius: '10px',
              border: playerRequestedDone ? '1px solid #7dd3fc' : 'none',
              background: playerRequestedDone ? 'rgba(56, 189, 248, 0.18)' : '#38bdf8',
              color: playerRequestedDone ? '#7dd3fc' : '#060d1a',
              fontWeight: 900,
              fontSize: '13.5px',
              cursor: requestingWaitlist ? 'wait' : playerRequestedDone ? 'default' : 'pointer',
            }}
          >
            {playerRequestedDone
              ? `Live Mobile Waitlists Requested (${playerRequestCount})`
              : requestingWaitlist
                ? 'Recording Request...'
                : 'Request Live Mobile Waitlists At This Room'}
          </button>

          {playerRequestedDone ? (
            <a
              href="/hub/club-arena/?rescue=1&format=NLH&players=9&horses=1"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                background: '#0c192e',
                color: '#38bdf8',
                fontWeight: 800,
                fontSize: '12.5px',
                textDecoration: 'none',
              }}
            >
              Play Free Online While Waiting
            </a>
          ) : null}
        </div>
      </div>

      {claimResult ? (
        <div
          role="status"
          data-testid="unclaimed-venue-claim-success"
          style={{
            background: 'rgba(56, 189, 248, 0.16)',
            border: '1px solid #7dd3fc',
            borderRadius: '12px',
            padding: '14px 16px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#f8fafc' }}>
            {`Room Claim Queued${claimResult.tableCode ? ` (Floor Code: ${claimResult.tableCode})` : ''}${
              claimResult.demoSaved ? ' · Club Commander Demo Requested' : ''
            }!`}
          </div>
          {claimResult.demoAsked && !claimResult.demoSaved ? (
            <div role="alert" style={{ flex: '1 1 100%', fontSize: '13.5px', color: '#fca5a5' }}>
              Your Demo Request Was Not Saved. <Link href="/club-commander/demo#ask-for-a-demo" style={{ color: '#7dd3fc' }}>Ask For A Demo Here</Link>
            </div>
          ) : null}
          <Link
            href={fullClubSetupHref}
            prefetch={false}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '40px',
              padding: '0 14px',
              borderRadius: '8px',
              background: '#0369a1',
              color: '#ffffff',
              textDecoration: 'none',
              fontWeight: 900,
              fontSize: '13px',
            }}
          >
            Open Club Floor Sandbox
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '10px', minWidth: 0 }}>
          <input
            type="text"
            name="website_url"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            style={{ position: 'absolute', left: -9999, opacity: 0, width: 0, height: 0 }}
          />

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
              gap: '10px',
              alignItems: 'center',
            }}
          >
            <input
              type="text"
              value={contactInput}
              onChange={(e) => setContactInput(e.target.value)}
              placeholder="Work Email Or Mobile Phone"
              aria-label="Work Email Or Mobile Phone"
              style={{
                width: '100%',
                minHeight: '46px',
                borderRadius: '10px',
                border: '1px solid rgba(148, 184, 224, 0.32)',
                background: '#060d1a',
                color: '#f8fafc',
                padding: '0 14px',
                fontSize: '16px',
                boxSizing: 'border-box',
              }}
            />

            <button
              type="submit"
              disabled={submitting}
              data-testid="unclaimed-venue-claim-submit"
              style={{
                minHeight: '46px',
                padding: '0 18px',
                borderRadius: '10px',
                border: 'none',
                background: '#0369a1',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '14px',
                cursor: submitting ? 'wait' : 'pointer',
              }}
            >
              {submitting ? 'Activating Room Claim...' : 'Claim Room & Unlock Live Tools'}
            </button>
          </div>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '10px',
              fontSize: '13px',
              fontWeight: 700,
              color: '#cbd5e1',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={commanderDemoRequested}
              onChange={(e) => setCommanderDemoRequested(e.target.checked)}
              style={{ width: '18px', height: '18px', accentColor: '#7dd3fc', fontSize: '16px' }}
            />
            <span>Request 15-Min Club Commander Walkthrough</span>
          </label>

          {errorMsg ? (
            <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
              {errorMsg}
            </div>
          ) : null}
        </form>
      )}
    </section>
  );
}
