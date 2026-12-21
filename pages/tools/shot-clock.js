/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POKER ACTION CLOCK & HOME GAME SHOT-CLOCK TIMER (/tools/shot-clock)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Full-featured WPT/Triton-style tournament Action Clock: Configurable Primary
 * Decision Timer (15s, 20s, 30s, 45s), Time-Bank Extension Duration (30s or 60s),
 * Per-Player Time-Bank Card Counter (Seat 1-9), SSR-safe Web Audio API alerts,
 * high-contrast countdown bar, spacebar/tap-to-reset next hand, and presets.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import r3 from '../../src/components/tools/ToolPagesR3.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import {
  SHOT_CLOCK_DEFAULTS,
  SHOT_CLOCK_MODEL_LINE,
  burnTimeBankCard,
  normalizePrimarySeconds,
  normalizeTimeBankSeconds,
  shotClockProgressPct,
  timeBankCardsFor,
} from '../../src/lib/poker/tools/shot-clock.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';

const SHOT_CLOCK_PRESETS = [
  {
    id: 'preset_triton_20s',
    label: 'Triton 20s High Roller',
    primarySec: 20,
    timeBankSec: 30,
    initialCards: 4,
  },
  {
    id: 'preset_wpt_30s',
    label: 'WPT 30s Action Clock',
    primarySec: 30,
    timeBankSec: 30,
    initialCards: 4,
  },
  {
    id: 'preset_home_fast_30s',
    label: 'Home Game 30s Fast Pace',
    primarySec: 30,
    timeBankSec: 60,
    initialCards: 3,
  },
  {
    id: 'preset_plo_45s',
    label: 'PLO 45s Deep Tank',
    primarySec: 45,
    timeBankSec: 60,
    initialCards: 5,
  },
];

const INITIAL_SEATS = Array.from({ length: 9 }, (_, i) => ({
  seat: i + 1,
  name: `Seat ${i + 1}`,
  cards: 4,
}));

const SHOT_CLOCK_FAQS = [
  {
    question: 'How Does The Official WPT And Triton Poker Action Clock Work?',
    answer:
      'Players Receive A Fixed Primary Decision Window (Typically 20 Or 30 Seconds) Whenever Action Reaches Their Seat. When The Primary Clock Hits Zero, The Dealer Automatically Burns One Of That Player Physical Time-Bank Extension Cards Worth 30 Or 60 Extra Seconds.',
  },
  {
    question: 'What Happens Under TDA Rules If A Player Runs Out Of Time-Bank Cards And The Clock Hits Zero?',
    answer:
      'If A Player Faces A Bet And Their Shot Clock Reaches Zero With Zero Time-Bank Cards Remaining, Their Hand Is Declared Dead And Folded Immediately. If They Face No Bet (Checking Is An Option), Their Hand Is Automatically Checked.',
  },
  {
    question: 'How Many Extra Hands Per Hour Does A 30-Second Shot Clock Add To A Live Game?',
    answer:
      'Empirical Live Tournament Tracking Shows That Enforcing A 30-Second Action Clock Increases Dealing Speed From 24 Hands Per Hour Up To 31 To 34 Hands Per Hour (Roughly 30% To 40% More Hands Dealt Per Blind Level).',
  },
];

function playBeep(freq = 880, durationMs = 120) {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.value = 0.14;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => {
      osc.stop();
      ctx.close();
    }, durationMs);
  } catch (_err) {
    // Ignore audio context autoplay restrictions
  }
}

