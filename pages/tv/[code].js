/**
 * 16:9 4K Big-Screen Smart TV & Chromecast Tournament / Cash Spectator Display
 * ============================================================================
 * Route: /tv/[code]
 *
 * Ultra-high-contrast `#050811` full-viewport display synchronized via Supabase
 * Realtime (`growth-clock:<code>`) and initial snapshot from `/api/growth/table-scan`
 * + `/api/growth/clock-sync`. Supports Tournament Blind Clock Mode, Cash-Game &
 * Recurring Bomb-Pot Countdown Mode, Rotating 8-Second Table-Sponsor Signage,
 * Web Audio Bell Chimes & Tri-Lingual Spoken Callouts, and Corner QR Check-In.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { supabase } from '../../src/lib/supabase';
import {
  buildPoweredByOrganizerUrl,
  calculateHomeGamePlan,
  normalizeGrowthLang,
} from '../../src/lib/growth/pokerLeadEngine.mjs';
import {
  announceBlindLevel,
  playBlindClockChime,
} from '../../src/lib/growth/blindClockAudio.mjs';
import { renderQrSvgString } from '../../src/lib/growth/qrSvg.mjs';

export async function getServerSideProps({ params, query }) {
  const rawCode = typeof params?.code === 'string' ? params.code.trim().toUpperCase() : 'HG-LIVE01';
  const initialLang = normalizeGrowthLang(query?.lang);
  return {
    props: {
      initialCode: rawCode || 'HG-LIVE01',
      initialLang,
    },
  };
}

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function BigScreenTvSpectatorPage({ initialCode = 'HG-LIVE01', initialLang = 'en' }) {
  const router = useRouter();
  const [lang, setLang] = useState(initialLang);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const soundEnabledRef = useRef(false);
  const langRef = useRef(initialLang);

  const [eventTitle, setEventTitle] = useState('Live Poker Tournament & Seat Display');
  const [hostName, setHostName] = useState('Smarter.Poker Live Floor');
  const [vertical, setVertical] = useState('home_games');
  const [blindLevels, setBlindLevels] = useState(
    () => calculateHomeGamePlan({ players: 27, buyIn: 50, smallestChip: 100 }).blindLevels
  );
  const [startingStack, setStartingStack] = useState(54700);

  const [clockLevelNum, setClockLevelNum] = useState(1);
  const [clockSecondsLeft, setClockSecondsLeft] = useState(1200);
  const [clockPaused, setClockPaused] = useState(true);

  const [gameMode, setGameMode] = useState('tournament');
  const [cashStakes, setCashStakes] = useState('$1 / $2 NLH');
  const [bombPotIntervalMinutes, setBombPotIntervalMinutes] = useState(20);
  const [bombPotSecondsLeft, setBombPotSecondsLeft] = useState(1200);

  const [playersRemaining, setPlayersRemaining] = useState(9);
  const [totalEntrants, setTotalEntrants] = useState(9);
  const [rebuysCount, setRebuysCount] = useState(0);
  const [bountiesCount, setBountiesCount] = useState(0);
  const [knockoutBountyDollars, setKnockoutBountyDollars] = useState(0);
  const [maxSeats, setMaxSeats] = useState(27);
  const [seatsTaken, setSeatsTaken] = useState(0);

  const [seatAssignments, setSeatAssignments] = useState([]);
  const [sponsorBanners, setSponsorBanners] = useState([]);
  const [sponsorIdx, setSponsorIdx] = useState(0);
  const [podiumWinners, setPodiumWinners] = useState([]);

  const rawQueryCode = typeof router.query.code === 'string' ? router.query.code.trim().toUpperCase() : '';
  const activeCode = rawQueryCode || initialCode || 'HG-LIVE01';

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const applyClockPayload = useCallback((rawClock) => {
    if (!rawClock || typeof rawClock !== 'object') return;

    if (rawClock.event_title || rawClock.eventTitle) {
      setEventTitle(String(rawClock.event_title || rawClock.eventTitle));
    }
    if (rawClock.vertical) {
      setVertical(String(rawClock.vertical));
    }

    const incomingMode = rawClock.game_mode || rawClock.gameMode;
    if (incomingMode === 'cash' || incomingMode === 'tournament') {
      setGameMode(incomingMode);
    }
    if (rawClock.cash_stakes || rawClock.cashStakes) {
      setCashStakes(String(rawClock.cash_stakes || rawClock.cashStakes));
    }
    const bpMins = Number(rawClock.bomb_pot_interval_minutes ?? rawClock.bombPotIntervalMinutes);
    if (Number.isFinite(bpMins) && bpMins >= 1) {
      setBombPotIntervalMinutes(bpMins);
    }

    const incomingBlinds = rawClock.blind_structure ?? rawClock.blindStructure;
    if (Array.isArray(incomingBlinds) && incomingBlinds.length > 0) {
      setBlindLevels(incomingBlinds);
    }

    const lvlNum = Number(
      rawClock.current_level ??
        rawClock.currentLevel ??
        (rawClock.levelIndex !== undefined ? Number(rawClock.levelIndex) + 1 : NaN)
    );
    if (Number.isFinite(lvlNum) && lvlNum >= 1) {
      setClockLevelNum((prevLvl) => {
        if (prevLvl !== lvlNum && soundEnabledRef.current) {
          const list = Array.isArray(incomingBlinds) && incomingBlinds.length > 0 ? incomingBlinds : [];
          const spec = list[lvlNum - 1];
          playBlindClockChime('level_up');
          if (spec) {
            announceBlindLevel({
              level: lvlNum,
              smallBlind: spec.smallBlind,
              bigBlind: spec.bigBlind,
              ante: spec.ante || 0,
              lang: langRef.current,
            });
          }
        }
        return lvlNum;
      });
    }

    const paused = Boolean(rawClock.is_paused ?? rawClock.isPaused ?? true);
    setClockPaused(paused);

    const baseSecs = Number(
      rawClock.remaining_seconds ?? rawClock.remainingSeconds ?? rawClock.secondsLeft ?? NaN
    );
    const startedAtRaw = rawClock.level_started_at ?? rawClock.levelStartedAt ?? null;
    if (Number.isFinite(baseSecs)) {
      if (!paused && startedAtRaw) {
        const startedMs = Date.parse(startedAtRaw);
        const elapsed = Number.isFinite(startedMs)
          ? Math.max(0, Math.floor((Date.now() - startedMs) / 1000))
          : 0;
        const computed = Math.max(0, baseSecs - elapsed);
        setClockSecondsLeft(computed);
        setBombPotSecondsLeft(computed > 0 ? computed : (Number.isFinite(bpMins) && bpMins > 0 ? bpMins * 60 : 1200));
      } else {
        setClockSecondsLeft(Math.max(0, baseSecs));
        setBombPotSecondsLeft(Math.max(0, baseSecs));
      }
    }

    const pRem = Number(rawClock.players_remaining ?? rawClock.playersRemaining);
    if (Number.isFinite(pRem) && pRem >= 0) setPlayersRemaining(pRem);

    const tEnt = Number(rawClock.total_entrants ?? rawClock.totalEntrants);
    if (Number.isFinite(tEnt) && tEnt >= 1) setTotalEntrants(tEnt);

    const rebuys = Number(rawClock.rebuys_count ?? rawClock.rebuysCount);
    if (Number.isFinite(rebuys) && rebuys >= 0) setRebuysCount(rebuys);

    const bounties = Number(rawClock.bounties_count ?? rawClock.bountiesCount);
    if (Number.isFinite(bounties) && bounties >= 0) setBountiesCount(bounties);

    const bountyUsd = Number(rawClock.knockout_bounty_dollars ?? rawClock.knockoutBountyDollars);
    if (Number.isFinite(bountyUsd) && bountyUsd >= 0) setKnockoutBountyDollars(bountyUsd);

    const mSeats = Number(rawClock.max_seats ?? rawClock.maxSeats);
    if (Number.isFinite(mSeats) && mSeats >= 2) setMaxSeats(mSeats);

    const sStack = Number(rawClock.starting_stack ?? rawClock.startingStack);
    if (Number.isFinite(sStack) && sStack >= 100) setStartingStack(sStack);

    const incomingSeats = rawClock.seat_assignments ?? rawClock.seatAssignments;
    if (Array.isArray(incomingSeats)) {
      setSeatAssignments(incomingSeats);
    }

    const incomingSponsors = rawClock.sponsor_banners ?? rawClock.sponsorBanners ?? rawClock.sponsor_slots ?? rawClock.sponsorSlots;
    if (Array.isArray(incomingSponsors) && incomingSponsors.length > 0) {
      setSponsorBanners(incomingSponsors);
    }

    const winners = rawClock.podium_winners ?? rawClock.podiumWinners;
    if (Array.isArray(winners)) {
      setPodiumWinners(winners);
    }
  }, []);

  const fetchInitialSnapshot = useCallback(
    async (codeStr) => {
      if (!codeStr) return;
      try {
        const [scanRes, syncRes] = await Promise.all([
          fetch(`/api/growth/table-scan?code=${encodeURIComponent(codeStr)}`),
          fetch(`/api/growth/clock-sync?code=${encodeURIComponent(codeStr)}`),
        ]);
        const scanBody = await scanRes.json().catch(() => ({}));
        const syncBody = await syncRes.json().catch(() => ({}));

        if (scanRes.ok && scanBody?.ok && scanBody.table) {
          const tbl = scanBody.table;
          if (tbl.title) setEventTitle(tbl.title);
          if (tbl.hostName) setHostName(tbl.hostName);
          if (tbl.vertical) setVertical(tbl.vertical);
          if (Array.isArray(tbl.blindLevels) && tbl.blindLevels.length > 0) {
            setBlindLevels(tbl.blindLevels);
          }
          if (Number.isFinite(Number(tbl.maxSeats))) setMaxSeats(Number(tbl.maxSeats));
          const confirmed = Number(scanBody.seatsTaken ?? tbl.checkedInPlayers ?? 0);
          if (Number.isFinite(confirmed)) {
            setSeatsTaken(confirmed);
            if (confirmed > 0) {
              setTotalEntrants((prev) => Math.max(prev, confirmed));
              setPlayersRemaining((prev) => (prev === 9 && confirmed !== 9 ? confirmed : prev));
            }
          }
          const slots = Array.isArray(tbl.sponsorSlots) ? tbl.sponsorSlots : [];
          if (slots.length > 0) {
            setSponsorBanners(slots);
          }
          if (scanBody.liveClock) {
            applyClockPayload(scanBody.liveClock);
          }
        }

        if (syncRes.ok && syncBody?.ok && syncBody.clock) {
          if (Number.isFinite(Number(syncBody.seatsTaken))) {
            setSeatsTaken(Number(syncBody.seatsTaken));
          }
          applyClockPayload(syncBody.clock);
        }
      } catch {
        /* keep local defaults offline */
      }
    },
    [applyClockPayload]
  );

  useEffect(() => {
    if (router.isReady && router.query.lang) {
      setLang(normalizeGrowthLang(router.query.lang));
    }
    void fetchInitialSnapshot(activeCode);
  }, [router.isReady, router.query.lang, activeCode, fetchInitialSnapshot]);

  // Realtime subscription to `growth-clock:${activeCode}`
  useEffect(() => {
    if (!activeCode) return undefined;
    let channel = null;
    try {
      channel = supabase
        .channel(`growth-clock:${activeCode}`)
        .on('broadcast', { event: 'clock_state' }, (msg) => {
          applyClockPayload(msg?.payload || msg);
        })
        .subscribe();
    } catch {
      /* ignore offline */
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
  }, [activeCode, applyClockPayload]);

  // 1-Second Tournament or Bomb-Pot Countdown Tick + Audio Chimes
  useEffect(() => {
    if (clockPaused) return undefined;

    if (gameMode === 'cash') {
      const timer = window.setInterval(() => {
        setBombPotSecondsLeft((prev) => {
          if (prev === 61 && soundEnabledRef.current) {
            playBlindClockChime('warning_60s');
          }
          if (prev > 1) return prev - 1;
          if (soundEnabledRef.current) {
            playBlindClockChime('bomb_pot');
            announceBlindLevel({
              isBombPot: true,
              lang: langRef.current,
            });
          }
          return Math.max(60, bombPotIntervalMinutes * 60);
        });
      }, 1000);
      return () => window.clearInterval(timer);
    }

    const timer = window.setInterval(() => {
      setClockSecondsLeft((prev) => {
        if (prev === 61 && soundEnabledRef.current) {
          playBlindClockChime('warning_60s');
        }
        if (prev > 1) return prev - 1;
        setClockLevelNum((lvlNum) => {
          const maxLvls = blindLevels.length || 12;
          const nextNum = Math.min(maxLvls, lvlNum + 1);
          const nextSpec = blindLevels[nextNum - 1] || blindLevels[blindLevels.length - 1];
          setClockSecondsLeft((nextSpec?.minutes || 20) * 60);
          if (soundEnabledRef.current && nextSpec) {
            playBlindClockChime('level_up');
            announceBlindLevel({
              level: nextNum,
              smallBlind: nextSpec.smallBlind,
              bigBlind: nextSpec.bigBlind,
              ante: nextSpec.ante || 0,
              lang: langRef.current,
            });
          }
          return nextNum;
        });
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [clockPaused, gameMode, blindLevels, bombPotIntervalMinutes]);

  // 8-Second Rotating Table-Sponsor TV Signage Banner
  useEffect(() => {
    if (sponsorBanners.length <= 1) return undefined;
    const rotator = window.setInterval(() => {
      setSponsorIdx((prev) => (prev + 1) % sponsorBanners.length);
    }, 8000);
    return () => window.clearInterval(rotator);
  }, [sponsorBanners.length]);

  const activeBlind = blindLevels[Math.max(0, clockLevelNum - 1)] || blindLevels[0] || {
    level: 1,
    smallBlind: 100,
    bigBlind: 200,
    ante: 0,
    minutes: 20,
  };
  const nextBlind = blindLevels[clockLevelNum] || null;

  const avgStackChips = useMemo(() => {
    const safeRem = Math.max(1, playersRemaining || 1);
    const totalStacks = Math.max(safeRem, totalEntrants) + Math.max(0, rebuysCount);
    return Math.round((totalStacks * startingStack) / safeRem);
  }, [playersRemaining, totalEntrants, rebuysCount, startingStack]);

  const avgStackBbs = useMemo(() => {
    const bb = Math.max(1, Number(activeBlind?.bigBlind) || 100);
    return Math.round((avgStackChips / bb) * 10) / 10;
  }, [avgStackChips, activeBlind?.bigBlind]);

  const qrSvg = useMemo(() => {
    try {
      return renderQrSvgString(`https://smarter.poker/table-scan/${encodeURIComponent(activeCode)}`, {
        margin: 3,
        pixelSize: 168,
        darkColor: '#050811',
        lightColor: '#ffffff',
      });
    } catch {
      return '';
    }
  }, [activeCode]);

  const activeSponsor = useMemo(() => {
    if (sponsorBanners.length === 0) return null;
    const item = sponsorBanners[sponsorIdx % sponsorBanners.length];
    if (!item) return null;
    if (typeof item === 'string') {
      return { label: 'Official Event Sponsor', name: item };
    }
    const tNum = item.tableNumber || item.table_number;
    const name =
      item.businessName ||
      item.companyName ||
      item.sponsorName ||
      item.name ||
      item.displayName ||
      'Official Event Sponsor';
    return {
      label: tNum ? `Table #${tNum} Official Sponsor` : 'Official Floor Sponsor',
      name: String(name),
    };
  }, [sponsorBanners, sponsorIdx]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) {
      playBlindClockChime('level_up');
      announceBlindLevel({
        level: activeBlind.level,
        smallBlind: activeBlind.smallBlind,
        bigBlind: activeBlind.bigBlind,
        ante: activeBlind.ante || 0,
        lang,
        isBombPot: gameMode === 'cash',
      });
    }
  };

  const handleFullscreen = () => {
    if (typeof document === 'undefined') return;
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        void document.documentElement.requestFullscreen();
      } else if (document.exitFullscreen) {
        void document.exitFullscreen();
      }
    } catch {
      /* ignore browser restrictions */
    }
  };

  const poweredByHref = useMemo(
    () =>
      buildPoweredByOrganizerUrl({
        surface: 'tv_spectator_display',
        vertical,
        code: activeCode,
      }),
    [vertical, activeCode]
  );

  return (
    <>
      <Head>
        <title>{`${eventTitle} - Live TV Clock | Smarter.Poker`}</title>
        <meta
          name="description"
          content="16:9 4K Smart TV And Chromecast Live Poker Tournament Blind Clock, Bomb-Pot Cash Timer, Table Assignments, And Rotating Sponsor Display On Smarter.Poker."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at 50% 0%, rgba(56, 189, 248, 0.14), transparent 52%), radial-gradient(circle at 15% 95%, rgba(16, 185, 129, 0.12), transparent 45%), #050811',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '20px 28px 24px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: '18px',
        }}
      >
        {/* TOP 4K HEADER BAR */}
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '14px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
            paddingBottom: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <span
              style={{
                padding: '6px 14px',
                borderRadius: '10px',
                background: 'rgba(16, 185, 129, 0.18)',
                border: '1px solid rgba(16, 185, 129, 0.45)',
                color: '#34d399',
                fontWeight: 900,
                fontSize: '14px',
                letterSpacing: '1px',
              }}
            >
              {`TABLE CODE: ${activeCode}`}
            </span>
            <div>
              <h1 style={{ margin: 0, fontSize: 'clamp(22px, 2.4vw, 34px)', fontWeight: 900, color: '#f8fafc' }}>
                {eventTitle}
              </h1>
              <div style={{ fontSize: '14px', color: '#94a3b8', fontWeight: 700 }}>
                {`${hostName} | ${clockPaused ? 'Clock Paused / Ready' : 'Live Sync Active'}`}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleToggleSound}
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                border: soundEnabled ? '2px solid #10b981' : '1px solid rgba(255, 255, 255, 0.2)',
                background: soundEnabled ? 'rgba(16, 185, 129, 0.2)' : '#111827',
                color: soundEnabled ? '#34d399' : '#cbd5e1',
                fontWeight: 800,
                fontSize: '13.5px',
                cursor: 'pointer',
              }}
            >
              {soundEnabled ? 'Sound & Voice Alerts: On' : 'Sound & Voice Alerts: Off'}
            </button>

            <button
              type="button"
              onClick={handleFullscreen}
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                background: 'rgba(56, 189, 248, 0.14)',
                color: '#38bdf8',
                fontWeight: 800,
                fontSize: '13.5px',
                cursor: 'pointer',
              }}
            >
              Fullscreen TV Display
            </button>

            <Link
              href={`/league/${encodeURIComponent(activeCode)}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid rgba(255, 255, 255, 0.16)',
                background: '#111827',
                color: '#f8fafc',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '13.5px',
              }}
            >
              Season Standings
            </Link>
          </div>
        </header>

        {/* ROTATING TABLE-SPONSOR TV SIGNAGE BANNER */}
        <section
          aria-label="Official Table Sponsor Signage"
          style={{
            background: 'linear-gradient(90deg, rgba(16, 185, 129, 0.15) 0%, rgba(56, 189, 248, 0.15) 100%)',
            border: '1px solid rgba(56, 189, 248, 0.38)',
            borderRadius: '16px',
            padding: '12px 22px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <span
              style={{
                padding: '4px 12px',
                borderRadius: '999px',
                background: '#050811',
                border: '1px solid rgba(52, 211, 153, 0.5)',
                color: '#34d399',
                fontSize: '12px',
                fontWeight: 900,
                textTransform: 'uppercase',
                letterSpacing: '0.8px',
              }}
            >
              {activeSponsor ? activeSponsor.label : 'Live Sponsor Signage Ready'}
            </span>
            <span style={{ fontSize: 'clamp(18px, 2vw, 26px)', fontWeight: 900, color: '#ffffff' }}>
              {activeSponsor
                ? activeSponsor.name
                : `Scan QR Code ${activeCode} For Pocket Blind Clock & Seat Assignment`}
            </span>
          </div>

          {sponsorBanners.length > 1 && (
            <span style={{ fontSize: '13px', fontWeight: 800, color: '#cbd5e1' }}>
              {`Sponsor ${(sponsorIdx % sponsorBanners.length) + 1} Of ${sponsorBanners.length}`}
            </span>
          )}
        </section>

        {/* PODIUM WINNERS CALLOUT WHEN TOURNAMENT CONCLUDES */}
        {podiumWinners.length > 0 && (
          <section
            style={{
              background: 'rgba(16, 185, 129, 0.16)',
              border: '2px solid #10b981',
              borderRadius: '18px',
              padding: '16px 24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexWrap: 'wrap',
              gap: '24px',
            }}
          >
            <span style={{ fontSize: '15px', fontWeight: 900, color: '#34d399', textTransform: 'uppercase' }}>
              Official Tournament Podium:
            </span>
            {podiumWinners.map((w, idx) => (
              <span key={idx} style={{ fontSize: '20px', fontWeight: 900, color: '#ffffff' }}>
                {`#${w.place || idx + 1} ${w.name || 'Winner'}`}
              </span>
            ))}
          </section>
        )}

        {/* CENTER 16:9 MAIN CLOCK + CORNER QR CHECK-IN GRID */}
        <main
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) 300px',
            gap: '22px',
            alignItems: 'stretch',
            flex: 1,
          }}
        >
          {/* GIANT READABLE BLINDS & COUNTDOWN */}
          <section
            style={{
              background: 'linear-gradient(180deg, rgba(17, 24, 39, 0.92) 0%, rgba(5, 8, 17, 0.96) 100%)',
              border: '2px solid rgba(56, 189, 248, 0.42)',
              borderRadius: '24px',
              padding: '28px 32px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                fontSize: 'clamp(16px, 1.8vw, 24px)',
                fontWeight: 900,
                color: '#34d399',
                textTransform: 'uppercase',
                letterSpacing: '2px',
              }}
            >
              {gameMode === 'cash'
                ? `Live Cash Game Mode | Recurring ${bombPotIntervalMinutes}-Minute Bomb Pot Timer`
                : `Blind Level ${activeBlind.level} Of ${blindLevels.length}`}
            </div>

            <div
              style={{
                fontSize: 'clamp(76px, 13vw, 168px)',
                lineHeight: 1.02,
                fontWeight: 900,
                fontVariantNumeric: 'tabular-nums',
                color: clockPaused ? '#f8fafc' : '#34d399',
                margin: '10px 0',
              }}
            >
              {formatClock(gameMode === 'cash' ? bombPotSecondsLeft : clockSecondsLeft)}
            </div>

            <div
              style={{
                fontSize: 'clamp(36px, 5.2vw, 74px)',
                lineHeight: 1.1,
                fontWeight: 900,
                color: '#38bdf8',
                marginBottom: '10px',
              }}
            >
              {gameMode === 'cash'
                ? cashStakes
                : `${Number(activeBlind.smallBlind || 0).toLocaleString()} / ${Number(activeBlind.bigBlind || 0).toLocaleString()}${
                    activeBlind.ante ? ` + BBA ${Number(activeBlind.ante).toLocaleString()}` : ''
                  }`}
            </div>

            <div style={{ fontSize: 'clamp(16px, 1.8vw, 24px)', fontWeight: 700, color: '#cbd5e1' }}>
              {gameMode === 'cash'
                ? 'All Active Seats Post Bomb Pot Ante When Countdown Reaches Zero'
                : nextBlind
                  ? `Next Level ${nextBlind.level}: ${Number(nextBlind.smallBlind || 0).toLocaleString()} / ${Number(nextBlind.bigBlind || 0).toLocaleString()}${
                      nextBlind.ante ? ` (BBA ${Number(nextBlind.ante).toLocaleString()})` : ''
                    }`
                  : 'Final Scheduled Blind Level'}
            </div>
          </section>

          {/* CORNER QR CHECK-IN CARD & LIVE SEAT ASSIGNMENTS TICKER */}
          <aside
            style={{
              background: '#0b1222',
              border: '1px solid rgba(16, 185, 129, 0.38)',
              borderRadius: '24px',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              alignItems: 'center',
              textAlign: 'center',
              gap: '14px',
            }}
          >
            <div>
              <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#34d399', textTransform: 'uppercase' }}>
                Scan For Pocket Clock & Seat
              </div>
              {qrSvg && (
                <div
                  style={{
                    background: '#ffffff',
                    padding: '10px',
                    borderRadius: '16px',
                    marginTop: '10px',
                    display: 'inline-block',
                    lineHeight: 0,
                  }}
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              )}
              <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#f8fafc', marginTop: '10px' }}>
                {`Smarter.Poker/Table-Scan/${activeCode}`}
              </div>
              <div style={{ fontSize: '12.5px', color: '#94a3b8', marginTop: '3px' }}>
                {`${seatsTaken} Of ${maxSeats} Seats Checked In`}
              </div>
            </div>

            <div
              style={{
                width: '100%',
                background: '#050811',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '14px',
                padding: '12px',
                textAlign: 'left',
                flex: 1,
                overflowY: 'auto',
                maxHeight: '220px',
              }}
            >
              <div
                style={{
                  fontSize: '11.5px',
                  fontWeight: 900,
                  color: '#38bdf8',
                  textTransform: 'uppercase',
                  marginBottom: '8px',
                }}
              >
                Table & Seat Assignments
              </div>
              {seatAssignments.length === 0 ? (
                <div style={{ fontSize: '12.5px', color: '#94a3b8', lineHeight: 1.45 }}>
                  Players Receive Automatic Balanced Table And Seat Assignments Upon QR Check-In.
                </div>
              ) : (
                <div style={{ display: 'grid', gap: '6px' }}>
                  {seatAssignments.slice(0, 12).map((s, idx) => (
                    <div
                      key={`${s.playerKey || idx}`}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '12.5px',
                        paddingBottom: '4px',
                        borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
                      }}
                    >
                      <span style={{ fontWeight: 800, color: '#f8fafc' }}>
                        {s.displayName || 'Player'}
                      </span>
                      <span style={{ fontWeight: 900, color: '#34d399' }}>
                        {`T${s.tableNumber || 1} - S${s.seatNumber || 1}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </main>

        {/* LIVE 5-CARD HUD STRIP */}
        <section
          aria-label="Live Tournament Metrics Strip"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: '12px',
          }}
        >
          <div
            style={{
              background: '#0b1222',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
              Players Remaining
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
              {`${playersRemaining} / ${Math.max(playersRemaining, totalEntrants)}`}
            </div>
          </div>

          <div
            style={{
              background: '#0b1222',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
              Rebuys Recorded
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
              {rebuysCount}
            </div>
          </div>

          <div
            style={{
              background: '#0b1222',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
              Average Stack (BBs)
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#34d399', marginTop: '4px' }}>
              {gameMode === 'cash' ? 'Deep Cash' : `${avgStackBbs} BB`}
            </div>
          </div>

          <div
            style={{
              background: '#0b1222',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
              Next Blind Level
            </div>
            <div style={{ fontSize: '24px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
              {gameMode === 'cash'
                ? `${bombPotIntervalMinutes}m Cycle`
                : nextBlind
                  ? `${Number(nextBlind.smallBlind).toLocaleString()} / ${Number(nextBlind.bigBlind).toLocaleString()}`
                  : 'Final Level'}
            </div>
          </div>

          <div
            style={{
              background: '#0b1222',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
              Knockout Bounties
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
              {knockoutBountyDollars > 0
                ? `${bountiesCount} ($${knockoutBountyDollars} KO)`
                : `${bountiesCount} KOs`}
            </div>
          </div>
        </section>

        {/* SUBTLE POWERED BY SMARTER.POKER FOOTER */}
        <footer
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            fontSize: '13px',
            color: '#94a3b8',
            paddingTop: '6px',
          }}
        >
          <span>Wireless Host Remote Control Ready Via Mobile Pocket Clock</span>
          <a
            href={poweredByHref}
            style={{
              color: '#38bdf8',
              fontWeight: 800,
              textDecoration: 'none',
            }}
          >
            Powered By Smarter.Poker - Free Smart TV Blind Clocks & Seat Check-In
          </a>
        </footer>
      </div>
    </>
  );
}
