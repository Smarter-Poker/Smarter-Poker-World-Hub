/**
 * Dynamic OpenGraph Tool & Calculator Social Card Generator
 * GET /api/og/tool-card?tool=odds&title=Poker+Odds+Calculator&subtitle=Multiway+Equity+Simulation
 * GET /api/og/tool-card?tool=leak-finder&score=84&leak=Turn+Barrels&bb100=3.4
 * GET /api/og/tool-card?tool=gto-drill&hand=AQs&pos=BTN&action=3-Bet&grade=Optimal
 *
 * Generates an authoritative, branded 1200x630 social card using @vercel/og (Satori)
 * for Smarter.Poker calculators, preflop range matrices, GTO leak scorecards,
 * solver drill cards, and strategy utilities.
 *
 * House style: #SMARTERDESIGN (0px corners, navy/chrome hardware, zero banned
 * gold hexes, zero em/en dashes). Every JSX element MUST have display:'flex'
 * for Satori compatibility.
 */
import { ImageResponse } from '@vercel/og';
import {
  TOOL_OG_PRESETS,
  computeValidatedSolvedSpot,
  buildSolvedSpotOgImageUrl,
} from '../../../src/lib/seo/solvedSpotEngine';
import { buildOddsShareCard } from '../../../src/lib/poker/oddsShareSpot.mjs';
import { TRIVIA_RECORD_KEYS, buildTriviaShareCard, triviaRecordFromQuery } from '../../../src/lib/trivia/triviaShare.mjs';
export { buildSolvedSpotOgImageUrl };

export const config = { runtime: 'edge' };

