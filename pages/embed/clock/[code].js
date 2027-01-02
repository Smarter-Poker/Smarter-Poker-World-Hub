/**
 * Live Embeddable 4K Floor Blind Clock & Waitlist Widget
 * Route: /embed/clock/[code]
 *
 * Paired with `public/embed/live-floor.js` (`?mode=clock|waitlist|split&theme=dark|light`).
 * Reads live floor clock and checked-in/waitlist seat state via `getServiceSupabase()`
 * (`requireServiceRoleKey`) with a zero-404 live sample floor fallback for `HG-LIVE01`
 * or preview mode. Framing-safe under `/embed/:path*` CSP `frame-ancestors`.
 */
import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import { setPublicSeoHtmlCache } from '../../../src/lib/seo/edgeCacheHeaders.mjs';
import { isHeadlineListingCode } from '../../../src/lib/growth/publicCharityListings.mjs';

const DEFAULT_CLOCK_CODE = 'HG-LIVE01';
const VALID_CLOCK_CODE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,23}$/;

const SAMPLE_BLIND_LEVELS = [
  { level: 1, smallBlind: 100, bigBlind: 200, ante: 200, minutes: 20 },
  { level: 2, smallBlind: 200, bigBlind: 400, ante: 400, minutes: 20 },
  { level: 3, smallBlind: 300, bigBlind: 600, ante: 600, minutes: 20 },
  { level: 4, smallBlind: 500, bigBlind: 1000, ante: 1000, minutes: 20 },
  { level: 5, smallBlind: 1000, bigBlind: 2000, ante: 2000, minutes: 20 },
];

const SAMPLE_ROSTER = [
  { id: 's1', label: 'M. Rivera', status: 'confirmed', seatLabel: 'Table 1 · Seat 2', game: 'NLH' },
  { id: 's2', label: 'D. Kowalski', status: 'confirmed', seatLabel: 'Table 1 · Seat 5', game: 'NLH' },
  { id: 's3', label: 'A. Patel', status: 'confirmed', seatLabel: 'Table 1 · Seat 8', game: 'NLH' },
  { id: 's4', label: 'S. Brooks', status: 'waitlist', seatLabel: 'Waitlist #1', game: 'NLH' },
  { id: 's5', label: 'C. Henderson', status: 'waitlist', seatLabel: 'Waitlist #2', game: 'NLH' },
];

export function normalizeEmbedClockCode(raw) {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') return DEFAULT_CLOCK_CODE;
  const trimmed = value.trim();
  if (!trimmed || !VALID_CLOCK_CODE_RE.test(trimmed)) return DEFAULT_CLOCK_CODE;
  return trimmed.toUpperCase();
}

export function normalizeEmbedClockMode(raw) {
  const value = String(Array.isArray(raw) ? raw[0] || '' : raw || '')
    .trim()
    .toLowerCase();
  if (value === 'waitlist' || value === 'split' || value === 'clock') return value;
  return 'clock';
}

export function normalizeEmbedClockTheme(raw) {
  const value = String(Array.isArray(raw) ? raw[0] || '' : raw || '')
    .trim()
    .toLowerCase();
  return value === 'light' ? 'light' : 'dark';
}

function maskPlayerDisplayName(rawName, fallbackLabel) {
  const clean = String(rawName || '')
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return fallbackLabel;
  const parts = clean.split(' ').filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 18);
  const firstInitial = parts[0].charAt(0).toUpperCase();
  const lastWord = parts[parts.length - 1].slice(0, 16);
  return `${firstInitial}. ${lastWord}`;
}

function normalizeBlindLevels(rawLevels) {
  if (!Array.isArray(rawLevels) || rawLevels.length === 0) return SAMPLE_BLIND_LEVELS;
  const mapped = rawLevels
    .slice(0, 30)
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const smallBlind = Math.max(1, Math.round(Number(item.smallBlind ?? item.sb ?? 100) || 100));
      const bigBlind = Math.max(smallBlind, Math.round(Number(item.bigBlind ?? item.bb ?? smallBlind * 2) || smallBlind * 2));
      const ante = Math.max(0, Math.round(Number(item.ante ?? item.bigBlindAnte ?? 0) || 0));
      const minutes = Math.max(1, Math.min(240, Math.round(Number(item.minutes ?? item.durationMinutes ?? 20) || 20)));
      const level = Math.max(1, Math.round(Number(item.level) || idx + 1));
      return { level, smallBlind, bigBlind, ante, minutes };
    })
    .filter(Boolean);
  return mapped.length > 0 ? mapped : SAMPLE_BLIND_LEVELS;
}

