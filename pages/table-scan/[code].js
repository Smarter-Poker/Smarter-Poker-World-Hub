import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { supabase } from '../../src/lib/supabase';
import { isClubArenaHref } from '../../src/lib/clubArenaNav.mjs';
import {
  buildGroupChatInviteLinks,
  normalizeGrowthLang,
} from '../../src/lib/growth/pokerLeadEngine.mjs';

const OFFLINE_SCAN_QUEUE_KEY = 'sp_offline_table_scans_v1';

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function readOfflineQueue() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_SCAN_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 3) : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(items) {
  if (typeof window === 'undefined') return;
  try {
    if (!items || items.length === 0) {
      window.localStorage.removeItem(OFFLINE_SCAN_QUEUE_KEY);
    } else {
      window.localStorage.setItem(OFFLINE_SCAN_QUEUE_KEY, JSON.stringify(items.slice(0, 3)));
    }
  } catch {
    /* ignore restricted storage */
  }
}

export default function TableScanCheckInPage() {
  const router = useRouter();
  const mountedAtRef = useRef(Date.now());
  const [lang, setLang] = useState('en');
  const [honeypot, setHoneypot] = useState('');

  const [loading, setLoading] = useState(true);
  const [table, setTable] = useState(null);
  const [showAllLevels, setShowAllLevels] = useState(false);

  // Live Synchronized Pocket Blind Clock State
  const [liveClockActive, setLiveClockActive] = useState(false);
  const [clockLevelNum, setClockLevelNum] = useState(1);
  const [clockSecondsLeft, setClockSecondsLeft] = useState(1200);
  const [clockPaused, setClockPaused] = useState(true);
  const [podiumWinners, setPodiumWinners] = useState([]);
  const [clubArenaRescueUrl, setClubArenaRescueUrl] = useState('');

  // Fast 1-Tap Check-In & RSVP Toggle State
  const [contactInput, setContactInput] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [preferredGame, setPreferredGame] = useState('NLH');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [onlineOptIn, setOnlineOptIn] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');
  const [checkInDone, setCheckInDone] = useState(null);
  const [queuedOfflineNotice, setQueuedOfflineNotice] = useState('');
  const [rsvpState, setRsvpState] = useState('IN');
  const [rsvpUpdating, setRsvpUpdating] = useState(false);

  const rawCode = typeof router.query.code === 'string' ? router.query.code.trim().toUpperCase() : '';
  const activeCode = table?.tableCode || rawCode || '';

  const isEs = lang === 'es';
  const isPt = lang === 'pt';
  const tr = (enText, esText, ptText) => (isEs ? esText : isPt ? ptText || esText : enText);

  const applyIncomingClockState = useCallback((rawClock) => {
    if (!rawClock || typeof rawClock !== 'object') return;
    setLiveClockActive(true);

    const lvlNum = Number(
      rawClock.current_level ??
        rawClock.currentLevel ??
        (rawClock.levelIndex !== undefined ? Number(rawClock.levelIndex) + 1 : 1)
    );
    if (Number.isFinite(lvlNum) && lvlNum >= 1) {
      setClockLevelNum(lvlNum);
    }

    const paused = Boolean(rawClock.is_paused ?? rawClock.isPaused ?? true);
    setClockPaused(paused);

    const baseSecs = Number(
      rawClock.remaining_seconds ?? rawClock.remainingSeconds ?? rawClock.secondsLeft ?? 1200
    );
    const startedAtRaw = rawClock.level_started_at ?? rawClock.levelStartedAt ?? null;
    if (!paused && startedAtRaw) {
      const startedMs = Date.parse(startedAtRaw);
      const elapsed = Number.isFinite(startedMs)
        ? Math.max(0, Math.floor((Date.now() - startedMs) / 1000))
        : 0;
      setClockSecondsLeft(Math.max(0, baseSecs - elapsed));
    } else if (Number.isFinite(baseSecs)) {
      setClockSecondsLeft(Math.max(0, baseSecs));
    }

    const winners = rawClock.podium_winners ?? rawClock.podiumWinners;
    if (Array.isArray(winners)) {
      setPodiumWinners(winners);
    }

    const rescue = rawClock.club_arena_rescue_url ?? rawClock.clubArenaRescueUrl;
    if (typeof rescue === 'string') {
      setClubArenaRescueUrl(rescue);
    }

    const incomingBlinds = rawClock.blind_structure ?? rawClock.blindStructure;
    if (Array.isArray(incomingBlinds) && incomingBlinds.length > 0) {
      setTable((prev) => (prev ? { ...prev, blindLevels: incomingBlinds } : prev));
    }
  }, []);

  const loadTable = useCallback(
    async (codeStr) => {
      if (!codeStr) return;
      setLoading(true);
      try {
        const res = await fetch(`/api/growth/table-scan?code=${encodeURIComponent(codeStr)}`);
        const body = await res.json().catch(() => ({}));
        if (res.ok && body.ok && body.table) {
          setTable(body.table);
          if (body.table.preferredGame) {
            setPreferredGame(body.table.preferredGame);
          }
          if (body.table.clubArenaRescueUrl) {
            setClubArenaRescueUrl(body.table.clubArenaRescueUrl);
          }
          const lc = body.liveClock || body.table.liveClock;
          if (lc) {
            applyIncomingClockState(lc);
          }
        }
      } catch {
        /* fallback gracefully offline */
      } finally {
        setLoading(false);
      }
    },
    [applyIncomingClockState]
  );

  // Flush queued offline basement check-ins on reconnect (`window.addEventListener('online')`)
  const flushOfflineQueue = useCallback(async () => {
    const queued = readOfflineQueue();
    if (queued.length === 0) return;
    const remaining = [];
    for (let retryIdx = 0; retryIdx < queued.length && retryIdx < 3; retryIdx += 1) {
      const item = queued[retryIdx];
      try {
        const res = await fetch('/api/growth/table-scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
        });
        const body = await res.json().catch(() => ({}));
        if (res.ok && body.ok) {
          setCheckInDone(body);
          setQueuedOfflineNotice('');
        } else if (res.status >= 500) {
          remaining.push(item);
        }
      } catch {
        remaining.push(item);
      }
    }
    writeOfflineQueue(remaining);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onOnline = () => {
      void flushOfflineQueue();
    };
    window.addEventListener('online', onOnline);
    if (window.navigator?.onLine !== false) {
      void flushOfflineQueue();
    }
    return () => window.removeEventListener('online', onOnline);
  }, [flushOfflineQueue]);

  useEffect(() => {
    if (!router.isReady) return;
    setLang(normalizeGrowthLang(router.query.lang));
    if (rawCode) {
      loadTable(rawCode);
    } else {
      setLoading(false);
    }
  }, [router.isReady, router.query.lang, rawCode, loadTable]);

  // Subscribe to Supabase Realtime broadcast channel `growth-clock:${activeCode}`
  useEffect(() => {
    if (!activeCode) return undefined;
    let channel = null;
    try {
      channel = supabase
        .channel(`growth-clock:${activeCode}`)
        .on('broadcast', { event: 'clock_state' }, (eventMsg) => {
          const payload = eventMsg?.payload || eventMsg;
          applyIncomingClockState(payload);
        })
        .subscribe();
    } catch {
      /* realtime unavailable */
    }
    return () => {
      if (channel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          /* ignore */
        }
      }
    };
  }, [activeCode, applyIncomingClockState]);

  // Local-only 1-second Pocket Blind Clock tick (ZERO network polling!)
  const blindLevels = Array.isArray(table?.blindLevels) ? table.blindLevels : [];

  useEffect(() => {
    if (!liveClockActive || clockPaused) return undefined;
    const timer = window.setInterval(() => {
      setClockSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        setClockLevelNum((lvlNum) => {
          const maxLvls = blindLevels.length || 12;
          const nextNum = Math.min(maxLvls, lvlNum + 1);
          const nextSpec = blindLevels[nextNum - 1];
          setClockSecondsLeft((nextSpec?.minutes || 20) * 60);
          return nextNum;
        });
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [liveClockActive, clockPaused, blindLevels]);

  const selectLanguage = (nextCode) => {
    const norm = normalizeGrowthLang(nextCode);
    setLang(norm);
    if (!router.isReady) return;
    const nextQuery = { ...router.query };
    if (norm === 'es' || norm === 'pt') nextQuery.lang = norm;
    else delete nextQuery.lang;
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
  };

  const parsedContact = useMemo(() => {
    const raw = contactInput.trim();
    if (raw.includes('@')) {
      return { email: raw, phone: '' };
    }
    return { email: '', phone: raw };
  }, [contactInput]);

  const handleCheckIn = async (e) => {
    e.preventDefault();
    if (!activeCode) return;
    setSubmitting(true);
    setSubmitError('');
    setEmailSuggestion('');

    const payload = {
      tableCode: activeCode,
      displayName: displayName.trim() || undefined,
      phone: parsedContact.phone,
      email: parsedContact.email,
      city: table?.city || undefined,
      preferredGame,
      smsOptIn,
      onlineOptIn,
      honeypot,
      website_url: honeypot,
      elapsedMs: Date.now() - mountedAtRef.current,
    };

    try {
      const res = await fetch('/api/growth/table-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) {
        if (body.suggestion) setEmailSuggestion(body.suggestion);
        setSubmitError(
          body.error ||
            tr(
              'Please Enter Your Mobile Number Or Email Address To Check In.',
              'Ingresa Tu Numero Celular O Correo Electronico Para Hacer Check-In.',
              'Informe Seu Celular Ou Email Para Fazer Check-In.'
            )
        );
        return;
      }
      setCheckInDone(body);
      setRsvpState('IN');
      setTable((prev) =>
        prev ? { ...prev, checkedInPlayers: Number(prev.checkedInPlayers || 0) + 1 } : prev
      );
    } catch {
      // Basement offline fallback: queue locally in `sp_offline_table_scans_v1`
      const currentQueue = readOfflineQueue();
      writeOfflineQueue([...currentQueue, payload]);
      setQueuedOfflineNotice(
        'Offline Basement Signal Detected: Your Seat Check-In Is Saved Locally And Will Sync Automatically Once Connection Returns.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRsvpToggle = async (nextRsvp) => {
    if (!activeCode || rsvpUpdating) return;
    setRsvpState(nextRsvp);
    setRsvpUpdating(true);
    const isGoingIn = nextRsvp === 'IN';
    try {
      await fetch('/api/growth/table-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'rsvp_toggle',
          tableCode: activeCode,
          playerPassCode: checkInDone?.playerPassCode || undefined,
          captureToken: checkInDone?.captureToken || undefined,
          seatStatus: isGoingIn ? 'confirmed' : 'declined',
          status: isGoingIn ? 'confirmed' : 'declined',
          rsvp: nextRsvp,
          phone: parsedContact.phone,
          email: parsedContact.email,
        }),
      });
      setTable((prev) => {
        if (!prev) return prev;
        const delta = isGoingIn ? 1 : -1;
        return {
          ...prev,
          checkedInPlayers: Math.max(0, Number(prev.checkedInPlayers || 0) + delta),
        };
      });
    } catch {
      /* keep local optimistic toggle */
    } finally {
      setRsvpUpdating(false);
    }
  };

  const checkedInCount = Number(table?.checkedInPlayers || 0);
  const maxSeats = Number(table?.maxSeats || table?.liveClock?.max_seats || 9);
  const isWaitlistActive = checkedInCount >= maxSeats;

  const inviteLinks = useMemo(
    () =>
      buildGroupChatInviteLinks({
        tableCode: activeCode || 'HG-LIVE01',
        title: table?.title || 'Live Poker Table',
        seatsTaken: checkedInCount,
        maxSeats,
        inboundSmsNumber: table?.inboundSmsNumber || '',
      }),
    [activeCode, table?.title, table?.inboundSmsNumber, checkedInCount, maxSeats]
  );

  const activeBlindSpec = blindLevels[Math.max(0, clockLevelNum - 1)] || blindLevels[0] || {
    level: clockLevelNum,
    smallBlind: 25,
    bigBlind: 50,
    ante: 0,
    minutes: 20,
  };
  const nextBlindSpec = blindLevels[clockLevelNum] || null;
  const visibleLevels = showAllLevels ? blindLevels : blindLevels.slice(0, 5);

  return (
    <>
      <Head>
        <title>Live Table Clock And Seat Check-In | Smarter.Poker</title>
        <meta
          name="description"
          content="Synchronized Mobile Pocket Blind Clock, 1-Tap Seat And Waitlist Check-In, Scan-To-Text SMS Join, And Offline Basement Queue On Smarter.Poker."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top center, rgba(16, 185, 129, 0.16), transparent 48%), #070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '16px 14px 56px',
        }}
      >
        <div style={{ maxWidth: '560px', margin: '0 auto' }}>
          <header
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              marginBottom: '16px',
              flexWrap: 'wrap',
            }}
          >
            <Link
              href="/start"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                minHeight: '46px',
                color: '#ffffff',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '16px',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '32px',
                  height: '32px',
                  borderRadius: '9px',
                  background: 'linear-gradient(135deg, #10b981, #00d4ff)',
                  color: '#070b14',
                  fontWeight: 900,
                  fontSize: '14px',
                }}
              >
                SP
              </span>
              <span>Smarter.Poker</span>
            </Link>

            <div
              role="group"
              aria-label="Select Language"
              style={{
                display: 'inline-flex',
                borderRadius: '10px',
                border: '1px solid rgba(255, 255, 255, 0.16)',
                background: '#111827',
                padding: '2px',
                gap: '3px',
              }}
            >
              {LANG_OPTIONS.map((opt) => {
                const active = lang === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => selectLanguage(opt.code)}
                    style={{
                      minHeight: '34px',
                      padding: '0 9px',
                      borderRadius: '8px',
                      border: 'none',
                      background: active ? '#00d4ff' : 'transparent',
                      color: active ? '#070b14' : '#cbd5e1',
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

          {/* RAINOUT RESCUE ONLINE TABLE BANNER WHEN ACTIVE */}
          {clubArenaRescueUrl && (
            <section
              style={{
                background: 'rgba(0, 212, 255, 0.14)',
                border: '2px solid #00d4ff',
                borderRadius: '16px',
                padding: '16px',
                marginBottom: '14px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                HOST RAINOUT RESCUE TABLE ACTIVE
              </div>
              <div style={{ fontSize: '16px', fontWeight: 900, margin: '4px 0 10px' }}>
                Tonight Crew Moved To A Private Online Table (18+ Play Credits)
              </div>
              <a
                href={clubArenaRescueUrl}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  borderRadius: '12px',
                  background: '#00d4ff',
                  color: '#070b14',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '14.5px',
                }}
              >
                Join Private Online Table Now
              </a>
            </section>
          )}

          {/* PODIUM WINNERS BANNER WHEN CROWNED */}
          {podiumWinners.length > 0 && (
            <section
              style={{
                background: 'rgba(16, 185, 129, 0.14)',
                border: '2px solid #10b981',
                borderRadius: '16px',
                padding: '16px',
                marginBottom: '14px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 900, color: '#34d399', textTransform: 'uppercase' }}>
                OFFICIAL TOURNAMENT PODIUM RESULTS
              </div>
              <div style={{ display: 'grid', gap: '6px', marginTop: '8px' }}>
                {podiumWinners.map((w, idx) => (
                  <div key={idx} style={{ fontSize: '15px', fontWeight: 800, color: '#ffffff' }}>
                    {`#${w.place || idx + 1}: ${w.name || 'Winner'}`}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* LIVE TABLE HEADER + SEAT AVAILABILITY */}
          <section
            style={{
              background: '#111827',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              borderRadius: '18px',
              padding: '18px',
              marginBottom: '14px',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                marginBottom: '8px',
              }}
            >
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '8px',
                  background: 'rgba(16, 185, 129, 0.18)',
                  color: '#34d399',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                {activeCode ? `TABLE ${activeCode}` : 'LIVE TABLE QR'}
              </span>

              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '999px',
                  background: isWaitlistActive ? 'rgba(0, 212, 255, 0.16)' : 'rgba(16, 185, 129, 0.16)',
                  color: isWaitlistActive ? '#38bdf8' : '#34d399',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                {isWaitlistActive
                  ? 'Waitlist Active'
                  : `${checkedInCount} Of ${maxSeats} Seats Confirmed`}
              </span>
            </div>

            <h1 style={{ margin: '0 0 6px', fontSize: '22px', lineHeight: 1.22, fontWeight: 900 }}>
              {loading && !table
                ? tr('Loading Live Table Structure...', 'Conectando Con La Mesa...', 'Conectando Com A Mesa...')
                : table?.title || 'Live Pocket Blind Clock & Seat Check-In'}
            </h1>

            <div style={{ fontSize: '13.5px', color: '#cbd5e1' }}>
              {table?.hostName || 'Smarter.Poker Live Table'}
              {table?.city ? ` · ${[table.city, table.state].filter(Boolean).join(', ')}` : ''}
            </div>

            {table?.cobrandVendorName && (
              <div
                style={{
                  display: 'inline-block',
                  marginTop: '8px',
                  padding: '4px 10px',
                  borderRadius: '8px',
                  background: 'rgba(0, 212, 255, 0.14)',
                  border: '1px solid rgba(0, 212, 255, 0.35)',
                  color: '#38bdf8',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                {`Powered By ${table.cobrandVendorName} x Smarter.Poker`}
              </div>
            )}
          </section>

          {/* LIVE SYNCHRONIZED POCKET BLIND CLOCK */}
          <section
            style={{
              background: 'linear-gradient(160deg, #0b1324 0%, #111827 100%)',
              border: '2px solid rgba(0, 212, 255, 0.42)',
              borderRadius: '18px',
              padding: '18px',
              marginBottom: '16px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '12px',
                fontWeight: 800,
                color: '#38bdf8',
                textTransform: 'uppercase',
              }}
            >
              <span>Synchronized Pocket Blind Clock</span>
              <span style={{ color: clockPaused ? '#94a3b8' : '#34d399' }}>
                {clockPaused ? 'Clock Paused / Ready' : 'Live Sync Running'}
              </span>
            </div>

            <div
              style={{
                fontSize: '52px',
                fontWeight: 900,
                fontVariantNumeric: 'tabular-nums',
                color: clockPaused ? '#ffffff' : '#34d399',
                margin: '6px 0 2px',
              }}
            >
              {formatClock(clockSecondsLeft)}
            </div>

            <div style={{ fontSize: '22px', fontWeight: 900, color: '#38bdf8' }}>
              {`Level ${activeBlindSpec.level}: ${Number(activeBlindSpec.smallBlind || 25).toLocaleString()} / ${Number(activeBlindSpec.bigBlind || 50).toLocaleString()}`}
              {activeBlindSpec.ante ? ` (Ante ${Number(activeBlindSpec.ante).toLocaleString()})` : ''}
            </div>

            {nextBlindSpec && (
              <div style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '4px' }}>
                {`Next Level ${nextBlindSpec.level}: ${Number(nextBlindSpec.smallBlind).toLocaleString()} / ${Number(nextBlindSpec.bigBlind).toLocaleString()}`}
              </div>
            )}
          </section>

          {/* 1-TAP MOBILE PLAYER CHECK-IN + SCAN-TO-TEXT + IN/OUT TOGGLE */}
          <section
            style={{
              background: '#111827',
              border: '2px solid rgba(16, 185, 129, 0.5)',
              borderRadius: '20px',
              padding: '20px 18px',
              marginBottom: '18px',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
            }}
          >
            {queuedOfflineNotice && (
              <div
                role="status"
                style={{
                  background: 'rgba(0, 212, 255, 0.14)',
                  border: '1px solid #00d4ff',
                  color: '#e2e8f0',
                  padding: '12px 14px',
                  borderRadius: '12px',
                  fontSize: '13px',
                  fontWeight: 700,
                  marginBottom: '14px',
                }}
              >
                {queuedOfflineNotice}
              </div>
            )}

            {checkInDone ? (
              <div>
                <div
                  style={{
                    display: 'inline-block',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    background: 'rgba(16, 185, 129, 0.2)',
                    color: '#34d399',
                    fontSize: '12px',
                    fontWeight: 800,
                    marginBottom: '8px',
                  }}
                >
                  {`SEAT CHECK-IN CONFIRMED · PASS ${checkInDone.playerPassCode || activeCode}`}
                </div>

                <h2 style={{ margin: '0 0 8px', fontSize: '21px', fontWeight: 900 }}>
                  {rsvpState === 'IN'
                    ? 'Your Seat Status Is Confirmed (IN)'
                    : 'Your Seat Is Released To Next On Waitlist (OUT)'}
                </h2>

                {/* IN / OUT SEAT RSVP TOGGLE */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', margin: '14px 0 16px' }}>
                  <button
                    type="button"
                    disabled={rsvpUpdating}
                    onClick={() => handleRsvpToggle('IN')}
                    style={{
                      minHeight: '48px',
                      borderRadius: '12px',
                      border: rsvpState === 'IN' ? '2px solid #10b981' : '1px solid rgba(255, 255, 255, 0.16)',
                      background: rsvpState === 'IN' ? 'rgba(16, 185, 129, 0.2)' : '#070b14',
                      color: rsvpState === 'IN' ? '#34d399' : '#cbd5e1',
                      fontWeight: 900,
                      fontSize: '15px',
                      cursor: 'pointer',
                    }}
                  >
                    {"I'm IN (Hold Seat)"}
                  </button>

                  <button
                    type="button"
                    disabled={rsvpUpdating}
                    onClick={() => handleRsvpToggle('OUT')}
                    style={{
                      minHeight: '48px',
                      borderRadius: '12px',
                      border: rsvpState === 'OUT' ? '2px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.16)',
                      background: rsvpState === 'OUT' ? 'rgba(239, 68, 68, 0.16)' : '#070b14',
                      color: rsvpState === 'OUT' ? '#fca5a5' : '#cbd5e1',
                      fontWeight: 900,
                      fontSize: '15px',
                      cursor: 'pointer',
                    }}
                  >
                    {"I'm OUT (Release Seat)"}
                  </button>
                </div>

                <div style={{ display: 'grid', gap: '10px' }}>
                  {(() => {
                    const targetHref =
                      checkInDone.playOnlineUrl || `/start/play-online?ref=lf_qr_${encodeURIComponent(activeCode)}`;
                    return isClubArenaHref(targetHref) ? (
                      <a
                        href={targetHref}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '48px',
                          borderRadius: '12px',
                          background: 'linear-gradient(135deg, #10b981, #34d399)',
                          color: '#070b14',
                          textDecoration: 'none',
                          fontWeight: 900,
                          fontSize: '15px',
                        }}
                      >
                        Take 3-Hand EV Spot Quiz + Freeroll Pass
                      </a>
                    ) : (
                      <Link
                        href={targetHref}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '48px',
                          borderRadius: '12px',
                          background: 'linear-gradient(135deg, #10b981, #34d399)',
                          color: '#070b14',
                          textDecoration: 'none',
                          fontWeight: 900,
                          fontSize: '15px',
                        }}
                      >
                        Take 3-Hand EV Spot Quiz + Freeroll Pass
                      </Link>
                    );
                  })()}

                  <Link
                    href="/freerolls"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '48px',
                      borderRadius: '12px',
                      border: '1px solid rgba(0, 212, 255, 0.45)',
                      background: 'rgba(0, 212, 255, 0.14)',
                      color: '#38bdf8',
                      textDecoration: 'none',
                      fontWeight: 800,
                      fontSize: '14.5px',
                    }}
                  >
                    View Daily Online Freerolls
                  </Link>

                  {table?.charitySlug && (
                    <Link
                      href={`/charity/${encodeURIComponent(table.charitySlug)}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '48px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        background: '#070b14',
                        color: '#e2e8f0',
                        textDecoration: 'none',
                        fontWeight: 700,
                        fontSize: '14px',
                      }}
                    >
                      View Charity Event & Table Sponsors Page
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleCheckIn}>
                <input
                  type="text"
                  name="website_url"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  style={{ position: 'absolute', left: -9999, opacity: 0, height: 0, width: 0 }}
                />

                <h2 style={{ margin: '0 0 6px', fontSize: '20px', fontWeight: 900 }}>
                  {tr(
                    'Instant 1-Field Seat & Blind Alert Check-In',
                    'Check-In Rapido En 1 Campo',
                    'Check-In Rapido Em 1 Campo'
                  )}
                </h2>

                <p style={{ margin: '0 0 14px', fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.45 }}>
                  Enter Your Mobile Number Or Email Below, Or Tap 1.5-Second Scan-To-Text To Claim Your Seat Via SMS.
                </p>

                {/* 1-TAP SCAN-TO-TEXT CHECK-IN LINK */}
                <a
                  href={inviteLinks.scanToTextHref}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '46px',
                    borderRadius: '12px',
                    border: '1px solid rgba(0, 212, 255, 0.45)',
                    background: 'rgba(0, 212, 255, 0.14)',
                    color: '#38bdf8',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '14px',
                    marginBottom: '14px',
                  }}
                >
                  {`1-Tap Scan-To-Text SMS Check-In (JOIN ${activeCode || 'TABLE'})`}
                </a>

                {submitError && (
                  <div
                    role="alert"
                    style={{
                      background: 'rgba(239, 68, 68, 0.14)',
                      border: '1px solid #ef4444',
                      color: '#fca5a5',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      fontSize: '13.5px',
                      marginBottom: '14px',
                    }}
                  >
                    <div>{submitError}</div>
                    {emailSuggestion && (
                      <button
                        type="button"
                        onClick={() => {
                          setContactInput(emailSuggestion);
                          setEmailSuggestion('');
                          setSubmitError('');
                        }}
                        style={{
                          marginTop: '8px',
                          minHeight: '44px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: '1px solid #34d399',
                          background: 'rgba(16, 185, 129, 0.2)',
                          color: '#34d399',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {`Did You Mean ${emailSuggestion}? Tap To Fix`}
                      </button>
                    )}
                  </div>
                )}

                <div style={{ display: 'grid', gap: '12px' }}>
                  <div>
                    <label
                      htmlFor="ts-contact"
                      style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '5px' }}
                    >
                      Mobile Number Or Email Address
                    </label>
                    <input
                      id="ts-contact"
                      type="text"
                      required
                      value={contactInput}
                      onChange={(e) => setContactInput(e.target.value)}
                      placeholder="(555) 234-5678 Or Email Address"
                      style={{
                        width: '100%',
                        minHeight: '50px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.2)',
                        background: '#070b14',
                        color: '#ffffff',
                        padding: '0 14px',
                        fontSize: '16px',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="ts-name"
                      style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                    >
                      First Name Or Seat Initials (Optional)
                    </label>
                    <input
                      id="ts-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Chris M."
                      style={{
                        width: '100%',
                        minHeight: '46px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.14)',
                        background: '#070b14',
                        color: '#ffffff',
                        padding: '0 14px',
                        fontSize: '16px',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      minHeight: '44px',
                      padding: '6px 12px',
                      borderRadius: '12px',
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      cursor: 'pointer',
                      fontSize: '12.5px',
                      color: '#cbd5e1',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={smsOptIn}
                      onChange={(e) => setSmsOptIn(e.target.checked)}
                      style={{ width: '18px', height: '18px', accentColor: '#10b981', flexShrink: 0 }}
                    />
                    <span>Send Me SMS Blind Level And Waitlist Alerts (Reply STOP To Opt Out)</span>
                  </label>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      minHeight: '44px',
                      padding: '6px 12px',
                      borderRadius: '12px',
                      background: 'rgba(0, 212, 255, 0.07)',
                      border: '1px solid rgba(0, 212, 255, 0.25)',
                      cursor: 'pointer',
                      fontSize: '12.5px',
                      color: '#e2e8f0',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={onlineOptIn}
                      onChange={(e) => setOnlineOptIn(e.target.checked)}
                      style={{ width: '18px', height: '18px', accentColor: '#00d4ff', flexShrink: 0 }}
                    />
                    <span>Include Free-Entry Daily Online Freeroll Schedule Alerts</span>
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    style={{
                      width: '100%',
                      minHeight: '52px',
                      borderRadius: '14px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #10b981, #34d399)',
                      color: '#070b14',
                      fontWeight: 900,
                      fontSize: '16px',
                      cursor: submitting ? 'wait' : 'pointer',
                    }}
                  >
                    {submitting
                      ? 'Checking In...'
                      : isWaitlistActive
                        ? 'Join Backup Seat Waitlist Now'
                        : 'Confirm My Table Seat Now'}
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* LIVE BLIND STRUCTURE CARD */}
          {blindLevels.length > 0 && (
            <section
              style={{
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '18px',
                padding: '18px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '10px',
                }}
              >
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                  Live Table Blind Schedule
                </h3>
                {blindLevels.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllLevels((v) => !v)}
                    style={{
                      minHeight: '42px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.14)',
                      background: '#070b14',
                      color: '#34d399',
                      fontSize: '12.5px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {showAllLevels ? 'Show Compact' : `View All ${blindLevels.length} Levels`}
                  </button>
                )}
              </div>

              <div
                style={{
                  borderRadius: '12px',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  background: '#070b14',
                  overflow: 'hidden',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', textAlign: 'left' }}>
                      <th style={{ padding: '9px 12px' }}>Lvl</th>
                      <th style={{ padding: '9px 12px' }}>Blinds</th>
                      <th style={{ padding: '9px 12px' }}>Ante</th>
                      <th style={{ padding: '9px 12px' }}>Min</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLevels.map((lvl) => {
                      const isCurrent = Number(lvl.level) === Number(clockLevelNum);
                      return (
                        <tr
                          key={lvl.level}
                          style={{
                            borderBottom: '1px solid rgba(255,255,255,0.05)',
                            background: isCurrent ? 'rgba(0, 212, 255, 0.1)' : 'transparent',
                          }}
                        >
                          <td style={{ padding: '8px 12px', fontWeight: 800, color: isCurrent ? '#38bdf8' : '#34d399' }}>
                            {lvl.level}
                          </td>
                          <td style={{ padding: '8px 12px', fontWeight: 700 }}>
                            {`${Number(lvl.smallBlind || 0).toLocaleString()} / ${Number(lvl.bigBlind || 0).toLocaleString()}`}
                          </td>
                          <td style={{ padding: '8px 12px', color: '#cbd5e1' }}>
                            {lvl.ante ? Number(lvl.ante).toLocaleString() : '-'}
                          </td>
                          <td style={{ padding: '8px 12px', color: '#94a3b8' }}>{`${lvl.minutes}m`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
