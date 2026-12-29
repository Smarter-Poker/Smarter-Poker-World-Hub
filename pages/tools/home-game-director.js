/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  HOME GAME TOURNAMENT DIRECTOR BLIND CLOCK, REBUY & PAYOUT CONSOLE
 *  (pages/tools/home-game-director.js)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Live Home Game Tournament Director Blind Clock, Rebuy/Add-On Prize Pool
 * Counter, Table Average M-Ratio Monitor, and Payout Splitter Console.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import HubPageSummary from '../../src/components/seo/HubPageSummary';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import r3 from '../../src/components/tools/ToolPagesR3.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  HOME_GAME_DIRECTOR_BLIND_LEVELS,
  HOME_GAME_DIRECTOR_DEFAULTS,
  HOME_GAME_DIRECTOR_MODEL_LINE,
  HOME_GAME_PAYOUT_RULES,
  computeHomeGameDirector,
  formatDirectorDollars,
  normalizeDirectorInputs,
} from '../../src/lib/poker/tools/home-game-director.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';
import {
  HOME_GAME_CURRENCIES,
  formatHomeGameMoney,
  settleHomeGameCashLedger,
  drawHomeGameSeats,
  formatCashLedgerCsv,
  calculateHomeGameBountyPayouts,
  formatTournamentRecapText,
} from '../../src/lib/home-games/homeGameSolvers.mjs';
import { safeCopyToClipboard } from '../../src/lib/clipboard';

const BLIND_LEVELS = HOME_GAME_DIRECTOR_BLIND_LEVELS;
const DEFAULTS = HOME_GAME_DIRECTOR_DEFAULTS;

const DIRECTOR_PRESETS = [
  {
    id: 'single_table_9p_50',
    label: '9-Player Friday Night Home MTT ($50 Buy-In + 3 Rebuys + 4 Add-Ons)',
    players: 9,
    buyin: 50,
    rebuys: 3,
    addons: 4,
    stack: 20000,
    levelMins: 20,
  },
  {
    id: 'two_table_18p_100',
    label: '18-Player 2-Table Championship ($100 Buy-In + 6 Rebuys + 8 Add-Ons)',
    players: 18,
    buyin: 100,
    rebuys: 6,
    addons: 8,
    stack: 30000,
    levelMins: 20,
  },
  {
    id: 'turbo_6max_shootout',
    label: '6-Max Turbo Shootout ($40 Buy-In / 15-Minute Levels / Freezeout)',
    players: 6,
    buyin: 40,
    rebuys: 0,
    addons: 0,
    stack: 15000,
    levelMins: 15,
  },
  {
    id: 'deepstack_league_24p',
    label: '24-Player Monthly League Major ($150 Buy-In / 40,000 Starting Stack)',
    players: 24,
    buyin: 150,
    rebuys: 8,
    addons: 10,
    stack: 40000,
    levelMins: 25,
  },
];

const DIRECTOR_FAQS = [
  {
    question: 'How Do You Pace A Home Game Tournament So It Finishes In Exactly 4 Hours?',
    answer:
      'A No-Limit Holdem Tournament Almost Always Concludes When The Total Chips In Play Equal 20 To 25 Big Blinds. With 10 Players Starting With 20,000 Chips (200,000 Total Chips), The Tournament Will End Around The 4,000/8,000 Or 5,000/10,000 Blind Level (Level 11 Or 12, Which Reaches Completion At 3.5 To 4 Hours Using 20-Minute Levels).',
  },
  {
    question: 'How Should A Home Game Split The Prize Pool For 8 To 12 Players?',
    answer:
      'For A Single-Table 8 To 10 Player Home Game, A Common House Convention (Not A TDA Rule) Pays The Top 3 Finishers At 50% For 1st Place, 30% For 2nd Place, And 20% For 3rd Place. For 15 Or More Players Across Two Tables, Pay The Top 4 Finishers At 45% / 27% / 16% / 12%. With 3 Players This Console Pays 2 Places At 65% / 35%, And Heads-Up The Winner Takes All, So A Place Is Never Paid To A Seat That Does Not Exist.',
  },
  {
    question: 'Why Should Home Game Directors Use Big Blind Antes (BBA) Instead Of Individual Antes?',
    answer:
      'With A Big Blind Ante, Only The Player In The Big Blind Posts A Single Ante Chip Equal To The Big Blind Size For The Entire Table. That Eliminates Small-Denomination Change-Making And Speeds Up Home-Dealt Hands By 25% To 30%.',
  },
];

