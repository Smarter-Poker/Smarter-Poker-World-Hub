/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  MIXED GAME (HORSE / 8-GAME / DEALER'S CHOICE) ROTATION TRACKER & PLACARDS (/tools/mixed-game-placards)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive Live Table Game Tracker (Advance Hand button, Current Game Banner,
 * Next Game Up, Betting Limit Type Fixed-Limit vs Pot-Limit vs No-Limit, Max Raises
 * Rule, Hi-Lo 8-or-Better Qualifier Reminder, direct link to /games/[variant]) +
 * Printable Table Placard Cards for home games and club directors.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import React, { useState, useEffect, useMemo } from 'react';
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
import { buildInternalBridgeHref } from '../../src/components/growth/GrowthContextualSeoBridge';
import r1 from '../../src/components/tools/ToolPagesR1.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { renderMixedGamePlacardsMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

const GAME_LIBRARY = {
  FLHE: {
    code: 'H',
    name: 'Limit Texas Hold\'em',
    limitType: 'Fixed-Limit',
    maxRaises: 'Bet + 3 Raises (4-Bet Cap; Uncapped Heads-Up)',
    qualifier: 'High Only (No Low Qualifier)',
    cards: '2 Hole Cards + 5 Community Cards',
    slug: 'texas-holdem',
  },
  O8: {
    code: 'O',
    name: 'Limit Omaha Hi-Lo 8-Or-Better',
    limitType: 'Fixed-Limit',
    maxRaises: 'Bet + 3 Raises (4-Bet Cap)',
    qualifier: '8-Or-Better Qualifier For Low Half (Must Use 2 Hole Cards)',
    cards: '4 Hole Cards (Must Use 2) + 5 Community Cards',
    slug: 'omaha-hi-lo-o8',
  },
  RAZZ: {
    code: 'R',
    name: 'Razz (7-Card Stud Low)',
    limitType: 'Fixed-Limit (High Card Bring-In)',
    maxRaises: 'Bet + 3 Raises (4-Bet Cap)',
    qualifier: 'Ace-To-Five Lowball (No 8-Or-Better Qualifier; Aces Play Low)',
    cards: '3 Downcards + 4 Upcards (7-Card Stud)',
    slug: 'razz-seven-card-lowball',
  },
  STUD: {
    code: 'S',
    name: '7-Card Stud High',
    limitType: 'Fixed-Limit (Low Card Bring-In)',
    maxRaises: 'Bet + 3 Raises (4-Bet Cap; Big Bet Option On 4th Street Pair)',
    qualifier: 'High Only (Standard 52-Card High Rankings)',
    cards: '3 Downcards + 4 Upcards (7-Card Stud)',
    slug: 'seven-card-stud',
  },
  STUD8: {
    code: 'E',
    name: '7-Card Stud Hi-Lo 8-Or-Better',
    limitType: 'Fixed-Limit (Low Card Bring-In)',
    maxRaises: 'Bet + 3 Raises (4-Bet Cap)',
    qualifier: '8-Or-Better Qualifier For Low Half (5 Unpaired Cards 8 Or Lower)',
    cards: '3 Downcards + 4 Upcards (7-Card Stud)',
    slug: 'seven-card-stud-hi-lo',
  },
  TD27: {
    code: 'T',
    name: '2-7 Triple Draw Lowball',
    limitType: 'Fixed-Limit',
    maxRaises: 'Bet + 3 Raises Across All 4 Betting Rounds',
    qualifier: 'Deuce-To-Seven Kansas City Lowball (Aces High; Straights/Flushes Count Against Low)',
    cards: '5 Draw Cards With 3 Draw Opportunities (7-5-4-3-2 Unsuited Nuts)',
    slug: 'deuce-to-seven-triple-draw',
  },
  NLHE: {
    code: 'N',
    name: 'No-Limit Texas Hold\'em',
    limitType: 'No-Limit',
    maxRaises: 'Uncapped All-In Betting (Big Blind Structure)',
    qualifier: 'High Only (No Low Qualifier)',
    cards: '2 Hole Cards + 5 Community Cards',
    slug: 'texas-holdem',
  },
  PLO4: {
    code: 'P',
    name: 'Pot-Limit Omaha (PLO4)',
    limitType: 'Pot-Limit (3x Last Bet + Trail + Pot)',
    maxRaises: 'Uncapped Up To Effective Stack',
    qualifier: 'High Only (Must Use Exactly 2 Hole Cards And 3 Board Cards)',
    cards: '4 Hole Cards + 5 Community Cards',
    slug: 'pot-limit-omaha-plo4',
  },
  BADUGI: {
    code: 'B',
    name: 'Fixed-Limit Badugi',
    limitType: 'Fixed-Limit',
    maxRaises: 'Bet + 3 Raises Across 3 Draws',
    qualifier: '4-Card Rainbow Unpaired Low (A-2-3-4 Of Four Different Suits Is Nuts)',
    cards: '4 Draw Cards With 3 Draw Opportunities',
    slug: 'badugi-four-card-lowball',
  },
  NL27: {
    code: 'D',
    name: 'No-Limit 2-7 Single Draw',
    limitType: 'No-Limit',
    maxRaises: 'Uncapped All-In Pre-Draw And Post-Draw',
    qualifier: 'Deuce-To-Seven Lowball (7-5-4-3-2 Unsuited Nuts; Aces High)',
    cards: '5 Draw Cards With 1 Draw Opportunity',
    slug: 'no-limit-deuce-to-seven-single-draw',
  },
  BOMBPOT: {
    code: 'BP',
    name: 'Double-Board PLO Bomb Pot',
    limitType: 'Pot-Limit (Pre-Flop Antes Only)',
    maxRaises: 'Uncapped Up To Stack Starting On Flop',
    qualifier: '50% Pot Awarded To Each Board High (Must Use 2 Hole Cards Per Board)',
    cards: '4 Or 5 Hole Cards + Two 5-Card Boards',
    slug: 'double-board-bomb-pot-plo',
  },
};