export default function ShotClockPage() {
  const router = useRouter();
  const [primarySec, setPrimarySec] = useState(SHOT_CLOCK_DEFAULTS.primary);
  const [timeBankSec, setTimeBankSec] = useState(SHOT_CLOCK_DEFAULTS.bank);
  const [secondsLeft, setSecondsLeft] = useState(SHOT_CLOCK_DEFAULTS.primary);
  const [isRunning, setIsRunning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activeSeat, setActiveSeat] = useState(1);
  const [seats, setSeats] = useState(INITIAL_SEATS);
  const [activePresetId, setActivePresetId] = useState('preset_wpt_30s');
  const soundRef = useRef(true);
  soundRef.current = soundEnabled;

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    if (q.primary !== undefined) {
      const p = normalizePrimarySeconds(q.primary);
      setPrimarySec(p);
      setSecondsLeft(p);
    }
    if (q.bank !== undefined) setTimeBankSec(normalizeTimeBankSeconds(q.bank));
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync({
    primary: primarySec,
    bank: timeBankSec,
  });

  useEffect(() => {
    if (!isRunning) return undefined;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (soundRef.current) playBeep(440, 360);
          setIsRunning(false);
          return 0;
        }
        const next = prev - 1;
        if (next <= 5 && soundRef.current) {
          playBeep(880, 90);
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isRunning]);

  const handleResetNextAction = () => {
    setSecondsLeft(primarySec);
    setIsRunning(true);
  };

  const handleUseTimeBankCard = (seatNum) => {
    // No card, no time: the rule lives in src/lib/poker/tools/shot-clock.mjs.
    const next = burnTimeBankCard({ seats, seatNum, secondsLeft, timeBankSec });
    if (!next.burned) return;
    setSeats(next.seats);
    setSecondsLeft(next.secondsLeft);
    setIsRunning(true);
  };

  const handleAdjustSeatCards = (seatNum, delta) => {
    setSeats((prev) =>
      prev.map((s) =>
        s.seat === seatNum ? { ...s, cards: Math.max(0, Math.min(20, s.cards + delta)) } : s
      )
    );
  };

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setPrimarySec(preset.primarySec);
    setTimeBankSec(preset.timeBankSec);
    setSecondsLeft(preset.primarySec);
    setIsRunning(false);
    setSeats((prev) => prev.map((s) => ({ ...s, cards: preset.initialCards })));
  };

  const canonicalPath = '/tools/shot-clock';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageDesc =
    'Free WPT And Triton-Style Poker Action Clock And Home Game Shot-Clock Timer With 15s-45s Countdown, 30s/60s Time-Bank Extension Cards For Seats 1-9, And Audio Alerts.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Poker Action Clock And Shot Timer',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Tournament Poker Action Clock & Time-Bank Tracker',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Poker Action Clock & Shot Timer', canonicalPath],
      ],
      faqs: SHOT_CLOCK_FAQS,
      howTo: {
        name: 'How To Run A Tournament Poker Action Clock With Time-Bank Cards',
        description: pageDesc,
        steps: [
          {
            name: 'Select Action Clock Preset And Primary Countdown Duration',
            text: 'Choose Between WPT 30-Second, Triton High-Roller 20-Second, Or Home Game 45-Second Decision Timers.',
          },
          {
            name: 'Start The Decision Timer And Advance Active Seats',
            text: 'Press Start Or Next Hand/Player To Reset The Primary Shot Clock As Action Moves Around The Table.',
          },
          {
            name: 'Spend Or Reload Seat Time-Bank Extension Cards',
            text: 'Click Burn Time-Bank Card For Seats 1 Through 9 To Add +30s Or +60s When A Player Faces A Major Decision.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const progressPct = shotClockProgressPct(secondsLeft, primarySec);
  const activeSeatCards = timeBankCardsFor(seats, activeSeat);
  const summaryText = `Smarter.Poker Action Clock: ${primarySec}s Primary Decision Timer | +${timeBankSec}s Time-Bank Extension Cards | Active Seat ${activeSeat}`;

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Use This Tablet-Ready <strong>WPT &amp; Triton Action Clock</strong> To Enforce A <strong>15s, 20s, 30s, Or 45s Decision Window</strong> At Your Live Table While Tracking <strong>30s Or 60s Time-Bank Extension Cards</strong> Across All 9 Seats.
    </p>
  );
  const urgency = secondsLeft <= 5 ? 'critical' : secondsLeft <= 10 ? 'warn' : 'calm';

  return (
    <>
      <SEOHead
        title="Poker Action Clock And Shot Timer"
        description={pageDesc}
        canonical={canonicalPath}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="shot-clock"
        crumb="Poker Action Clock & Shot Timer"
        heading="Poker Action Clock & Home Game Shot-Clock Timer"
        helpAnswer={directAnswer}
        faqs={SHOT_CLOCK_FAQS}
        intro={(
          <>
            {directAnswer}
            <div className={r3.inlineRow}>
              <Link href="/search" className="sd-button">
                Press Cmd+K To Search All 400+ Tools &amp; Guides
              </Link>
            </div>
          </>
        )}
      >
        <CalculatorShareAndPresets
          toolTitle="Poker Action Clock And Shot Timer"
          toolPath={canonicalPath}
          summaryText={summaryText}
          presets={SHOT_CLOCK_PRESETS}
          onSelectPreset={handleSelectPreset}
          activePresetId={activePresetId}
        />

        <section className="sd-panel sd-tool-panel" aria-label="Interactive Tournament Action Clock">
          <div className={r3.choices}>
            {[15, 20, 30, 45].map((sec) => (
              <button
                key={sec}
                type="button"
                className="sd-button"
                aria-pressed={primarySec === sec}
                onClick={() => {
                  setPrimarySec(sec);
                  setSecondsLeft(sec);
                  setIsRunning(false);
                }}
              >
                {sec}s Primary Clock
              </button>
            ))}
          </div>

          <div className={r3.choices}>
            {[30, 60].map((tb) => (
              <button
                key={tb}
                type="button"
                className="sd-button"
                aria-pressed={timeBankSec === tb}
                onClick={() => setTimeBankSec(tb)}
              >
                +{tb}s Time-Bank Card
              </button>
            ))}

            <button
              type="button"
              className="sd-button"
              aria-pressed={soundEnabled}
              onClick={() => setSoundEnabled((s) => !s)}
            >
              {soundEnabled ? 'Audio Alerts: On' : 'Audio Alerts: Muted'}
            </button>
          </div>

          {/* High-Contrast Countdown Display */}
          <div className={r3.clock} data-urgency={urgency} data-running={isRunning ? 'true' : 'false'}>
            <p className={r3.clockEyebrow}>
              Active Decision Seat {activeSeat} Countdown
            </p>
            <p className={r3.clockTime} role="timer" aria-live="off">
              {secondsLeft}s
            </p>

            <div className={r3.bar} aria-hidden="true">
              {/* The one computed value on this page: the share of the decision
                  window still left. */}
              <div className={r3.barFill} style={{ width: `${progressPct}%` }} />
            </div>

            <div className={r3.clockActions}>
              <button
                type="button"
                className="sd-button sd-primary"
                onClick={handleResetNextAction}
              >
                Next Player Action (Reset {primarySec}s)
              </button>

              <button
                type="button"
                className="sd-button"
                onClick={() => setIsRunning((r) => !r)}
              >
                {isRunning ? 'Pause Clock' : 'Resume Clock'}
              </button>

              <button
                type="button"
                className="sd-button"
                onClick={() => handleUseTimeBankCard(activeSeat)}
                disabled={activeSeatCards <= 0}
              >
                {activeSeatCards > 0
                  ? `Burn Seat ${activeSeat} Time-Bank (+${timeBankSec}s)`
                  : `Seat ${activeSeat} Has No Time-Bank Cards`}
              </button>
            </div>
          </div>

          <p className="sd-tool-note">
            {SHOT_CLOCK_MODEL_LINE}
          </p>

          {/* 9-Seat Time-Bank Card Counter */}
          <h3 className={r3.cardTitle}>
            Per-Seat Time-Bank Card Inventory (Seats 1 To 9)
          </h3>
          <div className={r3.seatGrid}>
            {seats.map((s) => {
              const isSelected = activeSeat === s.seat;
              return (
                <div key={s.seat} className={r3.seat} data-active={isSelected ? 'true' : 'false'}>
                  <div className={r3.seatHead}>
                    <button
                      type="button"
                      className="sd-button"
                      aria-pressed={isSelected}
                      onClick={() => setActiveSeat(s.seat)}
                    >
                      Seat {s.seat} {isSelected ? '(Active)' : ''}
                    </button>
                    <span className={r3.seatCount} data-empty={s.cards > 0 ? 'false' : 'true'}>
                      {s.cards} Cards
                    </span>
                  </div>
                  <div className={r3.seatActions}>
                    <button
                      type="button"
                      className="sd-button"
                      onClick={() => {
                        setActiveSeat(s.seat);
                        handleUseTimeBankCard(s.seat);
                      }}
                      disabled={s.cards <= 0}
                    >
                      Use +{timeBankSec}s
                    </button>
                    <button
                      type="button"
                      className="sd-button"
                      onClick={() => handleAdjustSeatCards(s.seat, 1)}
                    >
                      +1
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <SmarterCalculatorSaveBar
          toolSlug="shot-clock"
          toolName="Poker Action Clock & Shot Timer"
          eyebrow="Free Clock Cloud Sync"
          title="Save This Poker Shot Clock Configuration Free"
          description="Sync Action Countdown Lengths, Time-Bank Chips & Audio Alert Presets For Live Play Free."
          ctaLabel="Save Shot Clock Free"
          summaryText={summaryText}
          redirectPath={canonicalPath}
        />
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context="tools-shot-clock"
          redirectPath={canonicalPath}
        />

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Save Shot-Clock Presets & Manage Home Games Free"
          description="Bookmark Action Clock Timers And Time-Bank Cards, Track Home Game Results, And Unlock 107 Free GTO Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/shot-clock&src=shot-clock"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/shot-clock"
        />

        <FaqSection faqs={SHOT_CLOCK_FAQS} />

        <CitationBacklinkBox
          title="Poker Action Clock And Shot Timer"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Action Clock Engine"
          badgeValue="WPT & Triton Shot Timer"
          summary="Interactive Poker Action Clock With 15s-45s Decision Timer And 9-Seat Time-Bank Extension Card Tracker."
          slug="shot-clock"
        />

        <AiPromptLauncher
          title="Poker Action Clock And Shot Timer"
          canonicalUrl={canonicalUrl}
          markdownUrl={`${canonicalUrl}.md`}
        />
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
    const md = renderHubToolMarkdown('/tools/shot-clock', query);
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return { props: {} };
}