export default function HomeGameDirectorPage({
  initialPlayers = DEFAULTS.players,
  initialBuyin = DEFAULTS.buyin,
  initialRebuys = DEFAULTS.rebuys,
  initialAddons = DEFAULTS.addons,
  initialStack = DEFAULTS.stack,
  initialLevelMins = DEFAULTS.levelMins,
}) {
  const router = useRouter();
  const [players, setPlayers] = useState(initialPlayers);
  const [buyin, setBuyin] = useState(initialBuyin);
  const [rebuys, setRebuys] = useState(initialRebuys);
  const [addons, setAddons] = useState(initialAddons);
  const [stack, setStack] = useState(initialStack);
  const [levelMins, setLevelMins] = useState(initialLevelMins);
  const [currentLevelIdx, setCurrentLevelIdx] = useState(2);
  const [playersRemaining, setPlayersRemaining] = useState(7);
  const [clockSecLeft, setClockSecLeft] = useState(initialLevelMins * 60);
  const [isClockRunning, setIsClockRunning] = useState(false);
  // The page promises a full-screen blind clock for a TV or a laptop on the
  // table: the clock panel itself goes full screen (Fullscreen API), and the
  // button tracks the browser's own state so Escape keeps it in step.
  const clockRef = useRef(null);
  const [isClockFullScreen, setIsClockFullScreen] = useState(false);
  const [canFullScreen, setCanFullScreen] = useState(false);
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    setCanFullScreen(Boolean(document.fullscreenEnabled));
    const sync = () => setIsClockFullScreen(document.fullscreenElement === clockRef.current && clockRef.current !== null);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggleClockFullScreen = () => {
    if (typeof document === 'undefined' || !clockRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      clockRef.current.requestFullscreen?.().catch(() => {});
    }
  };
  const [activePresetId, setActivePresetId] = useState('single_table_9p_50');
  const [currency, setCurrency] = useState('USD');
  const [ledgerRows, setLedgerRows] = useState([
    { name: 'Alex', buyIn: 100, cashOut: 240 },
    { name: 'Jordan', buyIn: 100, cashOut: 60 },
    { name: 'Taylor', buyIn: 150, cashOut: 50 },
    { name: 'Morgan', buyIn: 50, cashOut: 50 },
  ]);
  const [copiedSettlement, setCopiedSettlement] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [seatNamesText, setSeatNamesText] = useState('Alex, Jordan, Taylor, Morgan, Casey, Riley, Sam, Jamie, Quinn');
  const [maxSeatsPerTable, setMaxSeatsPerTable] = useState(9);
  const [seatSeed, setSeatSeed] = useState(1);
  const [copiedSeats, setCopiedSeats] = useState(false);
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);
  const [bountyPerEntry, setBountyPerEntry] = useState(10);
  const [finisherNames, setFinisherNames] = useState(['Alex', 'Jordan', 'Taylor', 'Morgan']);
  const [copiedRecap, setCopiedRecap] = useState(false);

  const playClockAlert = (levelObj, isWarning = false) => {
    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = isWarning ? 660 : 880;
        gain.gain.value = 0.12;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + (isWarning ? 0.18 : 0.35));
      }
    } catch (_err) {
      // ignore audio context restrictions
    }
    if (!isWarning && levelObj && typeof window.speechSynthesis !== 'undefined') {
      try {
        const msg = new window.SpeechSynthesisUtterance(
          `Level ${levelObj.level}. Blinds are now ${levelObj.sb} and ${levelObj.bb}. Big blind ante ${levelObj.ante}.`
        );
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(msg);
      } catch (_err) {
        // ignore speech synthesis restrictions
      }
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem('sp_home_game_director_v1');
      if (!saved) return;
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed.ledgerRows) && parsed.ledgerRows.length > 0) setLedgerRows(parsed.ledgerRows);
      if (typeof parsed.currency === 'string' && HOME_GAME_CURRENCIES[parsed.currency]) setCurrency(parsed.currency);
      if (typeof parsed.seatNamesText === 'string' && parsed.seatNamesText.trim()) setSeatNamesText(parsed.seatNamesText);
    } catch (_err) {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        'sp_home_game_director_v1',
        JSON.stringify({ ledgerRows, currency, seatNamesText, currentLevelIdx, playersRemaining })
      );
    } catch (_err) {
      // ignore storage quota errors
    }
  }, [ledgerRows, currency, seatNamesText, currentLevelIdx, playersRemaining]);

  const seatDrawResult = useMemo(
    () => drawHomeGameSeats({ players: seatNamesText, maxPerTable: maxSeatsPerTable, seed: seatSeed }),
    [seatNamesText, maxSeatsPerTable, seatSeed]
  );

  const handleDownloadLedgerCsv = () => {
    if (typeof document === 'undefined') return;
    const csv = formatCashLedgerCsv(cashSettlement);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smarter-poker-cash-ledger-${currency.toLowerCase()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopySeats = async () => {
    const ok = await safeCopyToClipboard(seatDrawResult.summaryText);
    if (ok) {
      setCopiedSeats(true);
      setTimeout(() => setCopiedSeats(false), 2500);
    }
  };

  const handleCopyLiveTableLink = async () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://smarter.poker';
    const url = `${origin}/tools/home-game-director?players=${players}&buyin=${buyin}&rebuys=${rebuys}&addons=${addons}&stack=${stack}&levelMins=${levelMins}&currency=${currency}`;
    const ok = await safeCopyToClipboard(url);
    if (ok) {
      setCopiedShareUrl(true);
      setTimeout(() => setCopiedShareUrl(false), 2500);
    }
  };

  const handleResetSavedGame = () => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('sp_home_game_director_v1');
      } catch (_err) {
        // ignore
      }
    }
    setCurrentLevelIdx(0);
    setClockSecLeft(normalizeDirectorInputs({ levelMins }).levelMins * 60);
    setIsClockRunning(false);
    setLedgerRows([
      { name: 'Alex', buyIn: 100, cashOut: 240 },
      { name: 'Jordan', buyIn: 100, cashOut: 60 },
      { name: 'Taylor', buyIn: 150, cashOut: 50 },
      { name: 'Morgan', buyIn: 50, cashOut: 50 },
    ]);
  };

  const cashSettlement = useMemo(
    () => settleHomeGameCashLedger({ players: ledgerRows, currency }),
    [ledgerRows, currency]
  );

  const updateLedgerRow = (idx, field, value) => {
    setLedgerRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: field === 'name' ? value : value } : row))
    );
  };

  const addLedgerRow = () => {
    setLedgerRows((prev) => [...prev, { name: `Player ${prev.length + 1}`, buyIn: 100, cashOut: 100 }]);
  };

  const handleCopySettlement = async () => {
    const ok = await safeCopyToClipboard(cashSettlement.summaryText);
    if (ok) {
      setCopiedSettlement(true);
      setTimeout(() => setCopiedSettlement(false), 2500);
    }
  };

  useSolvedSpotUrlSync(
    { players, buyin, rebuys, addons, stack, levelMins },
    {
      // Shared defaults and limits; a shared 0 (a freezeout) is kept as 0.
      players: (v) => setPlayers(normalizeDirectorInputs({ players: v }).players),
      buyin: (v) => setBuyin(normalizeDirectorInputs({ buyin: v }).buyin),
      rebuys: (v) => setRebuys(normalizeDirectorInputs({ rebuys: v }).rebuys),
      addons: (v) => setAddons(normalizeDirectorInputs({ addons: v }).addons),
      stack: (v) => setStack(normalizeDirectorInputs({ stack: v }).stack),
      levelMins: (v) => setLevelMins(normalizeDirectorInputs({ levelMins: v }).levelMins),
    }
  );

  useEffect(() => {
    if (!isClockRunning) return undefined;
    const t = setInterval(() => {
      setClockSecLeft((prev) => {
        if (prev === 61) {
          playClockAlert(null, true);
        }
        if (prev <= 1) {
          setCurrentLevelIdx((idx) => {
            const nextIdx = Math.min(BLIND_LEVELS.length - 1, idx + 1);
            playClockAlert(BLIND_LEVELS[nextIdx], false);
            return nextIdx;
          });
          return normalizeDirectorInputs({ levelMins }).levelMins * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [isClockRunning, levelMins]);

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setPlayers(preset.players);
    setBuyin(preset.buyin);
    setRebuys(preset.rebuys);
    setAddons(preset.addons);
    setStack(preset.stack);
    setLevelMins(preset.levelMins);
    setPlayersRemaining(Math.max(2, preset.players - 2));
    setClockSecLeft(preset.levelMins * 60);
    setIsClockRunning(false);
  };

  const metrics = useMemo(() => {
    // All arithmetic lives in src/lib/poker/tools/home-game-director.mjs.
    const d = computeHomeGameDirector({
      players,
      buyin,
      rebuys,
      addons,
      stack,
      levelMins,
      playersRemaining,
      levelIdx: currentLevelIdx,
    });
    const {
      players: safePlayers,
      buyin: safeBuyin,
      rebuys: safeRebuys,
      addons: safeAddons,
      stack: safeStack,
      levelMins: safeLevelMins,
    } = d.inputs;
    const safeRem = d.playersRemaining;
    const totalPrizePool = d.prizePool;
    const { totalChipsInPlay, avgStackChips, activeBlind, nextBlind, payouts } = d;
    const avgStackBb = d.avgStackBb.toFixed(1);
    const avgMRatio = d.avgMRatio.toFixed(1);

    const mm = String(Math.floor(clockSecLeft / 60)).padStart(2, '0');
    const ss = String(clockSecLeft % 60).padStart(2, '0');

    return {
      safePlayers,
      safeBuyin,
      safeRebuys,
      safeAddons,
      safeStack,
      safeLevelMins,
      safeRem,
      totalPrizePool,
      payoutRule: d.payoutRule,
      placesPaid: d.placesPaid,
      totalChipsInPlay,
      avgStackChips,
      avgStackBb,
      avgMRatio,
      activeBlind,
      nextBlind,
      payouts,
      clockFormatted: `${mm}:${ss}`,
    };
  }, [players, buyin, rebuys, addons, stack, levelMins, playersRemaining, currentLevelIdx, clockSecLeft]);

  const canonicalPath = '/tools/home-game-director';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Home Game Tournament Director';
  const pageDesc =
    'Run Your Live Home Game Poker Tournament With A Full-Screen Blind Clock, Rebuy And Add-On Prize Pool Counter, Table Average M-Ratio Monitor, And Payout Splitter.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Home Game Tournament Director Blind Clock & Payout Console',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Home Game Tournament Director', canonicalPath],
      ],
      faqs: DIRECTOR_FAQS,
      howTo: {
        name: 'How To Run A Home Game Poker Tournament With The Live Director Console',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Players, Buy-In Amount, Starting Stack, And Level Duration',
            text: 'Configure Initial Entrants, Starting Chip Stack, And Blind Level Minutes.',
          },
          {
            name: 'Start The Live Blind Timer And Log Rebuys, Add-Ons, And Bustouts',
            text: 'Increment Rebuys And Add-Ons During Late Registration And Track Remaining Players.',
          },
          {
            name: 'Display Live Average Stack In Big Blinds, M-Ratio, And Payout Splits',
            text: 'Broadcast Current And Next Blinds Along With Prize Pool Payouts Sized To The Field.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = `Home Game Tournament Director (${metrics.safePlayers} Players + ${metrics.safeRebuys} Rebuys + ${metrics.safeAddons} Add-Ons @ $${metrics.safeBuyin}): Prize Pool = ${formatDirectorDollars(metrics.totalPrizePool)} | Level ${metrics.activeBlind.level} (${metrics.activeBlind.sb}/${metrics.activeBlind.bb}/${metrics.activeBlind.ante}) | Avg Stack = ${metrics.avgStackChips.toLocaleString('en-US')} (${metrics.avgStackBb} BB / M=${metrics.avgMRatio})`;
  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Cast This <strong>Home Game Tournament Director Console</strong> To Any TV Or Tablet To Run A TDA-Compliant <strong>Big Blind Ante Level Clock</strong> While Tracking Live <strong>Rebuys, Add-Ons, Average M-Ratio, And Automatic Payout Splits That Always Add Up To The Prize Pool</strong>.
    </p>
  );

  return (
    <>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />
      <Head>
        <link
          rel="alternate"
          type="application/rss+xml"
          title="Home Game Tournament Director RSS - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
        <link
          rel="alternate"
          type="application/feed+json"
          title="Home Game Tournament Director JSON Feed - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.json"
        />
      </Head>

      <ToolPageShell
        slug="home-game-director"
        crumb="Home Game Tournament Director"
        heading="Live Home Game Tournament Director Blind Clock, Rebuy & Payout Console"
        helpAnswer={directAnswer}
        faqs={DIRECTOR_FAQS}
        embed={isEmbed}
        intro={isEmbed ? null : directAnswer}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Home Game Tournament Director"
            toolPath={canonicalPath}
            summaryText={summaryText}
            presets={DIRECTOR_PRESETS}
            onSelectPreset={handleSelectPreset}
            activePresetId={activePresetId}
          />
        )}

        <section className="sd-panel sd-tool-panel" aria-label="Interactive Home Game Tournament Director Console">
          {/* High-Visibility TV Blind Clock */}
          <div ref={clockRef} className={r3.clock} data-running={isClockRunning ? 'true' : 'false'} data-fullscreen={isClockFullScreen ? 'true' : 'false'}>
            <p className={r3.clockEyebrow}>
              Level {metrics.activeBlind.level} ({metrics.safeLevelMins}-Min Levels) • {metrics.safeRem} Of {metrics.safePlayers} Players Remaining
            </p>
            <p className={r3.clockTime} role="timer" aria-live="off">
              {metrics.clockFormatted}
            </p>
            <p className={r3.clockBlinds}>
              Blinds: {metrics.activeBlind.sb.toLocaleString('en-US')} / {metrics.activeBlind.bb.toLocaleString('en-US')} (BBA {metrics.activeBlind.ante.toLocaleString('en-US')})
            </p>
            <p className={r3.clockNext}>
              Next Level {metrics.nextBlind.level}: {metrics.nextBlind.sb.toLocaleString('en-US')} / {metrics.nextBlind.bb.toLocaleString('en-US')} (BBA {metrics.nextBlind.ante.toLocaleString('en-US')})
            </p>

            <div className={r3.clockActions}>
              <button
                type="button"
                className="sd-button sd-primary"
                onClick={() => setIsClockRunning((r) => !r)}
              >
                {isClockRunning ? 'Pause Level Clock' : 'Start Level Clock'}
              </button>
              {canFullScreen && (
                <button
                  type="button"
                  className="sd-button"
                  aria-pressed={isClockFullScreen}
                  onClick={toggleClockFullScreen}
                  data-clock-fullscreen=""
                >
                  {isClockFullScreen ? 'Exit Full Screen' : 'Full Screen Clock'}
                </button>
              )}
              <button
                type="button"
                className="sd-button"
                onClick={() => {
                  setCurrentLevelIdx((i) => Math.max(0, i - 1));
                  setClockSecLeft(metrics.safeLevelMins * 60);
                }}
              >
                Prev Level
              </button>
              <button
                type="button"
                className="sd-button"
                onClick={() => {
                  setCurrentLevelIdx((i) => Math.min(BLIND_LEVELS.length - 1, i + 1));
                  setClockSecLeft(metrics.safeLevelMins * 60);
                }}
              >
                Next Level
              </button>
              <button
                type="button"
                className="sd-button"
                onClick={() => setPlayersRemaining((p) => Math.max(1, p - 1))}
              >
                Player Eliminated (-1)
              </button>
              <button
                type="button"
                data-testid="clock-sound-toggle"
                className="sd-button"
                aria-pressed={soundEnabled}
                onClick={() => setSoundEnabled((s) => !s)}
              >
                {soundEnabled ? 'Voice & Bell Alerts: On' : 'Voice & Bell Alerts: Muted'}
              </button>
              <button
                type="button"
                data-testid="reset-saved-game-btn"
                className="sd-button"
                onClick={handleResetSavedGame}
              >
                Reset Saved Game
              </button>
              <button
                type="button"
                data-testid="copy-live-table-share-link"
                className="sd-button"
                onClick={handleCopyLiveTableLink}
              >
                {copiedShareUrl ? 'Copied Table Link!' : 'Copy Live Table Share Link'}
              </button>
            </div>
          </div>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Display Currency</span>
              <select
                className="sd-input"
                aria-label="Display Currency"
                data-testid="home-game-currency-select"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {Object.values(HOME_GAME_CURRENCIES).map((c) => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
            </label>
            {[
              { label: `Initial Players Seated`, val: players, set: setPlayers, step: 1 },
              { label: `Buy-In / Rebuy Amount (${HOME_GAME_CURRENCIES[currency]?.symbol || '$'})`, val: buyin, set: setBuyin, step: 5 },
              { label: 'Total Rebuys Logged', val: rebuys, set: setRebuys, step: 1 },
              { label: 'Total Add-Ons Logged', val: addons, set: setAddons, step: 1 },
              { label: 'Starting Chip Stack', val: stack, set: setStack, step: 5000 },
              { label: 'Blind Level Duration (Mins)', val: levelMins, set: setLevelMins, step: 5 },
            ].map((inp) => (
              <label key={inp.label} className="sd-field">
                <span className="sd-field-label">{inp.label}</span>
                <input
                  className="sd-input"
                  type="number"
                  inputMode="numeric"
                  step={inp.step}
                  value={inp.val}
                  onChange={(e) => inp.set(e.target.value)}
                />
              </label>
            ))}
          </div>

          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Live Total Prize Pool</span>
              <span className="sd-metric-value sd-emphasis">{formatHomeGameMoney(metrics.totalPrizePool, currency)}</span>
              <span className="sd-metric-note">{metrics.safePlayers} Entries + {metrics.safeRebuys} Rebuys + {metrics.safeAddons} Add-Ons</span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Average Stack &amp; M-Ratio</span>
              <span className="sd-metric-value">{metrics.avgStackBb}<span className="sd-metric-unit">BB (M = {metrics.avgMRatio})</span></span>
              <span className="sd-metric-note">
                {metrics.avgStackChips.toLocaleString('en-US')} Avg Chips ({metrics.totalChipsInPlay.toLocaleString('en-US')} Total)
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Live Payout Ladder Split</span>
              <ul className={r3.ladder}>
                {metrics.payouts.map((p) => (
                  <li key={p.place}>
                    <span>{p.place}:</span> <strong>{formatHomeGameMoney(p.amount, currency)}</strong>
                  </li>
                ))}
              </ul>
              <span className="sd-metric-note">{metrics.payoutRule}</span>
            </div>
          </div>
          <p className="sd-tool-note">
            {HOME_GAME_DIRECTOR_MODEL_LINE} Split Rule By Field Size: {HOME_GAME_PAYOUT_RULES.map((r) => r.rule).join('; ')}.
          </p>
          {!isEmbed && (
            <div className="sd-tool-links">
              <button
                type="button"
                data-testid="print-blind-payout-sheet"
                className="sd-button sd-primary"
                onClick={() => {
                  if (typeof window !== 'undefined' && typeof window.print === 'function') {
                    window.print();
                  }
                }}
              >
                Print 1-Page Blind &amp; Payout Sheet
              </button>
              <span className="sd-tool-note">
                Prints Clean Table Sheet With Blind Levels, Prize Pool &amp; Payout Ladder (Powered By Smarter.Poker)
              </span>
              <Link
                href={`/tools/icm-calculator?pool=${metrics.totalPrizePool}&players=${metrics.safeRem}`}
                data-testid="final-table-icm-chop-bridge"
                className="sd-button"
              >
                Final-Table ICM Chop Bridge
              </Link>
              <Link
                href={`/tools/payout-calculator?players=${metrics.safePlayers}&buyin=${metrics.safeBuyin}`}
                className="sd-button"
              >
                Custom Payout Splitter
              </Link>
              <Link
                href={`/auth/signup?redirect=${encodeURIComponent(`/tools/home-game-director?players=${metrics.safePlayers}&buyin=${metrics.safeBuyin}&rebuys=${metrics.safeRebuys}&addons=${metrics.safeAddons}&stack=${metrics.safeStack}&levelMins=${metrics.safeLevelMins}`)}&source=home-games&intent=save-setup`}
                data-testid="save-setup-next-week-cta"
                className="sd-button"
              >
                Save &amp; Reuse Next Week Free
              </Link>
            </div>
          )}
        </section>

        {!isEmbed && (
          <section
            id="cash-ledger"
            data-testid="home-game-cash-settlement-ledger"
            className="sd-panel sd-tool-panel"
            aria-label="Home Cash Game Buy-In Ledger & Minimum-Transfer Settlement Calculator"
          >
            <h2 className="sd-section-title">
              Cash-Game Buy-In Ledger &amp; Minimum-Transfer Settlement Calculator ({currency})
            </h2>
            <p className="sd-tool-note">
              Enter Each Player Total Buy-Ins And Final Cash-Out Stack To Verify Zero-Sum Chip Integrity And Compute The Fewest Possible Venmo, Zelle, Or Cash Transfers.
            </p>
            <div className="sd-tool-table-frame">
              <table className="sd-tool-table sd-stack">
                <thead>
                  <tr>
                    <th scope="col">Player</th>
                    <th scope="col">Total Buy-Ins ({HOME_GAME_CURRENCIES[currency]?.symbol || '$'})</th>
                    <th scope="col">Final Cash-Out ({HOME_GAME_CURRENCIES[currency]?.symbol || '$'})</th>
                    <th scope="col">Net Result</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerRows.map((row, idx) => (
                    <tr key={`ledger-${idx}`}>
                      <td data-label="Player">
                        <input
                          className="sd-input"
                          type="text"
                          aria-label={`Player ${idx + 1} Name`}
                          value={row.name}
                          onChange={(e) => updateLedgerRow(idx, 'name', e.target.value)}
                        />
                      </td>
                      <td data-label="Total Buy-Ins">
                        <input
                          className="sd-input"
                          type="number"
                          inputMode="decimal"
                          aria-label={`Player ${idx + 1} Buy-In`}
                          value={row.buyIn}
                          onChange={(e) => updateLedgerRow(idx, 'buyIn', e.target.value)}
                        />
                      </td>
                      <td data-label="Final Cash-Out">
                        <input
                          className="sd-input"
                          type="number"
                          inputMode="decimal"
                          aria-label={`Player ${idx + 1} Cash-Out`}
                          value={row.cashOut}
                          onChange={(e) => updateLedgerRow(idx, 'cashOut', e.target.value)}
                        />
                      </td>
                      <td className="sd-cell-emphasis" data-label="Net Result">
                        {cashSettlement.players[idx]?.formattedNet || formatHomeGameMoney(0, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="sd-tool-metrics">
              <div className="sd-metric">
                <span className="sd-metric-label">Zero-Sum Bank Check</span>
                <span className="sd-metric-value sd-emphasis">
                  {cashSettlement.balanced
                    ? `Balanced (${formatHomeGameMoney(cashSettlement.totalBuyIn, currency)})`
                    : `Off By ${formatHomeGameMoney(cashSettlement.discrepancy, currency)}`}
                </span>
                <span className="sd-metric-note">
                  {formatHomeGameMoney(cashSettlement.totalBuyIn, currency)} In / {formatHomeGameMoney(cashSettlement.totalCashOut, currency)} Out
                </span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">Minimum Peer-To-Peer Transfers ({cashSettlement.transferCount})</span>
                <ul className={r3.ladder}>
                  {cashSettlement.transfers.length > 0 ? (
                    cashSettlement.transfers.map((t, i) => (
                      <li key={`tx-${i}`}>
                        <strong>{t.formatted}</strong>
                      </li>
                    ))
                  ) : (
                    <li>All Players Are Even.</li>
                  )}
                </ul>
              </div>
            </div>
            <div className="sd-tool-links">
              <button type="button" className="sd-button" onClick={addLedgerRow}>
                + Add Player Row
              </button>
              <button
                type="button"
                data-testid="copy-cash-settlement-btn"
                className="sd-button sd-primary"
                onClick={handleCopySettlement}
              >
                {copiedSettlement ? 'Copied WhatsApp/SMS Settlement!' : 'Copy WhatsApp/SMS Settlement'}
              </button>
              <button
                type="button"
                data-testid="download-cash-ledger-csv-btn"
                className="sd-button"
                onClick={handleDownloadLedgerCsv}
              >
                Download .CSV Ledger
              </button>
            </div>
          </section>
        )}

        {!isEmbed && (
          <section
            id="seat-draw"
            data-testid="home-game-seat-draw-balancer"
            className="sd-panel sd-tool-panel"
            aria-label="Fair Home Game Seat Draw & Multi-Table Balancer"
          >
            <h2 className="sd-section-title">
              Fair Seat Draw &amp; Multi-Table Balancer ({seatDrawResult.playerCount} Players / {seatDrawResult.tableCount} {seatDrawResult.tableCount === 1 ? 'Table' : 'Tables'})
            </h2>
            <p className="sd-tool-note">
              Paste Player Names Separated By Commas Or New Lines To Run A Fair Fisher-Yates Seat Draw Balanced Evenly Across Tables.
            </p>
            <div className="sd-tool-fields">
              <label className="sd-field">
                <span className="sd-field-label">Player Roster (Comma Or Line Separated)</span>
                <input
                  className="sd-input"
                  type="text"
                  aria-label="Seat Draw Player Roster"
                  value={seatNamesText}
                  onChange={(e) => setSeatNamesText(e.target.value)}
                />
              </label>
              <label className="sd-field">
                <span className="sd-field-label">Max Seats Per Table</span>
                <select
                  className="sd-input"
                  aria-label="Max Seats Per Table"
                  value={maxSeatsPerTable}
                  onChange={(e) => setMaxSeatsPerTable(Number(e.target.value) || 9)}
                >
                  {[6, 8, 9, 10].map((n) => (
                    <option key={n} value={n}>{n}-Max Table</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="sd-tool-metrics">
              {seatDrawResult.tables.map((t) => (
                <div key={`table-${t.tableNumber}`} className="sd-metric">
                  <span className="sd-metric-label">Table {t.tableNumber} ({t.seats.length} Seats)</span>
                  <ul className={r3.ladder}>
                    {t.seats.map((s) => (
                      <li key={`t${t.tableNumber}-s${s.seat}`}>
                        <span>Seat {s.seat}:</span> <strong>{s.player}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div className="sd-tool-links">
              <button
                type="button"
                data-testid="shuffle-seats-btn"
                className="sd-button sd-primary"
                onClick={() => setSeatSeed((s) => s + 1)}
              >
                Shuffle &amp; Redraw Seats
              </button>
              <button
                type="button"
                data-testid="copy-seats-btn"
                className="sd-button"
                onClick={handleCopySeats}
              >
                {copiedSeats ? 'Copied Seating Chart!' : 'Copy WhatsApp/SMS Seating Chart'}
              </button>
            </div>
          </section>
        )}

        {!isEmbed && (
          <section
            id="tournament-recap"
            data-testid="home-game-tournament-recap-bounty"
            className="sd-panel sd-tool-panel"
            aria-label="Tournament Finisher Recap & Knockout Bounty Calculator"
          >
            <h2 className="sd-section-title">
              Tournament Finisher Recap &amp; Knockout Bounty Split ({currency})
            </h2>
            <p className="sd-tool-note">
              Enter Finishing Player Names And Optional Bounty Per Entry To Split Main Prize Pool Vs. Knockout Bounties And Copy A Clean League Recap.
            </p>
            <div className="sd-tool-fields">
              <label className="sd-field">
                <span className="sd-field-label">Bounty Portion Per Entry ({HOME_GAME_CURRENCIES[currency]?.symbol || '$'})</span>
                <input
                  className="sd-input"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={bountyPerEntry}
                  onChange={(e) => setBountyPerEntry(e.target.value)}
                />
              </label>
              {metrics.payouts.slice(0, 4).map((p, idx) => (
                <label key={`fin-${p.place}`} className="sd-field">
                  <span className="sd-field-label">{p.place} Winner ({formatHomeGameMoney(p.amount, currency)})</span>
                  <input
                    className="sd-input"
                    type="text"
                    value={finisherNames[idx] || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFinisherNames((prev) => {
                        const next = [...prev];
                        next[idx] = val;
                        return next;
                      });
                    }}
                  />
                </label>
              ))}
            </div>
            {(() => {
              const bountySplit = calculateHomeGameBountyPayouts({
                entries: metrics.safePlayers + metrics.safeRebuys + metrics.safeAddons,
                buyIn: metrics.safeBuyin,
                bountyPerEntry,
                currency,
              });
              const recapText = formatTournamentRecapText({
                players: metrics.safePlayers,
                buyIn: metrics.safeBuyin,
                rebuys: metrics.safeRebuys,
                addons: metrics.safeAddons,
                prizePool: metrics.totalPrizePool,
                payouts: metrics.payouts,
                finishers: finisherNames,
                currency,
              });
              return (
                <>
                  <div className="sd-tool-metrics">
                    <div className="sd-metric">
                      <span className="sd-metric-label">Main Prize Pool</span>
                      <span className="sd-metric-value sd-emphasis">{bountySplit.formattedMainPool}</span>
                      <span className="sd-metric-note">{bountySplit.entries} Entries @ {formatHomeGameMoney(bountySplit.mainPerEntry, currency)} Main</span>
                    </div>
                    <div className="sd-metric">
                      <span className="sd-metric-label">Knockout Bounty Pool</span>
                      <span className="sd-metric-value">{bountySplit.formattedBountyPool}</span>
                      <span className="sd-metric-note">{bountySplit.entries} Bounties @ {formatHomeGameMoney(bountySplit.bountyPerEntry, currency)} Each</span>
                    </div>
                  </div>
                  <div className="sd-tool-links">
                    <button
                      type="button"
                      data-testid="copy-tournament-recap-btn"
                      className="sd-button sd-primary"
                      onClick={async () => {
                        const ok = await safeCopyToClipboard(recapText);
                        if (ok) {
                          setCopiedRecap(true);
                          setTimeout(() => setCopiedRecap(false), 2500);
                        }
                      }}
                    >
                      {copiedRecap ? 'Copied Tournament Recap!' : 'Copy WhatsApp/SMS Tournament Recap'}
                    </button>
                  </div>
                </>
              );
            })()}
          </section>
        )}

        <p data-testid="print-attribution-footer" className="sd-tool-note">
          Live Blind Clock, Chip Setup &amp; Free Local Home Games On Smarter.Poker
        </p>

        {!isEmbed && (
          <NextStepSessionChain
            heading="Continue Your Poker Night Setup"
            steps={[
              { href: '/club-commander/home-game-qr-poster', label: 'Print 1-Page QR Table Poster' },
              { href: '/tools/home-game-kit', label: 'Calculate 300/500 Chip Stacks' },
              { href: '/hub/training', label: 'Play 107 Free GTO Training Games' },
              { href: '/freerolls', label: 'Enter 5 Free Daily Freerolls' },
            ]}
          />
        )}

        <style jsx global>{`
            @media print {
              header, nav, footer, .sd-tool-related, [data-testid="home-games-seo-footer-kit"] {
                display: none !important;
              }
              body {
                background: #ffffff !important;
                color: #0f172a !important;
              }
            }
          `}</style>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="home-game-director"
              toolName="Home Game Tournament Director"
              eyebrow="Free Host Cloud Sync"
              title="Save This Home Game Tournament Setup Free"
              description="Store Blind Clocks, Player Counts & Payout Configurations For Your Next Home Game Free."
              ctaLabel="Save Home Game Free"
              summaryText={summaryText}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-home-game-director"
              redirectPath={canonicalPath}
            />
          </>
        )}

        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Home Game &amp; Tournament Tools
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/home-game-kit" className="sd-button sd-primary">
              Home Game Chip Set Kit
            </Link>
            <Link href="/tools/blind-structure-calculator" className="sd-button">
              Blind Schedule Generator
            </Link>
            <Link href="/tools/shot-clock" className="sd-button">
              30s Action Shot Clock
            </Link>
            <Link href="/tools" className="sd-button">
              Explore All 52 Free Poker Calculators
            </Link>
          </div>
        </section>

        {!isEmbed && (
          <section
            className="sd-panel sd-tool-related"
            aria-label="Printable QR Table-Tent, Embeddable Clock And Charity Fundraiser Kit"
          >
            <h2 className="sd-section-title">
              Host QR Table-Tents, Embeddable TV Blind Clock &amp; Charity Fundraiser Planner
            </h2>
            <p className="sd-tool-note">
              Generate Folded QR Table-Tent Seat Cards For Your Kitchen Table, Embed A Zero-Cookie Live Blind Clock On Your League Website, Or Plan A 3.5-Hour Nonprofit Charity Poker Fundraiser.
            </p>
            <div className="sd-tool-links">
              <Link href="/start/home-game" className="sd-button sd-primary">
                Launch Home Game QR Table-Tent Kit
              </Link>
              <Link href="/embed/home-game-clock" className="sd-button">
                Embed Live Home Game TV Clock
              </Link>
              <Link href="/start/charity-poker" className="sd-button">
                Plan A Charity Poker Fundraiser
              </Link>
            </div>
          </section>
        )}

        {!isEmbed && (
          <>
            <SmarterConversionCta
              compact
              eyebrow="Free Smarter.Poker Account"
              title="Save Home Game Structures & Track League Standings Free"
              description="Bookmark Blind Clocks And Payout Templates, Track Home Game Results, And Try 107 GTO Games."
              primaryLabel="Create Free Account"
              primaryHref={`/auth/signup?redirect=${encodeURIComponent(`/tools/home-game-director?players=${metrics.safePlayers}&buyin=${metrics.safeBuyin}&levelMins=${metrics.safeLevelMins}`)}&source=home-games&src=home-game-director`}
              secondaryLabel="Sign In"
              secondaryHref={`/auth/login?redirect=${encodeURIComponent(`/tools/home-game-director?players=${metrics.safePlayers}&buyin=${metrics.safeBuyin}&levelMins=${metrics.safeLevelMins}`)}`}
            />

            <FaqSection faqs={DIRECTOR_FAQS} />

            <HubPageSummary page="poker-tools" path={canonicalPath} />

            <CitationBacklinkBox
              title="Home Game Tournament Director"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Tournament Director Console"
              badgeValue="Live Blind Clock & Payout Splitter"
              summary="Live Home Game Tournament Director Blind Clock, Rebuy And Add-On Prize Pool Counter, And Payout Splitter Console."
              slug="home-game-director"
            />

            <AiPromptLauncher
              title="Home Game Tournament Director"
              canonicalUrl={canonicalUrl}
              markdownUrl={`${canonicalUrl}.md`}
            />

            <HomeGameSeoFooterKit
              canonicalPath="/tools/home-game-director"
              title="Home Game Tournament Director & Blind Clock"
              slug="home-game-director"
              includeUnlockGate={false}
              includeAiPrompt={false}
              includeCitation={false}
            />
          </>
        )}
      </ToolPageShell>
    </>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const accept = String(req?.headers?.accept || '');
  if (
    query?.format === 'md' ||
    query?.format === 'markdown' ||
    accept.includes('text/markdown') ||
    req?.url?.includes('format=md')
  ) {
    const { renderHubToolMarkdown } = await import('../api/hub-tool-markdown');
    const md = renderHubToolMarkdown('/tools/home-game-director', query);
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res, { req });
  const initial = normalizeDirectorInputs(query || {});
  return {
    props: {
      initialPlayers: initial.players,
      initialBuyin: initial.buyin,
      initialRebuys: initial.rebuys,
      initialAddons: initial.addons,
      initialStack: initial.stack,
      initialLevelMins: initial.levelMins,
    },
  };
}