const ROTATION_PRESETS = [
  {
    id: 'HORSE_5',
    label: 'HORSE 5-Game',
    sequence: ['FLHE', 'O8', 'RAZZ', 'STUD', 'STUD8'],
  },
  {
    id: 'EIGHT_GAME',
    label: '8-Game Mix',
    sequence: ['TD27', 'FLHE', 'O8', 'RAZZ', 'STUD', 'STUD8', 'NLHE', 'PLO4'],
  },
  {
    id: 'TEN_GAME',
    label: '10-Game Mix',
    sequence: ['TD27', 'FLHE', 'O8', 'RAZZ', 'STUD', 'STUD8', 'NLHE', 'PLO4', 'BADUGI', 'NL27'],
  },
  {
    id: 'BOMB_POT_ROTATION',
    label: 'Double-Board Bomb Pot Rotation',
    sequence: ['NLHE', 'PLO4', 'BOMBPOT'],
  },
  {
    id: 'DEALERS_CHOICE',
    label: 'Dealer\'s Choice Custom',
    sequence: ['NLHE', 'PLO4', 'O8', 'TD27', 'BADUGI', 'BOMBPOT'],
  },
];

const MIXED_GAME_FAQS = [
  {
    question: 'In What Order Are Games Played In An Official 8-Game Mix Rotation?',
    answer:
      'Official WSOP And TDA 8-Game Mix Follows The Acronym T-H-O-R-S-E-N-P: 2-7 Triple Draw (T), Limit Holdem (H), Limit Omaha Hi-Lo 8-Or-Better (O), Razz (R), 7-Card Stud High (S), 7-Card Stud Hi-Lo 8-Or-Better (E), No-Limit Holdem (N), And Pot-Limit Omaha (P).',
  },
  {
    question: 'How Often Does The Game Switch In Live Mixed Game Cash And Tournaments?',
    answer:
      'In Standard Live Mixed Games, The Variant Rotates Either Every 6 Or 8 Hands (Tracked By A Dedicated Game Counter Chip On The Dealer Button) Or At The End Of Every Timed 20-Minute Level.',
  },
  {
    question: 'Why Do Fixed-Limit Games Use Higher Blinds Than No-Limit And Pot-Limit Games In 8-Game?',
    answer:
      'Because Fixed-Limit Betting Caps Each Street At Four Bets While No-Limit And Pot-Limit Allow Geometric Stack-Offs, Official 8-Game Structures Run Fixed-Limit Games At Roughly 2x To 2.5x The Big Blind Size Of The No-Limit And Pot-Limit Rounds To Keep Average Pot Sizes Balanced.',
  },
];

