import React, { useState, useEffect } from 'react';
import Link from 'next/link';

/**
 * ThinGeoDemandCaptureCard
 * ============================================================================
 * Renders inside /hub/daily-tournaments when a player's filtered tournament
 * results count is <= 2 (and not initial loading), offering 3 instant paths:
 *   1. 1-Tap Local Game Alert Signup -> POST /api/growth/venue-demand ({ city, state, email })
 *   2. Play Online Right Now In Club Arena -> /hub/club-arena/?warmup=1&format=NLH&players=9&horses=1
 *   3. Host Your Own Home Game Or Bar League -> /start/home-game?state=<ST>&city=<City>
 *
 * House style: Title Case, zero em/en dashes, WCAG AA >= 4.5:1 contrast, >= 44px targets.
 */
export default function ThinGeoDemandCaptureCard({
  stateCode = '',
  stateName = '',
  city = '',
  resultCount = 0,
}) {
  const cleanPropState = String(stateCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 2);
  const validState = /^[A-Z]{2}$/.test(cleanPropState) ? cleanPropState : '';
  const cleanPropCity = String(city || '')
    .replace(/[\u2013\u2014]/g, '-')
    .trim()
    .slice(0, 80);

  const [cityInput, setCityInput] = useState(cleanPropCity);
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedDemand, setSavedDemand] = useState(null);

  useEffect(() => {
    setCityInput(cleanPropCity);
  }, [cleanPropCity]);

  const activeCity = cityInput.trim() || cleanPropCity;
  const locationLabel =
    activeCity && validState
      ? `${activeCity}, ${validState}`
      : activeCity
        ? activeCity
        : stateName
          ? stateName
          : validState || 'Your Area';

  const hostParams = new URLSearchParams();
  if (validState) hostParams.set('state', validState);
  if (activeCity) hostParams.set('city', activeCity);
  const hostHomeGameHref = hostParams.toString()
    ? `/start/home-game?${hostParams.toString()}`
    : '/start/home-game';

  const handleAlertSignup = async (e) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Enter A Valid Email Address For Local Game Alerts.');
      return;
    }
    const effectiveCity =
      activeCity ||
      (stateName
        ? `${stateName} Area`
        : validState
          ? `${validState} Area`
          : 'United States');

    setSubmitting(true);
    setErrorMsg('');
    try {
      const payload = {
        city: effectiveCity,
        state: validState || undefined,
        email: trimmedEmail,
      };
      const res = await fetch('/api/growth/venue-demand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setErrorMsg(data?.error || 'Could Not Save Local Game Alert Right Now. Please Try Again.');
        return;
      }
      setSavedDemand({
        city: data.city || effectiveCity,
        state: data.state || validState,
        playerRequestCount: Math.max(1, Number(data.playerRequestCount || 1)),
      });
    } catch {
      setErrorMsg('Network Error Saving Local Game Alert. Please Try Again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Local Poker Demand And Instant Action Paths"
      data-testid="thin-geo-demand-capture-card"
      style={{
        marginTop: '18px',
        marginBottom: '18px',
        padding: '20px',
        borderRadius: '12px',
        border: '1px solid rgba(56, 189, 248, 0.38)',
        background: 'linear-gradient(160deg, rgba(12, 26, 46, 0.96) 0%, rgba(7, 17, 31, 0.98) 100%)',
        color: '#f8fafc',
        boxShadow: '0 10px 26px rgba(2, 6, 23, 0.55)',
      }}
    >
      <div style={{ marginBottom: '14px' }}>
        <div
          style={{
            fontSize: '12px',
            fontWeight: 700,
            color: '#7dd3fc',
            letterSpacing: '0.02em',
            marginBottom: '4px',
          }}
        >
          {resultCount === 0
            ? 'Zero Scheduled Live Tournaments Matched This Filter'
            : `Only ${resultCount} Scheduled Live Tournament${resultCount === 1 ? '' : 's'} Matched This Filter`}
        </div>
        <h2
          style={{
            margin: '0 0 6px',
            fontSize: '20px',
            lineHeight: 1.25,
            fontWeight: 800,
            color: '#f8fafc',
          }}
        >
          Want More Live Or Online Action Near {locationLabel}?
        </h2>
        <p
          style={{
            margin: 0,
            fontSize: '14px',
            lineHeight: 1.55,
            color: '#cbd5e1',
          }}
        >
          Request New Nightly Tournaments And Bar Leagues In {locationLabel}, Jump Into An Instant 9-Max Warmup Table, Or Launch Your Own Local Game Night At Zero Cost.
        </p>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
          gap: '14px',
          alignItems: 'stretch',
        }}
      >
        {/* Path 1: 1-Tap Local Game Alert Signup */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '10px',
            padding: '14px',
            borderRadius: '10px',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            background: 'rgba(15, 23, 42, 0.88)',
          }}
        >
          <div>
            <h3 style={{ margin: '0 0 6px', fontSize: '15px', fontWeight: 800, color: '#e0f2fe' }}>
              1-Tap Local Game Alert Signup
            </h3>
            <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.5, color: '#cbd5e1' }}>
              Vote For More Live Poker Rooms And Get Notified When Nightly Tournaments Or Pub Leagues Open Near {locationLabel}.
            </p>
          </div>

          {savedDemand ? (
            <div
              role="status"
              data-testid="thin-geo-demand-success"
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(52, 211, 153, 0.45)',
                background: 'rgba(6, 78, 59, 0.5)',
                color: '#d1fae5',
                fontSize: '13px',
                fontWeight: 600,
                lineHeight: 1.45,
              }}
            >
              Local Alert Active For {savedDemand.city}
              {savedDemand.state ? `, ${savedDemand.state}` : ''} ({savedDemand.playerRequestCount} Local Player Signal
              {savedDemand.playerRequestCount === 1 ? '' : 's'} Recorded).
            </div>
          ) : (
            <form
              onSubmit={handleAlertSignup}
              style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
            >
              {!cleanPropCity && (
                <label style={{ display: 'grid', gap: '4px', fontSize: '12px', fontWeight: 600, color: '#cbd5e1' }}>
                  <span>City (Optional)</span>
                  <input
                    type="text"
                    aria-label="City For Local Game Alerts"
                    placeholder="Enter Your City"
                    value={cityInput}
                    onChange={(e) => setCityInput(e.target.value)}
                    style={{
                      minHeight: '44px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: '1px solid rgba(148, 163, 184, 0.4)',
                      background: '#091323',
                      color: '#f8fafc',
                      fontSize: '14px',
                    }}
                  />
                </label>
              )}
              <label style={{ display: 'grid', gap: '4px', fontSize: '12px', fontWeight: 600, color: '#cbd5e1' }}>
                <span>Email For Local Nightly Game Alerts</span>
                <input
                  type="email"
                  required
                  aria-label="Email For Local Game Alerts"
                  data-testid="thin-geo-demand-email-input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  style={{
                    minHeight: '44px',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid rgba(148, 163, 184, 0.4)',
                    background: '#091323',
                    color: '#f8fafc',
                    fontSize: '14px',
                  }}
                />
              </label>
              {errorMsg && (
                <p role="alert" style={{ margin: 0, fontSize: '12px', fontWeight: 600, color: '#fca5a5' }}>
                  {errorMsg}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting}
                data-testid="thin-geo-demand-submit-btn"
                style={{
                  minHeight: '44px',
                  padding: '0 14px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#0369a1',
                  color: '#ffffff',
                  fontSize: '13px',
                  fontWeight: 800,
                  cursor: submitting ? 'wait' : 'pointer',
                  opacity: submitting ? 0.75 : 1,
                }}
              >
                {submitting ? 'Activating Local Alert...' : 'Notify Me When Games Launch'}
              </button>
            </form>
          )}
        </div>

        {/* Path 2: Play Online Right Now In Club Arena */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '10px',
            padding: '14px',
            borderRadius: '10px',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            background: 'rgba(15, 23, 42, 0.88)',
          }}
        >
          <div>
            <h3 style={{ margin: '0 0 6px', fontSize: '15px', fontWeight: 800, color: '#e0f2fe' }}>
              Play Online Right Now In Club Arena
            </h3>
            <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.5, color: '#cbd5e1' }}>
              Take An Instant 9-Max No-Limit Holdem Seat With Play-Credit AI Opponents Straight From Your Browser With Zero App Download.
            </p>
          </div>
          <Link
            href="/hub/club-arena/?warmup=1&format=NLH&players=9&horses=1"
            data-testid="thin-geo-play-club-arena-link"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 14px',
              borderRadius: '8px',
              background: '#0369a1',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 800,
              textDecoration: 'none',
              textAlign: 'center',
            }}
          >
            Play Online Right Now In Club Arena
          </Link>
        </div>

        {/* Path 3: Host Your Own Home Game Or Bar League */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '10px',
            padding: '14px',
            borderRadius: '10px',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            background: 'rgba(15, 23, 42, 0.88)',
          }}
        >
          <div>
            <h3 style={{ margin: '0 0 6px', fontSize: '15px', fontWeight: 800, color: '#e0f2fe' }}>
              Host Your Own Home Game Or Bar League
            </h3>
            <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.5, color: '#cbd5e1' }}>
              Launch A Full-Screen Smart TV Blind Clock, Printable 4-Up QR Table Tents, And Automated Season Standings For {locationLabel}.
            </p>
          </div>
          <Link
            href={hostHomeGameHref}
            data-testid="thin-geo-host-home-game-link"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 14px',
              borderRadius: '8px',
              border: '1px solid rgba(125, 211, 252, 0.5)',
              background: 'rgba(12, 34, 61, 0.95)',
              color: '#f8fafc',
              fontSize: '13px',
              fontWeight: 800,
              textDecoration: 'none',
              textAlign: 'center',
            }}
          >
            Host Your Own Home Game Or Bar League
          </Link>
        </div>
      </div>
    </section>
  );
}
