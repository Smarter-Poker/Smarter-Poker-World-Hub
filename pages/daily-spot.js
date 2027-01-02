import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import SEOHead, { schemas } from '../src/components/seo/SEOHead';
import UniversalHeader from '../src/components/ui/UniversalHeader';
import SmarterScheduleAlertBar from '../src/components/seo/SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from '../src/components/seo/SmarterScheduleEmbedBox';
import SmarterAccountUnlockGate from '../src/components/seo/SmarterAccountUnlockGate';
import NextStepSessionChain from '../src/components/seo/NextStepSessionChain';
import SmarterExitIntentOffer from '../src/components/seo/SmarterExitIntentOffer';
import SmarterShareableResultCard from '../src/components/seo/SmarterShareableResultCard';
import SmarterPokerLeakQuiz from '../src/components/seo/SmarterPokerLeakQuiz';
import AiQuickAnswerBox from '../src/components/seo/AiQuickAnswerBox';
import { setPublicSeoHtmlCache } from '../src/lib/seo/edgeCacheHeaders.mjs';
import { trackSeoFunnelEvent } from '../src/lib/seo/seoFunnelTelemetry';

const DAILY_GTO_SPOTS = [
  {
    id: 'btn-vs-bb-k72r',
    category: '100BB Cash 6-Max',
    spotTitle: 'Button C-Bet On Dry K-7-2 Rainbow',
    heroHand: 'A♠ 9♣',
    position: 'BTN vs BB',
    board: 'K♦ 7♣ 2♥',
    potBb: 5.5,
    prompt: 'You open 2.5BB from the Button and Big Blind defends. Flop is K♦ 7♣ 2♥. Big Blind checks. What is the solver-preferred action?',
    options: [
      { id: 'bet-33', label: 'C-Bet 33% Pot (1.8BB)' },
      { id: 'bet-75', label: 'C-Bet 75% Pot (4.1BB)' },
      { id: 'check', label: 'Check Back Behind' },
    ],
    correctId: 'bet-33',
    explanation: 'BTN holds a massive range and nut advantage on K-7-2 rainbow. A small 33% range c-bet folds out BB air with equity while keeping the pot controlled with Ace-high.',
  },
  {
    id: 'bb-vs-btn-defend-j9s',
    category: '100BB Cash 6-Max',
    spotTitle: 'Big Blind Defense With J♠ 9♠',
    heroHand: 'J♠ 9♠',
    position: 'BB vs BTN 2.5BB Open',
    board: 'Preflop',
    potBb: 4.0,
    prompt: 'Button opens to 2.5BB and Small Blind folds. You hold J♠ 9♠ in the Big Blind with 100BB effective. What is the highest-EV baseline play?',
    options: [
      { id: 'call', label: 'Call (Defend BB)' },
      { id: 'fold', label: 'Fold To The Open' },
      { id: 'jam', label: 'All-In 100BB' },
    ],
    correctId: 'call',
    explanation: 'Getting better than 2.6-to-1 closing the action, J♠ 9♠ realizes equity smoothly postflop with strong straight, flush, and top-pair potential against a wide Button range.',
  },
  {
    id: 'mtt-12bb-btn-push',
    category: 'MTT 12BB Push/Fold',
    spotTitle: '12BB Button Shove Or Fold With K♣ 7♣',
    heroHand: 'K♣ 7♣',
    position: 'BTN (12BB, 12.5% Ante)',
    board: 'Preflop',
    potBb: 2.5,
    prompt: 'Mid-stage MTT with 12BB effective and a big blind ante. Action folds to you on the Button with K♣ 7♣. What is the Nash equilibrium play?',
    options: [
      { id: 'shove', label: 'All-In 12BB' },
      { id: 'fold', label: 'Fold' },
      { id: 'limp', label: 'Open-Limp 1BB' },
    ],
    correctId: 'shove',
    explanation: 'At 12BB with antes in the pot, picking up 2.5BB uncontested increases your stack by over 20%. K♣ 7♣ blocks strong King calling hands and dominates weak calls.',
  },
  {
    id: 'co-vs-utg-aqo-3bet',
    category: '100BB Cash 6-Max',
    spotTitle: 'Cutoff Facing UTG Open With A♦ Q♣',
    heroHand: 'A♦ Q♣',
    position: 'CO vs UTG 2.5BB Open',
    board: 'Preflop',
    potBb: 4.0,
    prompt: 'UTG opens to 2.5BB in a 100BB 6-Max cash game. You hold A♦ Q♣ in the Cutoff. What is the GTO primary action?',
    options: [
      { id: '3bet', label: '3-Bet To 7.5BB' },
      { id: 'fold', label: 'Fold' },
      { id: 'minclick', label: 'Min-Raise To 5BB' },
    ],
    correctId: '3bet',
    explanation: 'In high-rake cash games, 3-betting AQo in position isolates UTG, denies equity from the Button and Blinds, and avoids multiway reverse implied odds.',
  },
  {
    id: 'bb-check-raise-654tt',
    category: '100BB Cash 6-Max',
    spotTitle: 'BB Check-Raise On Low Connected Board',
    heroHand: '8♥ 7♥',
    position: 'BB vs CO C-Bet',
    board: '6♣ 5♥ 4♦',
    potBb: 9.0,
    prompt: 'You defend BB vs Cutoff open. Flop is 6♣ 5♥ 4♦. Cutoff c-bets 33% pot. You hold 8♥ 7♥ (nut straight + backdoor flush). Best play?',
    options: [
      { id: 'xraise', label: 'Check-Raise To 3.5x' },
      { id: 'fold', label: 'Fold To The C-Bet' },
      { id: 'minraise', label: 'Min-Click Check-Raise' },
    ],
    correctId: 'xraise',
    explanation: 'Low connected boards heavily favor the Big Blind defender. Check-raising the nut straight builds the pot immediately against overpairs and protects against 7 or 3 river cards.',
  },
  {
    id: 'icm-bubble-short-stack',
    category: 'Final Table ICM',
    spotTitle: 'Bubble Pressure With Medium Stack',
    heroHand: 'A♣ T♦',
    position: 'CO (28BB) vs Chip Leader (65BB)',
    board: 'Preflop Bubble',
    potBb: 4.5,
    prompt: 'On the stone money bubble with two 4BB micro-stacks at the table, the 65BB Chip Leader jams from Hijack. You hold A♣ T♦ with 28BB. Best ICM decision?',
    options: [
      { id: 'fold', label: 'Fold (Respect ICM Risk Premium)' },
      { id: 'call', label: 'Snap Call For Chip EV' },
      { id: 'tank', label: 'Call Only If Suited' },
    ],
    correctId: 'fold',
    explanation: 'With two 4BB stacks about to bust, your ICM bubble factor spikes above 2.0. Busting before the money destroys massive equity, making ATo a disciplined ICM fold.',
  },
  {
    id: 'river-mdf-bluff-catcher',
    category: 'River Math & MDF',
    spotTitle: 'Pot-Sized River Bet Minimum Defense',
    heroHand: 'K♠ Q♠',
    position: 'BB vs BTN River Pot Bet',
    board: 'K♦ 8♣ 4♥ 2♠ 9♦',
    potBb: 24.0,
    prompt: 'Button fires a 100% pot-sized river bet (24BB into 24BB) on K♦ 8♣ 4♥ 2♠ 9♦. What Minimum Defense Frequency (MDF) prevents Button from auto-profiting with any two cards?',
    options: [
      { id: '50', label: '50% Of Your River Range' },
      { id: '33', label: '33% Of Your River Range' },
      { id: '75', label: '75% Of Your River Range' },
    ],
    correctId: '50',
    explanation: 'MDF equals Pot / (Pot + Bet) = 24 / (24 + 24) = 50%. Top pair good kicker (KQs) with zero missed-draw blockers sits well inside your top 50% calling range.',
  },
];