export default function MixedGamePlacardsPage() {
  const router = useRouter();
  const [presetId, setPresetId] = useState('EIGHT_GAME');
  const [orbitMode, setOrbitMode] = useState('8');
  const [handCounter, setHandCounter] = useState(1);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        router.push('/search');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [router]);

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    if (q.preset) {
      const rawPreset = String(q.preset).trim().toUpperCase();
      const aliasedPreset = rawPreset === 'HORSE' ? 'HORSE_5' : rawPreset;
      if (ROTATION_PRESETS.some((p) => p.id === aliasedPreset)) {
        setPresetId(aliasedPreset);
      }
    }
    if (q.orbit && ['6', '8', 'TIMED_20'].includes(String(q.orbit))) setOrbitMode(String(q.orbit));
    if (q.hand !== undefined) setHandCounter(Math.max(1, Number(q.hand) || 1));
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync({
    preset: presetId,
    orbit: orbitMode,
    hand: handCounter,
  });

  const tracker = useMemo(() => {
    const presetObj = ROTATION_PRESETS.find((p) => p.id === presetId) || ROTATION_PRESETS[1];
    const handsPerSwitch = orbitMode === '6' ? 6 : 8;
    const safeHand = Math.max(1, Math.round(Number(handCounter) || 1));
    const seqLen = presetObj.sequence.length;
    const gameIdx = Math.floor((safeHand - 1) / handsPerSwitch) % seqLen;
    const handWithinGame = ((safeHand - 1) % handsPerSwitch) + 1;
    const nextGameIdx = (gameIdx + 1) % seqLen;

    const currentGame = GAME_LIBRARY[presetObj.sequence[gameIdx]] || GAME_LIBRARY.FLHE;
    const nextGame = GAME_LIBRARY[presetObj.sequence[nextGameIdx]] || GAME_LIBRARY.O8;
    const placardList = presetObj.sequence.map((key, idx) => ({
      order: idx + 1,
      ...GAME_LIBRARY[key],
      isActive: idx === gameIdx,
    }));

    return {
      presetObj,
      handsPerSwitch,
      safeHand,
      handWithinGame,
      currentGame,
      nextGame,
      placardList,
    };
  }, [presetId, orbitMode, handCounter]);

  const handleCopyScenarioLink = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const shareUrl = `${window.location.origin}/tools/mixed-game-placards?preset=${presetId}&orbit=${orbitMode}&hand=${tracker.safeHand}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const canonicalPath = '/tools/mixed-game-placards';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Mixed Game (HORSE / 8-Game / Dealer\'s Choice) Rotation Tracker & Printable Placards';
  const pageDesc =
    'Track Live HORSE, 8-Game, 10-Game, And Dealer Choice Mixed Game Rotations With Orbit Hand Counters, Hi-Lo 8-Or-Better Qualifier Reminders, And Printable Table Placards.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Mixed Game Rotation Tracker & Placards',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Mixed Game Rotation Tracker & Placards', canonicalPath],
      ],
      faqs: MIXED_GAME_FAQS,
      howTo: {
        name: 'How To Track A Mixed Game Rotation And Print Table Placards',
        description: pageDesc,
        steps: [
          {
            name: 'Select Your Mixed Game Rotation Preset And Orbit Length',
            text: 'Choose HORSE 5-Game, 8-Game Mix, 10-Game Mix, Bomb Pot Rotation, Or Dealer Choice And Pick 6-Hand, 8-Hand, Or 20-Min Switching.',
          },
          {
            name: 'Advance The Live Hand Counter As Each Hand Completes',
            text: 'Click Advance Hand To Automatically Rotate Between Fixed-Limit, Pot-Limit, And No-Limit Variants.',
          },
          {
            name: 'Print Table Placard Cards For Your Home Game Or Club',
            text: 'Use The Printable Placard Grid So Players Always Know The Active Variant, Max Raises Rule, And Hi-Lo Qualifier.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = isEmbedQuery(router.query?.embed);

  const mixedHomeGameHandoffHref = useMemo(() => {
    const seatsForRotation = orbitMode === '6' ? 6 : 8;
    const defaultMixedBuyIn = 40;
    const cleanRotationTitle = `${tracker.presetObj.label} (${tracker.handsPerSwitch}-Hand Orbit)`.replace(/[\u2013\u2014]/g, '-');
    return `/start/home-game?players=${encodeURIComponent(String(seatsForRotation))}&buyIn=${encodeURIComponent(String(defaultMixedBuyIn))}&title=${encodeURIComponent(cleanRotationTitle)}`;
  }, [orbitMode, tracker.presetObj.label, tracker.handsPerSwitch]);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Official Mixed Game Rotations Like <strong>HORSE (5-Game)</strong> And <strong>8-Game Mix (T-H-O-R-S-E-N-P)</strong> Switch Variants Every <strong>6 Or 8 Dealt Hands</strong> (Or Every 20-Minute Level), Requiring Clear Table Placards That Display The Active Betting Limit (<strong>Fixed-Limit, Pot-Limit, Or No-Limit</strong>) And Any <strong>8-Or-Better Low Qualifier</strong>.
    </p>
  );

  return (
    <>
      <SEOHead
        title="Mixed Game Rotation Tracker And Placards"
        description="Track Live HORSE, 8-Game, 10-Game, And Dealer Choice Rotations With Orbit Hand Counters, Hi-Lo 8-Or-Better Qualifiers, And Printable Table Placards."
        canonical="/tools/mixed-game-placards"
        jsonLd={schema}
      />

      <ToolPageShell
        slug="mixed-game-placards"
        crumb="Mixed Game Rotation Tracker & Placards"
        heading="Mixed Game (HORSE / 8-Game / Dealer Choice) Rotation Tracker & Printable Placards"
        helpAnswer={directAnswer}
        faqs={MIXED_GAME_FAQS}
        embed={isEmbed}
        intro={isEmbed ? null : (
          <>
            {directAnswer}
            <div className="sd-tool-actions">
              <Link href="/search" className={'sd-button ' + r1.inlineAction}>
                Press Cmd+K To Search All 400+ Tools &amp; Guides
              </Link>
            </div>
          </>
        )}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Mixed Game Rotation Tracker And Placards"
            toolPath={canonicalPath}
            summaryText={`${tracker.presetObj.label} (Hand #${tracker.safeHand}): Active Game = ${tracker.currentGame.name} (${tracker.currentGame.limitType}) | Next Up = ${tracker.nextGame.name}`}
            presets={[
              { id: 'p_horse', label: 'HORSE 5-Game (8 Hands/Variant)', preset: 'HORSE_5', orbit: '8' },
              { id: 'p_8game', label: 'WSOP 8-Game Mix (6 Hands/Variant)', preset: 'EIGHT_GAME', orbit: '6' },
              { id: 'p_10game', label: 'Super 10-Game Mix (8 Hands/Variant)', preset: 'TEN_GAME', orbit: '8' },
            ]}
            onSelectPreset={(p) => {
              setPresetId(p.preset);
              setOrbitMode(p.orbit);
              setHandCounter(1);
            }}
          />
        )}

        {/* Print: placards only, black on white. Hides the site chrome, every
            button and the citation and AI panels; the steel rims print as
            plain hairlines. */}
        <style
          dangerouslySetInnerHTML={{
            __html: `
            @media print {
              nav, footer, button, [aria-label="Cite Or Link To This Research"], [aria-label="Verify Or Analyze With AI Assistants"] {
                display: none !important;
              }
              body, main, div, article, section, header, table, th, td {
                background: #ffffff !important;
                color: #0f172a !important;
                border-color: #cbd5e1 !important;
              }
              .sd-panel, .sd-metric, .sd-button { border-image: none !important; border: 1px solid #cbd5e1 !important; }
              .sd-tool-page *, .sd-tool-page *::before { color: #0f172a !important; text-shadow: none !important; background: transparent !important; }
              .sd-tool-page a.sd-button { display: none !important; }
            }
          `,
          }}
        />

        <div className={'sd-panel ' + r1.qrCard}>
          <img
            src="/api/seo/qr?path=%2Ftools%2Fmixed-game-placards"
            alt="Scannable QR Code For Mixed Game Rotation Tracker And Table Placards"
            width="64"
            height="64"
            className={r1.qrImage}
          />
          <div className={r1.qrCopy}>
            <div className={r1.qrTitle}>
              Scan For Live Mixed-Game Rotation Tracker
            </div>
            <div className={r1.qrUrl}>
              {canonicalUrl}
            </div>
          </div>
        </div>

        <section
          aria-label="Interactive Mixed Game Rotation Tracker"
          className="sd-panel sd-tool-panel"
        >
          <div className="sd-tool-panel-head">
            <h2 className="sd-section-title">
              Interactive Live Table Mixed Game Tracker
            </h2>
            <div className={r1.actionGrid}>
              <button
                type="button"
                onClick={handleCopyScenarioLink}
                className="sd-button sd-primary"
                data-state={copiedLink ? 'done' : undefined}
              >
                {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
              </button>
              <button
                type="button"
                onClick={() => typeof window !== 'undefined' && window.print()}
                className="sd-button"
              >
                Print Table Placard Cards
              </button>
            </div>
          </div>

          {/* Controls */}
          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Rotation Preset</span>
              <select
                className="sd-select"
                value={presetId}
                onChange={(e) => {
                  setPresetId(e.target.value);
                  setHandCounter(1);
                }}
              >
                {ROTATION_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Hands Per Game Orbit</span>
              <select className="sd-select" value={orbitMode} onChange={(e) => setOrbitMode(e.target.value)}>
                <option value="6">6 Hands Per Game</option>
                <option value="8">8 Hands Per Game</option>
                <option value="TIMED_20">Timed 20-Min Level (8-Hand Counter)</option>
              </select>
            </label>

            <div className="sd-field" role="group" aria-label={`Current Hand Counter (#${tracker.safeHand})`}>
              <span className="sd-field-label">
                Current Hand Counter (#{tracker.safeHand})
              </span>
              <div className={r1.counterRow}>
                <button
                  type="button"
                  onClick={() => setHandCounter((c) => Math.max(1, Number(c) + 1))}
                  className="sd-button sd-primary"
                >
                  Advance Hand (+1)
                </button>
                <button
                  type="button"
                  onClick={() => setHandCounter(1)}
                  className="sd-button"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>

          {/* Active Game Banner */}
          <div className="sd-tool-metrics" aria-live="polite">
            <div className={'sd-metric ' + r1.activeMetric}>
              <span className="sd-metric-label">
                Current Active Game (Hand {tracker.handWithinGame} Of {tracker.handsPerSwitch})
              </span>
              <span className="sd-metric-value sd-emphasis sd-metric-status">
                [{tracker.currentGame.code}] {tracker.currentGame.name}
              </span>
              <span className="sd-metric-note">
                <strong>Betting Structure: {tracker.currentGame.limitType}</strong>
              </span>
              <Link href={`/games/${tracker.currentGame.slug}`} className={r1.inlineLink}>
                Open Official {tracker.currentGame.name} Rules Guide
              </Link>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                Max Raises &amp; Hi-Lo Qualifier Reminder
              </span>
              <span className="sd-metric-value sd-metric-status">
                {tracker.currentGame.maxRaises}
              </span>
              <span className="sd-metric-note">
                Qualifier: {tracker.currentGame.qualifier}
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                Next Game On Deck
              </span>
              <span className="sd-metric-value sd-metric-status">
                [{tracker.nextGame.code}] {tracker.nextGame.name}
              </span>
              <span className="sd-metric-note">
                Switches In {tracker.handsPerSwitch - tracker.handWithinGame + 1} Hands ({tracker.nextGame.limitType})
              </span>
            </div>
          </div>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="mixed-game-placards"
              toolName="Mixed Game Rotation & Placard Tracker"
              eyebrow="Free Mixed Game Cloud Sync"
              title="Save This Mixed Game Rotation Setup Free"
              description="Keep HORSE, 8-Game & Custom Rotation Orders Synced For Live Tables & Home Games Free."
              ctaLabel="Save Rotation Free"
              summaryText={`${tracker.presetObj.label} (Hand #${tracker.safeHand}): Active Game = ${tracker.currentGame.name} (${tracker.currentGame.limitType}) | Next Up = ${tracker.nextGame.name}`}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-mixed-game-placards"
              redirectPath={canonicalPath}
            />
          </>
        )}

        {/* Printable Table Placard Cards */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Printable Table Placard Cards ({tracker.presetObj.label})
          </h2>
          <div className={r1.placards}>
            {tracker.placardList.map((card) => (
              <div
                key={`${card.order}-${card.code}`}
                className={r1.placard + (card.isActive ? ' ' + r1.placardActive : '')}
              >
                <div className={r1.placardHead}>
                  <span className={r1.placardOrder}>
                    Placard #{card.order} ({card.limitType})
                  </span>
                  {card.isActive && (
                    <span className={r1.placardBadge}>
                      Active Now
                    </span>
                  )}
                </div>
                <h3 className={r1.placardName}>
                  [{card.code}] {card.name}
                </h3>
                <div className={r1.placardLine}>
                  <strong>Dealing:</strong> {card.cards}
                </div>
                <div className={r1.placardLine}>
                  <strong>Max Raises:</strong> {card.maxRaises}
                </div>
                <div className={r1.placardLine}>
                  <strong>Qualifier:</strong> {card.qualifier}
                </div>
                <Link href={`/games/${card.slug}`} className={r1.inlineLink}>
                  Read Complete {card.name} Guide
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Mixed Game &amp; Home Game Director Tools
          </h2>
          <div className="sd-tool-links">
            <Link href="/games" className="sd-button sd-primary">
              15 Poker Variants &amp; Mixed Games Encyclopedia
            </Link>
            <Link href="/tools/home-game-kit" className="sd-button">
              Home Game Chip Set &amp; Setup Calculator
            </Link>
            <Link href="/tools/blind-structure-calculator" className="sd-button">
              Tournament Blind Structure Generator
            </Link>
            <Link href="/tools/plo-bet-calculator" className="sd-button">
              PLO Max Bet &amp; Bomb Pot Calculator
            </Link>
            <Link href="/tools" className="sd-button">
              Explore All 52 Free Poker Calculators
            </Link>
          </div>
        </section>

        {!isEmbed && (
          <>
            <SmarterConversionCta
              compact
              eyebrow="Free Smarter.Poker Account"
              title="Save Mixed Game Rotations & Study All 15 Variants Free"
              description="Bookmark HORSE And 8-Game Rotation Templates, Track Sessions, And Try 107 GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/mixed-game-placards&src=mixed-placards"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/mixed-game-placards"
            />

            <section
              className="sd-panel sd-tool-related"
              aria-label="Home Game And Bar League Live TD Kit"
              data-vertical="home_games"
            >
              <div className="sd-card">
                <h2 className="sd-section-title">
                  Pair Printable {tracker.presetObj.label} Placards With A Live Smart-TV Blind Clock
                </h2>
                <p className="sd-tool-readout">
                  Run Smooth HORSE And Dealer Choice Nights With A Full-Screen TV Blind Timer, Folded QR Table-Tents, And Automated League Standings.
                </p>
                <div className="sd-tool-links">
                  <Link
                    href={mixedHomeGameHandoffHref}
                    className="sd-button sd-primary"
                  >
                    Launch This Setup On A Live TV Clock &amp; Printable QR Tents
                  </Link>
                  <Link
                    href={buildInternalBridgeHref('/start/charity-poker', 'mixed-game-placards')}
                    className="sd-button"
                  >
                    Plan Charity Poker Fundraiser
                  </Link>
                  <Link
                    href={buildInternalBridgeHref('/start/bar-league', 'mixed-game-placards')}
                    className="sd-button"
                  >
                    Launch Bar &amp; Pub Poker League Suite
                  </Link>
                </div>
              </div>
            </section>

            <FaqSection faqs={MIXED_GAME_FAQS} />

            <CitationBacklinkBox
              title="Mixed Game Rotation Tracker And Placards"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Mixed Game Orbit Tracker"
              badgeValue="HORSE, 8-Game & Placards"
              summary="Interactive Mixed Game Rotation Tracker And Printable Table Placards For HORSE, 8-Game, 10-Game, And Dealer Choice."
              slug="mixed-game-placards"
            />

            <AiPromptLauncher
              title="Mixed Game Rotation Tracker And Placards"
              canonicalUrl={canonicalUrl}
              markdownUrl={`${canonicalUrl}.md`}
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
    const rawPresetQuery = String(query?.preset || '').trim().toUpperCase();
    const md = renderMixedGamePlacardsMarkdown({
      preset: rawPresetQuery === 'HORSE' ? 'HORSE_5' : query?.preset,
      handsPerGame: query?.orbit,
    });
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.setHeader('X-Robots-Tag', 'noindex, follow');
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return { props: {} };
}