const ALLOWED_POSITIONS = new Set(['UTG', 'UTG+1', 'UTG+2', 'LJ', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB']);

function stripUnsafeText(raw) {
  return String(raw ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F\u2013\u2014]/g, ' ')
    .replace(/[^\w\s.%:+\-\/()'&|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeScoreParam(raw) {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim().replace(/%$/, '');
  if (!trimmed || !/^-?\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function sanitizeBb100Param(raw) {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim().replace(/bb\/100$/i, '').trim();
  if (!trimmed || !/^-?\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const num = Math.abs(Number(trimmed));
  if (!Number.isFinite(num)) return null;
  return Math.min(99.9, Math.round(num * 10) / 10).toFixed(1);
}

export function sanitizeLeakParam(raw) {
  const cleaned = stripUnsafeText(raw);
  if (!cleaned) return 'Zero Major Leaks';
  const normalized =
    /^[a-z0-9-]+$/.test(cleaned) && cleaned.includes('-')
      ? cleaned
          .split('-')
          .filter(Boolean)
          .map((w) => {
            if (/^(gto|mtt|icm|ev|bb|plo4|plo5|nlhe)$/i.test(w)) return w.toUpperCase();
            if (/^3bet$/i.test(w)) return '3-Bet';
            if (/^cbet$/i.test(w)) return 'C-Bet';
            return w.charAt(0).toUpperCase() + w.slice(1);
          })
          .join(' ')
      : cleaned;
  return normalized.slice(0, 40).trim() || 'Zero Major Leaks';
}

export function sanitizeHandParam(raw) {
  const cleaned = String(raw ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/[^A-Za-z0-9+]/g, '')
    .slice(0, 12);
  if (!cleaned) return 'AQs';
  return cleaned;
}

export function sanitizePosParam(raw) {
  const cleaned = String(raw ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/[^A-Za-z0-9+]/g, '')
    .toUpperCase()
    .slice(0, 8);
  if (!cleaned) return 'BTN';
  if (ALLOWED_POSITIONS.has(cleaned)) return cleaned;
  return cleaned.slice(0, 5);
}

export function sanitizeActionParam(raw) {
  const cleaned = stripUnsafeText(raw).slice(0, 24).trim();
  return cleaned || '3-Bet';
}

export function sanitizeGradeParam(raw) {
  const cleaned = stripUnsafeText(raw).slice(0, 24).trim();
  return cleaned || 'Optimal';
}

export function sanitizeEquityPctParam(raw, fallback = '50.0') {
  if (raw === undefined || raw === null) return fallback;
  const trimmed = String(raw).trim().replace(/%$/, '');
  if (!trimmed || !/^-?\d+(?:\.\d+)?$/.test(trimmed)) return fallback;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num * 10) / 10)).toFixed(1);
}

export function sanitizeQuizIntParam(raw, min, max, fallback) {
  if (raw === undefined || raw === null) return fallback;
  const trimmed = String(raw).trim();
  if (!/^\d+$/.test(trimmed)) return fallback;
  const num = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function sanitizeGameParam(raw) {
  const cleaned = stripUnsafeText(raw).slice(0, 18).trim();
  return cleaned || 'NLHE';
}

export function buildToolCardModel(searchParams) {
  const getParam = (key) => {
    if (!searchParams) return null;
    if (typeof searchParams.get === 'function') return searchParams.get(key);
    const val = searchParams[key];
    return Array.isArray(val) ? val[0] : (val ?? null);
  };

  const rawTool = String(getParam('tool') || getParam('preset') || 'tool')
    .trim()
    .toLowerCase();
  const preset = TOOL_OG_PRESETS[rawTool] || null;
  const tool = preset ? preset.tool : rawTool;

  if (tool === 'poker-odds-calculator') {
    const query = searchParams && typeof searchParams.entries === 'function'
      ? Object.fromEntries(searchParams.entries())
      : searchParams;
    const card = buildOddsShareCard(query || {});
    if (card) return card;
  }

  const isLeakFinder =
    tool === 'leak-finder' ||
    (tool === 'gto-leak-finder' &&
      (getParam('score') !== null || getParam('leak') !== null || getParam('bb100') !== null));
  const isGtoDrill = tool === 'gto-drill';
  const isPreflopQuiz = tool === 'preflop-quiz';
  const isMatchup = tool === 'matchup';

  if (isLeakFinder) {
    const score = sanitizeScoreParam(getParam('score'));
    const hasLeakInput = getParam('leak') !== null && String(getParam('leak')).trim() !== '';
    const leak = hasLeakInput ? sanitizeLeakParam(getParam('leak')) : 'Zero Major Leaks';
    const bb100 = sanitizeBb100Param(getParam('bb100'));

    const subtitleParts = [];
    if (score !== null) subtitleParts.push(`Score: ${score}%`);
    if (hasLeakInput) subtitleParts.push(`Primary Leak: ${leak}`);
    if (bb100 !== null) subtitleParts.push(`-${bb100} BB/100`);
    subtitleParts.push('Beat My Score Free');

    const metrics = [
      {
        label: 'GTO ACCURACY SCORE',
        value: score !== null ? `${score}%` : '5-HAND DIAGNOSTIC',
        accent: score !== null && score >= 80 ? '#BDD0E2' : '#38BDF8',
      },
      {
        label: 'PRIMARY LEAK',
        value: hasLeakInput ? leak : '5 GTO PILLARS',
        accent: '#F2F7FF',
      },
      {
        label: bb100 !== null ? 'EST. BB/100 LEAK' : 'CHALLENGE',
        value: bb100 !== null ? `-${bb100} BB/100` : 'BEAT MY SCORE FREE',
        accent: bb100 !== null && Number(bb100) > 0 ? '#F87171' : '#BDD0E2',
      },
    ];

    return {
      mode: 'leak-finder',
      badge: '60-SECOND GTO LEAK SCORECARD',
      pill: 'BEAT MY SCORE FREE',
      title: 'Smarter.Poker 60-Second GTO Leak Scorecard',
      subtitle: subtitleParts.join(' · '),
      metrics,
      domain: 'Smarter.Poker/Tools/GTO-Leak-Finder',
      accentColor: '#38BDF8',
      pillColor: '#BDD0E2',
    };
  }

  if (isGtoDrill) {
    const hand = sanitizeHandParam(getParam('hand'));
    const pos = sanitizePosParam(getParam('pos'));
    const action = sanitizeActionParam(getParam('action'));
    const grade = sanitizeGradeParam(getParam('grade'));
    const isOptimalGrade = /optimal|elite|solver/i.test(grade);

    const metrics = [
      {
        label: 'HERO SPOT',
        value: `${hand} From ${pos}`,
        accent: '#F2F7FF',
      },
      {
        label: 'OPTIMAL PLAY',
        value: action,
        accent: '#38BDF8',
      },
      {
        label: 'SOLVER GRADE',
        value: grade,
        accent: isOptimalGrade ? '#BDD0E2' : '#86DAFF',
      },
    ];

    return {
      mode: 'gto-drill',
      badge: 'GTO SOLVER DRILL',
      pill: '107 FREE GTO GAMES',
      title: `Smarter.Poker Solver Drill · ${hand} From ${pos}`,
      subtitle: `${grade} Play: ${action} · 100BB 6-Max Solver Verified`,
      metrics,
      domain: 'Smarter.Poker/Hub/Training',
      accentColor: '#38BDF8',
      pillColor: '#BDD0E2',
    };
  }

  if (isPreflopQuiz) {
    const pos = sanitizePosParam(getParam('pos'));
    const total = sanitizeQuizIntParam(getParam('total'), 1, 25, 5);
    const correct = Math.min(total, sanitizeQuizIntParam(getParam('correct'), 0, total, total));
    const pct = Math.round((correct / total) * 100);

    const metrics = [
      {
        label: 'SEAT POSITION',
        value: `${pos} 100BB`,
        accent: '#F2F7FF',
      },
      {
        label: 'QUIZ SCORE',
        value: `${correct}/${total} CORRECT`,
        accent: '#38BDF8',
      },
      {
        label: 'GTO ACCURACY',
        value: `${pct}%`,
        accent: pct >= 80 ? '#BDD0E2' : '#86DAFF',
      },
    ];

    return {
      mode: 'preflop-quiz',
      badge: '13X13 GTO PREFLOP QUIZ',
      pill: 'BEAT MY SCORE FREE',
      title: `${pos} Preflop GTO Quiz Scorecard · ${correct}/${total} (${pct}%)`,
      subtitle: '100BB 6-Max Solver Verified · Tap Any Hand Free On Smarter.Poker',
      metrics,
      domain: `Smarter.Poker/Tools/Preflop-Ranges/${pos}`,
      accentColor: '#38BDF8',
      pillColor: '#BDD0E2',
    };
  }

  if (isMatchup) {
    const handA = sanitizeHandParam(getParam('handA') || 'AA');
    const handB = sanitizeHandParam(getParam('handB') || 'KK');
    const eqA = sanitizeEquityPctParam(getParam('eqA'), '82.2');
    const eqB = sanitizeEquityPctParam(getParam('eqB'), '17.8');
    const game = sanitizeGameParam(getParam('game') || 'NLHE');

    const metrics = [
      {
        label: `${handA} EQUITY`,
        value: `${eqA}%`,
        accent: '#38BDF8',
      },
      {
        label: `${handB} EQUITY`,
        value: `${eqB}%`,
        accent: '#BDD0E2',
      },
      {
        label: 'VARIANT',
        value: game.toUpperCase(),
        accent: '#F2F7FF',
      },
    ];

    return {
      mode: 'matchup',
      badge: 'EXACT PREFLOP EQUITY',
      pill: 'FREE ODDS SOLVER',
      title: `${handA} (${eqA}%) Vs ${handB} (${eqB}%)`,
      subtitle: `${game} Exact Head-To-Head Equity Breakdown · Smarter.Poker`,
      metrics,
      domain: 'Smarter.Poker/Tools/Odds',
      accentColor: '#38BDF8',
      pillColor: '#BDD0E2',
    };
  }

  const isFreerolls = tool === 'freerolls';
  const isCompare = tool === 'compare';

  const queryObj =
    searchParams && typeof searchParams.entries === 'function'
      ? Object.fromEntries(searchParams.entries())
      : (searchParams && typeof searchParams === 'object' ? searchParams : {});
  const validatedSpot = computeValidatedSolvedSpot(tool, queryObj);

  const isTrivia = tool === 'trivia';
  const isPnm = tool === 'pnm' || tool === 'poker-rooms' || tool === 'venues';
  const isSeries = tool === 'series' || tool === 'tours';

  const defaultTitle = preset
    ? preset.title
    : isTrivia
      ? 'Smarter.Poker Trivia Arena'
      : isFreerolls
        ? 'Five Free Poker Tournaments Every Day'
        : isCompare
          ? 'Free Poker Software & Platform Alternatives'
          : isPnm
            ? 'Live Poker Rooms & Schedules Directory'
            : isSeries
              ? 'Live Poker Tournament Series & Tours'
              : 'Smarter.Poker Strategy Tool';

  const defaultSubtitle = preset
    ? preset.subtitle
    : isTrivia
      ? 'Server-Verified Daily Trivia | 1v1 PvP Battles | 8 PM CT Nightly Bracket'
      : isFreerolls
        ? 'Daily Free Entry Tournaments - Chip Prizes - Zero Deposit Required'
        : isCompare
          ? 'Compare Free GTO Solvers, Odds Calculators & Freerolls vs. Paid Tools'
          : isPnm
            ? 'Verified Cash Games, Daily Tournaments, Rake Models & Travel Guides'
            : isSeries
              ? 'Verified North American & International Poker Series Schedules'
              : 'Free Interactive GTO Preflop Charts, Multiway Equity & ICM Calculators';

  const defaultStatLabel = preset
    ? preset.statLabel
    : isTrivia
      ? 'POKER TRIVIA ARENA'
      : isFreerolls
        ? 'DAILY PRIZE GUARANTEE'
        : isCompare
          ? 'ANNUAL SUBSCRIPTION COST'
          : isPnm
            ? 'LIVE POKER DIRECTORY'
            : isSeries
              ? 'TOURNAMENT SCHEDULES'
              : 'SIMULATION ENGINE';

  const defaultStatValue = preset
    ? preset.statValue
    : isTrivia
      ? 'DAILY & 8 PM CT NIGHTLY'
      : isFreerolls
        ? '5 FREE EVENTS DAILY'
        : isCompare
          ? '$0 (100% FREE)'
          : isPnm
            ? 'LISTED POKER ROOMS'
            : isSeries
              ? 'LIVE & UPCOMING'
              : '100% FREE';

  const customTitle = stripUnsafeText(getParam('title'));
  const rawTitle = customTitle || defaultTitle;
  const title = rawTitle.slice(0, 96);
  const customSubtitle = stripUnsafeText(getParam('subtitle'));
  const rawSubtitle = validatedSpot.hasValidatedSpot
    ? validatedSpot.summaryText
    : (customSubtitle || defaultSubtitle);
  const subtitle = rawSubtitle.slice(0, 180);

  // Preview results come strictly from validated inputs and maintained calculation logic, never caller-supplied answers.
  // For non-solver directory/guide cards (pnm, series), allow sanitized label/value descriptors.
  const customStatLabel = (isPnm || isSeries) ? stripUnsafeText(getParam('statLabel')).slice(0, 36).toUpperCase() : '';
  const customStatValue = (isPnm || isSeries) ? stripUnsafeText(getParam('statValue')).slice(0, 36).toUpperCase() : '';
  const statLabel = validatedSpot.hasValidatedSpot ? validatedSpot.statLabel : (customStatLabel || defaultStatLabel);
  const statValue = validatedSpot.hasValidatedSpot ? validatedSpot.statValue : (customStatValue || defaultStatValue);

  const defaultBadge = preset
    ? preset.badge
    : isTrivia
      ? 'POKER TRIVIA ARENA'
      : isFreerolls
        ? 'FIVE FREE DAILY FREEROLLS'
        : isCompare
          ? 'SOFTWARE COMPARISON'
          : isPnm
            ? 'LIVE POKER NEAR ME'
            : isSeries
              ? 'TOURNAMENT SERIES'
              : tool === 'odds'
                ? 'EQUITY CALCULATOR'
                : tool === 'ranges'
                  ? 'GTO PREFLOP MATRIX'
                  : tool === 'icm'
                    ? 'ICM PAYOUT SOLVER'
                    : tool === 'glossary'
                      ? 'POKER GLOSSARY'
                      : tool === 'about'
                        ? 'ABOUT SMARTER.POKER'
                        : tool === 'embeds'
                          ? 'WEBMASTER EMBEDS'
                          : 'POKER STRATEGY TOOL';

  const customBadge = stripUnsafeText(getParam('badge'));
  const badge = (customBadge || defaultBadge)
    .slice(0, 40)
    .toUpperCase();

  return {
    mode: isTrivia ? 'trivia' : isFreerolls ? 'freerolls' : isCompare ? 'compare' : 'standard',
    badge,
    pill: isTrivia
      ? 'SERVER-VERIFIED ARENA'
      : isFreerolls
        ? 'ZERO DEPOSIT REQUIRED'
        : isCompare
          ? '100% FREE ALTERNATIVES'
          : isPnm
            ? 'VERIFIED LIVE POKER DATA'
            : isSeries
              ? 'OFFICIAL SCHEDULES'
              : 'ZERO ACCOUNT SETUP',
    title,
    subtitle,
    metrics: [
      {
        label: statLabel,
        value: statValue,
        accent: isFreerolls ? '#BDD0E2' : '#38BDF8',
      },
    ],
    domain: isTrivia
      ? 'Smarter.Poker/Hub/Trivia'
      : isFreerolls
        ? 'Smarter.Poker/Freerolls'
        : isCompare
          ? 'Smarter.Poker/Compare'
          : isPnm
            ? 'Smarter.Poker/Poker-Rooms'
            : isSeries
              ? 'Smarter.Poker/Hub/Poker-Series'
              : 'Smarter.Poker/Tools',
    accentColor: '#38BDF8',
    pillColor: '#BDD0E2',
  };
}

/** A trivia result is read from its settled record, never from the link. */
async function triviaResultModel(searchParams, origin) {
  const record = triviaRecordFromQuery(Object.fromEntries(searchParams.entries()));
  if (!record) return null;
  const params = new URLSearchParams({ format: 'json' });
  for (const [key, id] of Object.entries(record)) params.set(TRIVIA_RECORD_KEYS[key], id);
  // On January 2, 2027 this waited 300 seconds for an answer that never came, and the visitor got nothing.
  const reply = await fetch(`${origin}/api/trivia/og-result-card?${params}`, { signal: AbortSignal.timeout(2500) })
    .catch(() => null);
  if (!reply?.ok) return null;
  return buildTriviaShareCard(await reply.json());
}

export default async function handler(req) {
  try {
    const { searchParams, origin } = new URL(req.url);
    const isTriviaResult = searchParams.get('tool') === 'trivia-result';
    const result = isTriviaResult ? await triviaResultModel(searchParams, origin) : null;
    const model = result || buildToolCardModel(isTriviaResult ? { tool: 'trivia' } : searchParams);

    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            background: 'linear-gradient(135deg, #060d1a 0%, #0b1629 52%, #040914 100%)',
            fontFamily: 'sans-serif',
            padding: '52px 60px',
            position: 'relative',
            border: '2px solid #2b4663',
          }}
        >
          {/* Subtle #SMARTERDESIGN Cyan Top Accent Strip */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: 6,
              background: 'linear-gradient(90deg, #2563eb 0%, #38bdf8 55%, #0284c7 100%)',
              display: 'flex',
            }}
          />

          {/* Subtle Corner Radial Glow (Cyan/Emerald, Zero Banned Gold) */}
          <div
            style={{
              position: 'absolute',
              top: -90,
              right: -90,
              width: 380,
              height: 380,
              borderRadius: 190,
              background:
                model.mode === 'freerolls'
                  ? 'radial-gradient(circle, rgba(189,208,226,0.18) 0%, rgba(189,208,226,0) 70%)'
                  : 'radial-gradient(circle, rgba(56,189,248,0.2) 0%, rgba(56,189,248,0) 70%)',
              display: 'flex',
            }}
          />

          {/* Top Bar: Brand + Tool Category Badge + Status Pill */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <div
                style={{
                  display: 'flex',
                  fontSize: 26,
                  fontWeight: 900,
                  color: '#F2F7FF',
                  letterSpacing: 2,
                }}
              >
                SMARTER.POKER
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: 13,
                  fontWeight: 800,
                  color: '#86DAFF',
                  marginLeft: 16,
                  padding: '6px 12px',
                  borderRadius: 0,
                  background: 'rgba(56,189,248,0.12)',
                  border: '1px solid rgba(56,189,248,0.45)',
                  letterSpacing: 1.2,
                  textTransform: 'uppercase',
                }}
              >
                {model.badge}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '8px 16px',
                borderRadius: 0,
                background: 'rgba(189,208,226,0.12)',
                border: '1px solid rgba(189,208,226,0.45)',
                color: model.pillColor,
                fontSize: 14,
                fontWeight: 800,
                letterSpacing: 1,
                textTransform: 'uppercase',
              }}
            >
              {model.pill}
            </div>
          </div>

          {/* Center Hero Content */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              marginTop: 10,
              marginBottom: 10,
            }}
          >
            <div
              style={{
                display: 'flex',
                fontSize: model.mode === 'leak-finder' || model.mode === 'gto-drill' ? 46 : 52,
                fontWeight: 900,
                color: '#F2F7FF',
                lineHeight: 1.12,
                letterSpacing: -0.8,
                maxWidth: 1020,
              }}
            >
              {model.title}
            </div>
            <div
              style={{
                display: 'flex',
                fontSize: 23,
                fontWeight: 600,
                color: '#BDD0E2',
                lineHeight: 1.4,
                marginTop: 16,
                maxWidth: 1020,
              }}
            >
              {model.subtitle}
            </div>
          </div>

          {/* Bottom Bar: Metric Tiles + Domain */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              width: '100%',
              paddingTop: 22,
              borderTop: '1px solid #2b4663',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'stretch' }}>
              {model.metrics.map((metric, idx) => (
                <div
                  key={`${metric.label}-${idx}`}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    padding: '12px 20px',
                    marginRight: idx < model.metrics.length - 1 ? 14 : 0,
                    borderRadius: 0,
                    background: '#0d192b',
                    border: '1px solid #355270',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      fontSize: 11,
                      fontWeight: 800,
                      color: '#86DAFF',
                      letterSpacing: 1.1,
                      textTransform: 'uppercase',
                    }}
                  >
                    {metric.label}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      fontSize: 22,
                      fontWeight: 900,
                      color: metric.accent,
                      marginTop: 5,
                    }}
                  >
                    {metric.value}
                  </div>
                </div>
              ))}
            </div>

            <div
              style={{
                display: 'flex',
                fontSize: 19,
                fontWeight: 800,
                color: '#E6EDF3',
                letterSpacing: 0.6,
                paddingBottom: 6,
              }}
            >
              {model.domain}
            </div>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        headers: {
          'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
          // A result that could not be read must not be cached as the answer.
          ...(isTriviaResult && !result ? { 'Cache-Control': 'no-store' } : {}),
        },
      }
    );
  } catch (err) {
    return new Response('Failed to generate tool social card', { status: 500 });
  }
}