function formatClockTimer(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildSampleFloorSnapshot(code) {
  return {
    code,
    isSampleFloor: true,
    eventTitle: code === DEFAULT_CLOCK_CODE ? 'Smarter.Poker Live Sample Floor' : `Live Floor Clock (${code})`,
    hostLabel: 'Club Commander Live Floor',
    gameMode: 'tournament',
    cashStakesLabel: '$1/$3 NLH',
    currentLevel: 2,
    remainingSeconds: 1125,
    isPaused: false,
    maxSeats: 18,
    seatsTaken: 14,
    waitlistCount: 2,
    blindLevels: SAMPLE_BLIND_LEVELS,
    roster: SAMPLE_ROSTER,
  };
}

export async function loadEmbedClockFloorSnapshot(adm, rawCode, { preview = false } = {}) {
  const code = normalizeEmbedClockCode(rawCode);
  if (preview || code === DEFAULT_CLOCK_CODE || !adm || typeof adm.from !== 'function') {
    return buildSampleFloorSnapshot(code);
  }

  try {
    const [clockRes, hostRes, rosterRes] = await Promise.all([
      Promise.resolve(
        adm
          .from('growth_live_clocks')
          .select(
            'table_code, vertical, event_title, cobrand_vendor_name, current_level, remaining_seconds, is_paused, level_started_at, players_remaining, total_entrants, max_seats, blind_structure, game_mode, cash_stakes_label, updated_at'
          )
          .eq('table_code', code)
          .maybeSingle()
      ).catch(() => ({ data: null, error: null })),
      Promise.resolve(
        adm
          .from('growth_captured_leads')
          .select('id, table_code, vertical, display_name, organization_name, preferred_game, max_seats, tool_config')
          .eq('table_code', code)
          .maybeSingle()
      ).catch(() => ({ data: null, error: null })),
      Promise.resolve(
        adm
          .from('growth_captured_leads')
          .select('id, display_name, seat_status, assigned_table_number, assigned_seat_number, preferred_game')
          .eq('parent_table_code', code)
          .in('seat_status', ['confirmed', 'waitlist'])
          .order('created_at', { ascending: true })
          .limit(30)
      ).catch(() => ({ data: [], error: null })),
    ]);

    const clockRow = !clockRes?.error && clockRes?.data ? clockRes.data : null;
    const hostRow = !hostRes?.error && hostRes?.data ? hostRes.data : null;
    const rosterRows = !rosterRes?.error && Array.isArray(rosterRes?.data) ? rosterRes.data : [];

    if (!clockRow && !hostRow && rosterRows.length === 0) {
      return buildSampleFloorSnapshot(code);
    }

    const hostTc =
      hostRow?.tool_config && typeof hostRow.tool_config === 'object' && !Array.isArray(hostRow.tool_config)
        ? hostRow.tool_config
        : {};
    const blindLevels = normalizeBlindLevels(clockRow?.blind_structure || hostTc.blindLevels);
    const currentLevel = Math.max(1, Math.min(blindLevels.length, Math.round(Number(clockRow?.current_level) || 1)));
    const activeSpec = blindLevels[currentLevel - 1] || blindLevels[0];
    const baseRemaining =
      clockRow?.remaining_seconds !== null && clockRow?.remaining_seconds !== undefined
        ? Math.max(0, Math.round(Number(clockRow.remaining_seconds) || 0))
        : (activeSpec?.minutes || 20) * 60;
    const isPaused = Boolean(clockRow?.is_paused);

    let computedRemaining = baseRemaining;
    if (!isPaused && clockRow?.level_started_at) {
      const startedMs = Date.parse(String(clockRow.level_started_at));
      if (Number.isFinite(startedMs)) {
        const elapsedSec = Math.max(0, Math.floor((Date.now() - startedMs) / 1000));
        computedRemaining = Math.max(0, baseRemaining - elapsedSec);
      }
    }

    const confirmedRows = rosterRows.filter((r) => r?.seat_status === 'confirmed');
    const waitlistRows = rosterRows.filter((r) => r?.seat_status === 'waitlist');

    let waitIdx = 0;
    let confIdx = 0;
    const roster = rosterRows.slice(0, 12).map((r, idx) => {
      const isWait = r?.seat_status === 'waitlist';
      if (isWait) waitIdx += 1;
      else confIdx += 1;
      const seatLabel = isWait
        ? `Waitlist #${waitIdx}`
        : r?.assigned_table_number && r?.assigned_seat_number
          ? `Table ${r.assigned_table_number} · Seat ${r.assigned_seat_number}`
          : `Confirmed Seat #${confIdx}`;
      return {
        id: String(r?.id || `p_${idx}`),
        label: maskPlayerDisplayName(r?.display_name, isWait ? `Waitlist Player ${waitIdx}` : `Player ${confIdx}`),
        status: isWait ? 'waitlist' : 'confirmed',
        seatLabel,
        game: String(r?.preferred_game || hostRow?.preferred_game || 'NLH').slice(0, 24),
      };
    });

    const maxSeats = Math.max(
      2,
      Math.round(Number(clockRow?.max_seats || hostRow?.max_seats || hostTc.maxSeats || 9) || 9)
    );
    const seatsTaken = Math.max(
      confirmedRows.length,
      Math.round(Number(clockRow?.players_remaining || clockRow?.total_entrants || 0) || 0)
    );

    const eventTitle = String(
      clockRow?.event_title ||
        hostTc.eventTitle ||
        hostRow?.organization_name ||
        (hostRow?.display_name ? `${hostRow.display_name} Poker Floor` : `Live Poker Floor (${code})`)
    )
      .trim()
      .slice(0, 100);

    const hostLabel = String(
      clockRow?.cobrand_vendor_name ||
        hostRow?.organization_name ||
        hostRow?.display_name ||
        'Verified Live Poker Table'
    )
      .trim()
      .slice(0, 80);

    return {
      code,
      isSampleFloor: false,
      eventTitle,
      hostLabel,
      gameMode: clockRow?.game_mode === 'cash' ? 'cash' : 'tournament',
      cashStakesLabel: String(clockRow?.cash_stakes_label || hostTc.cashStakes || '$1/$3 NLH').slice(0, 40),
      currentLevel,
      remainingSeconds: computedRemaining,
      isPaused,
      maxSeats,
      seatsTaken,
      waitlistCount: waitlistRows.length,
      blindLevels,
      roster,
    };
  } catch {
    return buildSampleFloorSnapshot(code);
  }
}

export async function getServerSideProps({ params, query, res }) {
  const code = normalizeEmbedClockCode(params?.code);
  const mode = normalizeEmbedClockMode(query?.mode);
  const theme = normalizeEmbedClockTheme(query?.theme);
  const isPreview = query?.preview === '1' || query?.sample === '1';

  if (res) {
    if (typeof res.removeHeader === 'function') {
      res.removeHeader('X-Frame-Options');
    }
    setPublicSeoHtmlCache(res, { sMaxAge: 15, staleWhileRevalidate: 60 });
    res.setHeader('X-Robots-Tag', 'noindex, follow');
  }

  let adm = null;
  const hasServiceRole = Boolean(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  );
  if (hasServiceRole && !isPreview && code !== DEFAULT_CLOCK_CODE) {
    try {
      const { getServiceSupabase } = await import('../../../src/lib/apiSupabase.js');
      adm = getServiceSupabase();
    } catch {
      adm = null;
    }
  }

  if (adm && (await isHeadlineListingCode(adm, code))) return { notFound: true };
  const floor = await loadEmbedClockFloorSnapshot(adm, code, { preview: isPreview });

  return {
    props: {
      floor,
      mode,
      theme,
    },
  };
}

export default function EmbedLiveFloorClockPage({
  floor = buildSampleFloorSnapshot(DEFAULT_CLOCK_CODE),
  mode = 'clock',
  theme = 'dark',
}) {
  const isLight = theme === 'light';
  const [secondsLeft, setSecondsLeft] = useState(floor.remainingSeconds ?? 1125);

  useEffect(() => {
    setSecondsLeft(floor.remainingSeconds ?? 1125);
  }, [floor.remainingSeconds, floor.code]);

  useEffect(() => {
    if (floor.isPaused) return undefined;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [floor.isPaused]);

  const levels = Array.isArray(floor.blindLevels) && floor.blindLevels.length > 0
    ? floor.blindLevels
    : SAMPLE_BLIND_LEVELS;
  const levelIdx = Math.max(0, Math.min(levels.length - 1, (floor.currentLevel || 1) - 1));
  const currentSpec = levels[levelIdx] || levels[0];
  const nextSpec = levels[levelIdx + 1] || null;
  const tableScanHref = `/table-scan/${encodeURIComponent(floor.code)}?utm_source=live_clock_embed&utm_medium=embed`;

  const palette = isLight
    ? {
        pageBg: '#f8fafc',
        cardBg: '#ffffff',
        subCardBg: '#f1f5f9',
        border: 'rgba(14, 165, 233, 0.28)',
        textPrimary: '#0f172a',
        textSecondary: '#334155',
        textMuted: '#64748b',
        accent: '#0284c7',
        ctaBg: '#0ea5e9',
        ctaText: '#04101d',
        pillBg: 'rgba(14, 165, 233, 0.12)',
      }
    : {
        pageBg: '#060d1a',
        cardBg: '#081526',
        subCardBg: '#0c213b',
        border: 'rgba(56, 189, 248, 0.34)',
        textPrimary: '#f8fafc',
        textSecondary: '#cbd5e1',
        textMuted: '#94a3b8',
        accent: '#38bdf8',
        ctaBg: '#0ea5e9',
        ctaText: '#04101d',
        pillBg: 'rgba(56, 189, 248, 0.14)',
      };

  const showClock = mode === 'clock' || mode === 'split';
  const showWaitlist = mode === 'waitlist' || mode === 'split';

  return (
    <>
      <Head>
        <title>{`${floor.eventTitle} | Smarter.Poker Live Floor Embed`}</title>
        <meta
          name="description"
          content="Embeddable Live 4K Poker Blind Clock And Mobile Waitlist Seat Status Widget Powered By Smarter.Poker."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, follow" />
      </Head>

      <main
        data-testid="embed-live-floor-clock"
        data-clock-code={floor.code}
        data-mode={mode}
        data-theme={theme}
        style={{
          minHeight: '100vh',
          background: palette.pageBg,
          color: palette.textPrimary,
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
          padding: '14px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <header
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            background: palette.cardBg,
            border: `1px solid ${palette.border}`,
            borderRadius: '12px',
            padding: '12px 14px',
          }}
        >
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '3px 9px',
                borderRadius: '999px',
                background: palette.pillBg,
                border: `1px solid ${palette.border}`,
                color: palette.accent,
                fontSize: '11px',
                fontWeight: 800,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                marginBottom: '4px',
              }}
            >
              <span>{floor.isSampleFloor ? `Sample Floor Preview · ${floor.code}` : `Live Floor · ${floor.code}`}</span>
            </div>
            <h1 style={{ margin: 0, fontSize: '17px', fontWeight: 900, color: palette.textPrimary }}>
              {floor.eventTitle}
            </h1>
            <div style={{ fontSize: '12px', color: palette.textMuted, marginTop: '2px' }}>
              {`${floor.hostLabel} · ${floor.seatsTaken}/${floor.maxSeats} Seated · ${floor.waitlistCount} On Waitlist`}
            </div>
          </div>

          <a
            href={tableScanHref}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="embed-clock-table-scan-cta"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '40px',
              padding: '0 14px',
              borderRadius: '9px',
              background: palette.ctaBg,
              color: palette.ctaText,
              fontSize: '13px',
              fontWeight: 900,
              textDecoration: 'none',
            }}
          >
            Join Waitlist / Seat Status
          </a>
        </header>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns:
              showClock && showWaitlist
                ? 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))'
                : 'minmax(0, 1fr)',
            gap: '12px',
            flex: 1,
          }}
        >
          {showClock ? (
            <section
              aria-label="Live Tournament Blind Clock"
              data-testid="embed-clock-panel"
              style={{
                background: palette.cardBg,
                border: `1px solid ${palette.border}`,
                borderRadius: '12px',
                padding: '18px 16px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                textAlign: 'center',
                gap: '6px',
              }}
            >
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: 800,
                  color: palette.accent,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                }}
              >
                {floor.gameMode === 'cash'
                  ? `Live Cash Floor · ${floor.cashStakesLabel}`
                  : `Level ${currentSpec.level} · ${floor.isPaused ? 'Clock Paused' : 'Clock Running'}`}
              </div>

              <div
                data-testid="embed-clock-countdown"
                style={{
                  fontSize: 'clamp(38px, 8vw, 54px)',
                  fontWeight: 900,
                  color: palette.accent,
                  fontVariantNumeric: 'tabular-nums',
                  lineHeight: 1.05,
                }}
              >
                {formatClockTimer(secondsLeft)}
              </div>

              <div style={{ fontSize: '19px', fontWeight: 900, color: palette.textPrimary }}>
                {floor.gameMode === 'cash'
                  ? `Active Stakes: ${floor.cashStakesLabel}`
                  : `Blinds ${currentSpec.smallBlind.toLocaleString()} / ${currentSpec.bigBlind.toLocaleString()}`}
              </div>

              <div style={{ fontSize: '13px', fontWeight: 700, color: palette.textSecondary }}>
                {currentSpec.ante > 0
                  ? `Big Blind Ante ${currentSpec.ante.toLocaleString()} · ${currentSpec.minutes} Min Level`
                  : `${currentSpec.minutes} Min Blind Level`}
              </div>

              {nextSpec ? (
                <div style={{ fontSize: '12px', color: palette.textMuted, marginTop: '4px' }}>
                  {`Next Level: ${nextSpec.smallBlind.toLocaleString()} / ${nextSpec.bigBlind.toLocaleString()}${
                    nextSpec.ante > 0 ? ` (${nextSpec.ante.toLocaleString()} Ante)` : ''
                  }`}
                </div>
              ) : null}
            </section>
          ) : null}

          {showWaitlist ? (
            <section
              aria-label="Live Seat Roster And Waitlist"
              data-testid="embed-waitlist-panel"
              style={{
                background: palette.cardBg,
                border: `1px solid ${palette.border}`,
                borderRadius: '12px',
                padding: '14px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <strong style={{ fontSize: '14px', fontWeight: 900, color: palette.textPrimary }}>
                  Live Seats And Waitlist Queue
                </strong>
                <span style={{ fontSize: '12px', fontWeight: 800, color: palette.accent }}>
                  {`${floor.seatsTaken}/${floor.maxSeats} Seated`}
                </span>
              </div>

              {Array.isArray(floor.roster) && floor.roster.length > 0 ? (
                <div style={{ display: 'grid', gap: '6px' }}>
                  {floor.roster.slice(0, 6).map((entry) => (
                    <div
                      key={entry.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        background: palette.subCardBg,
                        border: `1px solid ${palette.border}`,
                        fontSize: '12.5px',
                      }}
                    >
                      <span style={{ fontWeight: 800, color: palette.textPrimary }}>
                        {`${entry.label} · ${entry.game}`}
                      </span>
                      <span style={{ fontWeight: 800, color: palette.accent }}>
                        {entry.seatLabel}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  style={{
                    padding: '14px',
                    borderRadius: '8px',
                    background: palette.subCardBg,
                    border: `1px solid ${palette.border}`,
                    fontSize: '13px',
                    color: palette.textSecondary,
                  }}
                >
                  Open Seats Ready For Mobile QR Or SMS Check-In.
                </div>
              )}
            </section>
          ) : null}
        </div>
      </main>
    </>
  );
}