function getUtcDayNumber(dateStr) {
  const epochMs = Date.UTC(2026, 0, 1);
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetMs = Date.UTC(y, m - 1, d);
  return Math.max(1, Math.floor((targetMs - epochMs) / 86400000) + 1);
}

export async function getServerSideProps({ req, res, query }) {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const dayNumber = getUtcDayNumber(dateStr);
  const spotIndex = (dayNumber - 1) % DAILY_GTO_SPOTS.length;
  const spot = DAILY_GTO_SPOTS[spotIndex];

  const accept = String(req?.headers?.accept || '').toLowerCase();
  const wantsMarkdown =
    query?.format === 'md' ||
    (accept.includes('text/markdown') && !accept.includes('text/html'));

  if (wantsMarkdown) {
    const correctOption = spot.options.find((o) => o.id === spot.correctId);
    const md = [
      `# Smarter.Poker Daily GTO Spot #${dayNumber}: ${spot.spotTitle}`,
      '',
      `- Date (UTC): ${dateStr}`,
      `- Category: ${spot.category}`,
      `- Hero Hand: ${spot.heroHand}`,
      `- Position: ${spot.position}`,
      `- Board: ${spot.board}`,
      `- Pot Size: ${spot.potBb} BB`,
      `- Interactive URL: https://smarter.poker/daily-spot`,
      '',
      '## Scenario',
      spot.prompt,
      '',
      '## Action Choices',
      ...spot.options.map((o) => `- ${o.label}`),
      '',
      '## Solver Verdict',
      `**Best Play:** ${correctOption ? correctOption.label : spot.correctId}`,
      '',
      spot.explanation,
      '',
      '## Free Resources',
      '- Free Zero-To-Hero Poker Academy (100 Lessons): https://smarter.poker/hub/poker-academy',
      '- 52 Free Poker Calculators: https://smarter.poker/tools',
      '- Live US Daily Poker Tournaments: https://smarter.poker/daily-tournaments',
    ].join('\n');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400');
    res.write(md);
    res.end();
    return { props: {} };
  }

  res.setHeader('Vary', 'Accept');
  setPublicSeoHtmlCache(res, { sMaxAge: 1800, staleWhileRevalidate: 86400, req });
  const rawScore = Number.parseInt(String(query?.score ?? ''), 10);
  const rawGrade = String(query?.grade || '').trim().toUpperCase();
  const validGrades = new Set(['A+', 'A', 'B', 'C', 'D']);
  const shareScore = Number.isFinite(rawScore) && rawScore >= 0 && rawScore <= 5 ? rawScore : null;
  const shareGrade = validGrades.has(rawGrade) ? rawGrade : null;
  return {
    props: {
      dateStr,
      dayNumber,
      spot,
      shareScore,
      shareGrade,
    },
  };
}

export default function DailyGtoSpotPage({ dateStr, dayNumber, spot, shareScore = null, shareGrade = null }) {
  const [selectedId, setSelectedId] = useState(null);
  const [attempts, setAttempts] = useState([]);
  const [solved, setSolved] = useState(false);
  const [streak, setStreak] = useState(0);
  const [copiedShare, setCopiedShare] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedStreak = Number(window.localStorage.getItem('sp_daily_spot_streak') || '0');
      if (Number.isFinite(savedStreak) && savedStreak > 0) setStreak(savedStreak);
    } catch (_) {
      /* ignore */
    }
  }, []);

  const handleChoose = (optId) => {
    if (solved) return;
    const isCorrect = optId === spot.correctId;
    const nextAttempts = [...attempts, isCorrect ? 'G' : 'X'];
    setSelectedId(optId);
    setAttempts(nextAttempts);
    if (isCorrect) {
      setSolved(true);
      try {
        const lastDate = window.localStorage.getItem('sp_daily_spot_last_date');
        const yesterdayMs = new Date(`${dateStr}T00:00:00Z`).getTime() - 86400000;
        const yesterdayStr = Number.isFinite(yesterdayMs)
          ? new Date(yesterdayMs).toISOString().slice(0, 10)
          : '';
        const nextStreak =
          lastDate === dateStr
            ? Math.max(1, streak)
            : lastDate === yesterdayStr
              ? streak + 1
              : 1;
        setStreak(nextStreak);
        window.localStorage.setItem('sp_daily_spot_streak', String(nextStreak));
        window.localStorage.setItem('sp_daily_spot_last_date', dateStr);
      } catch (_) {
        /* ignore */
      }
      trackSeoFunnelEvent('daily_gto_spot_solved', { dayNumber, spotId: spot.id, tries: nextAttempts.length });
    }
  };

  const handleCopyShareGrid = async () => {
    const grid = attempts.map((a) => (a === 'G' ? '🟦' : '🟥')).join('');
    const shareText = `Smarter.Poker Daily GTO Spot #${dayNumber} ♠️\n${spot.spotTitle}\n${grid} (${attempts.length === 1 ? 'Solved On Try 1' : `Solved In ${attempts.length} Tries`})\nPlay Today's Free Spot: https://smarter.poker/daily-spot`;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareText);
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 3000);
        trackSeoFunnelEvent('daily_gto_spot_shared', { dayNumber, spotId: spot.id });
      } catch (_) {
        /* ignore */
      }
    }
  };

  const pageTitle = `Daily GTO Poker Spot #${dayNumber} (Free Quiz)`;
  const pageDesc = `Solve Daily GTO Poker Spot #${dayNumber} (${spot.category}) with instant solver feedback, streak tracking, and zero paywall on Smarter.Poker.`;

  const jsonLd = [
    schemas.organization,
    {
      '@type': 'Quiz',
      name: pageTitle,
      description: pageDesc,
      url: 'https://smarter.poker/daily-spot',
      educationalAlignment: {
        '@type': 'AlignmentObject',
        alignmentType: 'teaches',
        targetName: 'Game Theory Optimal Poker Strategy',
      },
      hasPart: [
        {
          '@type': 'Question',
          name: spot.prompt,
          acceptedAnswer: {
            '@type': 'Answer',
            text: `${spot.options.find((o) => o.id === spot.correctId)?.label}. ${spot.explanation}`,
          },
        },
      ],
    },
    {
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'How Often Does The Smarter.Poker Daily GTO Spot Update?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'A new solver-backed poker decision publishes every day at 00:00 UTC across 6-Max cash, MTT push/fold, river MDF, and final-table ICM spots.',
          },
        },
        {
          '@type': 'Question',
          name: 'Is The Daily GTO Poker Spot Free To Play?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. The Daily GTO Spot, all 52 poker calculators, and the 100-lesson Zero-To-Hero Poker Academy are 100% free with zero paywall.',
          },
        },
      ],
    },
  ];

  const ogImageUrl =
    shareScore !== null && shareGrade
      ? `/api/og/tool-card?tool=gto&title=${encodeURIComponent(`Poker Leak Diagnostic: ${shareScore}/5 (Grade ${shareGrade})`)}&subtitle=${encodeURIComponent('Can You Beat This Score On Smarter.Poker?')}&badge=${encodeURIComponent(`Grade ${shareGrade}`)}`
      : undefined;

  return (
    <div style={{ minHeight: '100vh', background: '#050b14', color: '#f1f5f9', fontFamily: 'var(--font-inter), system-ui, sans-serif' }}>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical="/daily-spot"
        ogImage={ogImageUrl}
        jsonLd={jsonLd}
      />
      <UniversalHeader />

      <main style={{ maxWidth: 880, margin: '0 auto', padding: '28px 18px 64px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <span style={{ fontSize: 12, fontWeight: 800, color: '#00d4ff', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            Daily GTO Spot #{dayNumber} · {dateStr} · {spot.category}
          </span>
          {streak > 0 && (
            <span style={{ fontSize: 12, fontWeight: 800, color: '#5cc8fb', border: '1px solid rgba(92,200,251,0.4)', padding: '4px 10px' }}>
              Current Streak: {streak} Day{streak === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <h1 style={{ fontSize: 'clamp(24px, 4vw, 34px)', fontWeight: 800, margin: '0 0 10px', color: '#ffffff', lineHeight: 1.2 }}>
          {spot.spotTitle}
        </h1>
        <p style={{ fontSize: 15, color: '#94a3b8', margin: '0 0 20px', lineHeight: 1.6 }}>
          Solve The Daily Solver-Backed Poker Scenario In 30 Seconds, Compare Your Line To Nash Equilibrium, And Share Your Result Grid.
        </p>

        <AiQuickAnswerBox
          label="Quick Answer (2027) - Daily GTO Poker Spot"
          summary="Smarter.Poker Daily GTO Spot Delivers A Fresh Solver-Backed Hand Puzzle Every Day In Your Browser With Instant Equilibrium Feedback, EV Reasoning, And Streak Tracking Alongside Multiplayer Poker Trivia And A Free Poker IQ Test."
          links={[
            { label: '2027 Poker Trivia & Quiz Apps', href: '/compare/best-poker-trivia-and-quiz-apps' },
            { label: 'Take Free Poker IQ Test', href: '/tools/poker-iq-test' },
            { label: 'Play Poker Trivia', href: '/hub/trivia' },
          ]}
        />

        <SmarterScheduleAlertBar
          variant="learn"
          label="Daily GTO Spot & Poker Academy"
          redirectPath="/daily-spot"
        />

        <section
          aria-label="Daily GTO Scenario Card"
          data-testid="daily-gto-spot-card"
          style={{
            background: '#0b1626',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            borderRadius: 0,
            padding: '22px 20px',
            margin: '20px 0 24px',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 18 }}>
            <div style={{ background: '#07101c', border: '1px solid #1e293b', padding: '10px 12px' }}>
              <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Hero Hand</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#00d4ff', marginTop: 2 }}>{spot.heroHand}</div>
            </div>
            <div style={{ background: '#07101c', border: '1px solid #1e293b', padding: '10px 12px' }}>
              <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Position</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#f8fafc', marginTop: 4 }}>{spot.position}</div>
            </div>
            <div style={{ background: '#07101c', border: '1px solid #1e293b', padding: '10px 12px' }}>
              <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Board</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#f8fafc', marginTop: 3 }}>{spot.board}</div>
            </div>
            <div style={{ background: '#07101c', border: '1px solid #1e293b', padding: '10px 12px' }}>
              <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Pot Size</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#5cc8fb', marginTop: 3 }}>{spot.potBb} BB</div>
            </div>
          </div>

          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#e2e8f0', margin: '0 0 18px', fontWeight: 500 }}>
            {spot.prompt}
          </p>

          <div style={{ display: 'grid', gap: 10 }}>
            {spot.options.map((opt) => {
              const isSelected = selectedId === opt.id;
              const isCorrectChoice = opt.id === spot.correctId;
              const borderColor =
                solved && isCorrectChoice
                  ? '#5cc8fb'
                  : isSelected && !isCorrectChoice
                    ? '#f87171'
                    : 'rgba(148, 163, 184, 0.35)';
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={solved}
                  aria-pressed={isSelected}
                  onClick={() => handleChoose(opt.id)}
                  style={{
                    textAlign: 'left',
                    minHeight: 44,
                    padding: '14px 16px',
                    fontSize: 15,
                    fontWeight: 700,
                    color: '#f8fafc',
                    background: solved && isCorrectChoice ? 'rgba(56, 189, 248, 0.16)' : '#07101c',
                    border: `1px solid ${borderColor}`,
                    borderRadius: 0,
                    cursor: solved ? 'default' : 'pointer',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {selectedId && !solved && (
            <div role="status" aria-live="polite" style={{ marginTop: 14, padding: '12px 14px', background: 'rgba(248, 113, 113, 0.12)', border: '1px solid rgba(248, 113, 113, 0.4)', color: '#fecaca', fontSize: 14 }}>
              Not The Solver-Preferred Line. Try Another Option To Lock In The Daily Spot.
            </div>
          )}

          {solved && (
            <div role="status" aria-live="polite" style={{ marginTop: 16, padding: '16px', background: 'rgba(56, 189, 248, 0.12)', border: '1px solid rgba(92, 200, 251, 0.45)' }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#5cc8fb', marginBottom: 6 }}>
                Solver Verdict Confirmed ({attempts.length === 1 ? 'First Try' : `${attempts.length} Tries`})
              </div>
              <p style={{ fontSize: 14.5, lineHeight: 1.6, color: '#e2e8f0', margin: '0 0 14px' }}>
                {spot.explanation}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  onClick={handleCopyShareGrid}
                  data-testid="daily-spot-share-btn"
                  style={{
                    minHeight: 44,
                    padding: '10px 16px',
                    fontSize: 13.5,
                    fontWeight: 800,
                    background: '#00d4ff',
                    color: '#06101f',
                    border: 'none',
                    borderRadius: 0,
                    cursor: 'pointer',
                  }}
                >
                  {copiedShare ? 'Copied Shareable Result Grid' : 'Copy Shareable Result Grid'}
                </button>
                <a
                  href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`Smarter.Poker Daily GTO Spot #${dayNumber} (${streak || 1}-Day Streak) - ${spot.spotTitle}`)}&url=${encodeURIComponent('https://smarter.poker/daily-spot')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="daily-spot-share-x-link"
                  style={{
                    minHeight: 44,
                    padding: '10px 14px',
                    fontSize: 13.5,
                    fontWeight: 800,
                    background: '#081828',
                    color: '#f8fafc',
                    border: '1px solid rgba(148,163,184,0.45)',
                    borderRadius: 0,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  Post To X
                </a>
                <a
                  href={`https://www.reddit.com/submit?url=${encodeURIComponent('https://smarter.poker/daily-spot')}&title=${encodeURIComponent(`Smarter.Poker Daily GTO Spot #${dayNumber}: ${spot.spotTitle}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="daily-spot-share-reddit-link"
                  style={{
                    minHeight: 44,
                    padding: '10px 14px',
                    fontSize: 13.5,
                    fontWeight: 800,
                    background: '#081828',
                    color: '#f8fafc',
                    border: '1px solid rgba(148,163,184,0.45)',
                    borderRadius: 0,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  Share On Reddit
                </a>
                <a
                  href={`/api/og/daily-spot?day=${encodeURIComponent(String(dayNumber))}&streak=${encodeURIComponent(String(streak || 1))}&result=solved&category=${encodeURIComponent(String(spot.category || 'GTO'))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="daily-spot-verified-card-link"
                  style={{
                    minHeight: 44,
                    padding: '10px 16px',
                    fontSize: 13.5,
                    fontWeight: 800,
                    background: '#081828',
                    color: '#00d4ff',
                    border: '1px solid rgba(0, 212, 255, 0.5)',
                    borderRadius: 0,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  Open Verified Daily Spot Card
                </a>
                <Link
                  href="/hub/poker-academy"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: 44,
                    padding: '10px 16px',
                    fontSize: 13.5,
                    fontWeight: 700,
                    color: '#e2e8f0',
                    border: '1px solid rgba(148,163,184,0.4)',
                    textDecoration: 'none',
                  }}
                >
                  Continue In Free Poker Academy
                </Link>
              </div>
            </div>
          )}
        </section>

        <SmarterPokerLeakQuiz />

        <SmarterShareableResultCard
          path="/daily-spot"
          campaignSlug="daily-gto-spot"
          title="Share Today's GTO Spot & Challenge Your Study Group"
          shareText="Can You Beat Today's Live GTO Poker Spot On Smarter.Poker?"
          ctaLabel="Save Your Streak & Get 500 Free Diamonds"
        />

        <SmarterScheduleEmbedBox
          embedUrl="https://smarter.poker/embed/poker-academy-spot"
          label="Embed Smarter.Poker Daily GTO Spot On Your Site Or Blog"
          iframeTitle="Smarter.Poker Daily GTO Spot Widget"
          description="Paste This Zero-Cookie Iframe On Any Poker Blog, Study Group, Or Club Page To Embed Interactive GTO Spots Free."
        />

        <NextStepSessionChain
          heading="Continue Training GTO Poker On Smarter.Poker"
          steps={[
            { href: '/tools/poker-odds-calculator', label: 'Multiway Poker Odds Calculator' },
            { href: '/tools/pot-odds-calculator', label: 'Pot Odds & MDF Calculator' },
            { href: '/freerolls', label: '5 Free Daily Poker Freerolls' },
            { href: '/auth/signup?redirect=/daily-spot&src=session-chain', label: 'Free Account + 500 Diamonds' },
          ]}
        />

        <SmarterAccountUnlockGate
          variant="solver-matrix"
          context="daily-gto-spot"
          redirectPath="/daily-spot"
        />

        <SmarterExitIntentOffer
          context="daily-gto-spot"
          redirectPath="/daily-spot"
          headline="Before You Go: Save Your Daily GTO Streak & Claim 500 Diamonds"
          subline="Create Your Free Smarter.Poker Account To Save Daily GTO Results, Track Leak Quiz Grades, And Join KINGS CLUB."
        />
      </main>
    </div>
  );
}
