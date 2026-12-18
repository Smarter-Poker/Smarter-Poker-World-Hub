/**
 * Positional GTO Preflop Range Matrix Route -- /tools/preflop-ranges/[position]
 * ==============================================================================
 * Server-rendered positional preflop chart pages for UTG, MP, HJ, CO, BTN, and SB
 * (plus raw Markdown at /tools/preflop-ranges/[position].md).
 */

import { useState, useMemo, useEffect } from 'react';
import PreflopRangeMatrixHub from '../../../src/components/seo/PreflopRangeMatrixHub';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../../src/components/seo/SmarterScheduleAlertBar';
import CitationBacklinkBox from '../../../src/components/seo/CitationBacklinkBox';
import { openQuickSignup } from '../../../src/components/seo/SmarterQuickSignupSheet';
import { trackSeoFunnelEvent } from '../../../src/lib/seo/seoFunnelTelemetry';
import { buildCanonicalShareUrl, readStoredReferralCode, shareOrCopyCard } from '../../../src/lib/seo/shareResultCard.mjs';
import { RFI, RANKS } from '../../../src/config/solverRanges';
import { setPublicSeoHtmlCache } from '../../../src/lib/seo/edgeCacheHeaders.mjs';
import styles from '../../../src/components/seo/PreflopRangeMatrixHub.module.css';

const VALID_POSITIONS = new Set(['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB']);

function hasStoredAuthSession() {
  if (typeof window === 'undefined') return false;
  try {
    const storage = window.localStorage;
    if (!storage) return false;
    const explicit = storage.getItem('smarter-poker-auth');
    if (explicit) {
      try {
        const parsed = JSON.parse(explicit);
        if (parsed && (parsed.access_token || parsed.user)) return true;
      } catch (_) {
        if (explicit.length > 10) return true;
      }
    }
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && /^sb-.*-auth-token$/.test(key)) {
        const raw = storage.getItem(key);
        if (raw && raw !== '{}' && raw !== 'null') return true;
      }
    }
  } catch (_) {
    return false;
  }
  return false;
}

export function persistPreflopQuizSpot({ position = 'UTG', correct = 0, total = 0, canonicalPath = '/tools/preflop-ranges/utg', storage } = {}) {
  const store = storage || (typeof window !== 'undefined' && window.localStorage ? window.localStorage : null);
  if (!store || typeof store.getItem !== 'function' || typeof store.setItem !== 'function') return null;
  const pos = String(position || 'UTG').trim().toUpperCase();
  const safePath = String(canonicalPath || `/tools/preflop-ranges/${pos.toLowerCase()}`).trim().startsWith('/')
    ? String(canonicalPath || `/tools/preflop-ranges/${pos.toLowerCase()}`).trim().slice(0, 200)
    : `/tools/preflop-ranges/${pos.toLowerCase()}`;
  const entry = {
    id: `preflop-quiz-${pos.toLowerCase()}`.slice(0, 80),
    kind: 'preflop-quiz',
    toolSlug: 'preflop-range-quiz',
    toolName: `${pos} 100BB Preflop GTO Quiz`,
    label: `${pos} Quiz Score: ${Number(correct) || 0}/${Number(total) || 0}`,
    summaryText: `${pos} 100BB 6-Max Preflop Quiz: ${Number(correct) || 0}/${Number(total) || 0} Correct`.slice(0, 320),
    path: safePath,
    url: safePath,
    savedAt: new Date(Date.now()).toISOString(),
  };
  try {
    const raw = store.getItem('sp_saved_spots_v1');
    const parsed = raw ? JSON.parse(raw) : [];
    const existing = Array.isArray(parsed) ? parsed : [];
    const next = [entry, ...existing.filter((item) => item && item.id !== entry.id)].slice(0, 25);
    store.setItem('sp_saved_spots_v1', JSON.stringify(next));
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('sp:saved-spots-updated', { detail: { count: next.length, id: entry.id } }));
      } catch (_) {
        /* non-blocking */
      }
    }
    return entry;
  } catch (_) {
    return null;
  }
}

/**
 * Pure helper evaluating a player's quiz decision against the authoritative
 * 100BB 6-Max RFI frequency table in src/config/solverRanges.js.
 *   freq >= 50           -> Open Raise
 *   freq > 0 && freq < 50 -> Mixed / Low-Freq Open
 *   freq === 0           -> Fold
 */
export function evaluatePreflopQuizAnswer(position, hand, userChoice) {
  const pos = String(position || 'UTG').trim().toUpperCase();
  const cleanHand = String(hand || '').trim();
  const choice = userChoice === 'open' ? 'open' : 'fold';
  const rfiMap = RFI[pos] || {};
  const rawFreq = Number(rfiMap[cleanHand]?.raise || 0);
  const freq = Math.round(rawFreq * 100);

  if (freq >= 50) {
    return {
      position: pos,
      hand: cleanHand,
      choice,
      freq,
      category: 'open',
      verdict: 'Open Raise',
      isCorrect: choice === 'open',
      feedback: `${cleanHand} From ${pos} Is ${freq >= 99 ? 'A Pure Open Raise (100%)' : `An Open Raise (${freq}% Open)`}.`,
    };
  }
  if (freq > 0 && freq < 50) {
    return {
      position: pos,
      hand: cleanHand,
      choice,
      freq,
      category: 'mixed',
      verdict: 'Mixed / Low-Freq Open',
      isCorrect: true,
      feedback: `${cleanHand} From ${pos} Is Mixed / Low-Freq Open (${freq}% Open, ${100 - freq}% Fold).`,
    };
  }
  return {
    position: pos,
    hand: cleanHand,
    choice,
    freq: 0,
    category: 'fold',
    verdict: 'Fold',
    isCorrect: choice === 'fold',
    feedback: `${cleanHand} From ${pos} Is A Pure Fold (0% Open).`,
  };
}

/**
 * Build deterministic quick-quiz hand prompts for a position spanning pure opens,
 * mixed / low-freq opens, and folds from the real RFI map.
 */
export function buildQuickQuizPrompts(position) {
  const pos = String(position || 'UTG').trim().toUpperCase();
  const rfiMap = RFI[pos] || {};
  const pure = [];
  const mixed = [];
  const folds = [];

  for (let r = 0; r < 13; r += 1) {
    for (let c = 0; c < 13; c += 1) {
      const hand = r === c ? `${RANKS[r]}${RANKS[c]}` : r < c ? `${RANKS[r]}${RANKS[c]}s` : `${RANKS[c]}${RANKS[r]}o`;
      const freq = Math.round(Number(rfiMap[hand]?.raise || 0) * 100);
      if (freq >= 50) pure.push(hand);
      else if (freq > 0 && freq < 50) mixed.push(hand);
      else folds.push(hand);
    }
  }

  const picks = [
    pure[Math.min(4, Math.max(0, pure.length - 1))],
    mixed[0],
    folds.includes('KJo') ? 'KJo' : folds[0],
    pure[Math.max(0, pure.length - 1)],
    mixed[Math.min(2, Math.max(0, mixed.length - 1))],
    folds.includes('Q9o') ? 'Q9o' : folds[Math.min(10, Math.max(0, folds.length - 1))],
  ].filter(Boolean);

  return [...new Set(picks)];
}

export async function getServerSideProps({ req, res, params, query }) {
  const rawPos = String(params?.position || query?.pos || query?.position || '')
    .replace(/\.md$/i, '')
    .trim()
    .toUpperCase();

  if (!VALID_POSITIONS.has(rawPos)) {
    return { notFound: true };
  }

  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md') ||
    String(params?.position || '').endsWith('.md');

  if (isMarkdownRequested) {
    const { renderPreflopRangesMarkdown } = await import('../../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderPreflopRangesMarkdown({ position: rawPos });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  const qCorrect = Number.parseInt(String(query?.quiz_correct ?? ''), 10);
  const qTotal = Number.parseInt(String(query?.quiz_total ?? ''), 10);
  const hasQuizShare =
    Number.isFinite(qCorrect) &&
    Number.isFinite(qTotal) &&
    qTotal >= 1 &&
    qTotal <= 25 &&
    qCorrect >= 0 &&
    qCorrect <= qTotal;
  const quizOgImage = hasQuizShare
    ? `/api/og/tool-card?tool=preflop-quiz&pos=${encodeURIComponent(rawPos)}&correct=${qCorrect}&total=${qTotal}`
    : null;

  setPublicSeoHtmlCache(res);
  return {
    props: {
      initialPosition: rawPos,
      canonicalPath: `/tools/preflop-ranges/${rawPos.toLowerCase()}`,
      markdownPath: `/tools/preflop-ranges/${rawPos.toLowerCase()}.md`,
      quizOgImage,
    },
  };
}

export default function PositionalPreflopRangeMatrixPage({
  initialPosition = 'UTG',
  canonicalPath = '/tools/preflop-ranges/utg',
  markdownPath = '/tools/preflop-ranges/utg.md',
  quizOgImage = null,
}) {
  const pos = VALID_POSITIONS.has(String(initialPosition || '').toUpperCase())
    ? String(initialPosition).toUpperCase()
    : 'UTG';
  const [viewMode, setViewMode] = useState('chart');
  const [shareCopied, setShareCopied] = useState(false);
  const quickPrompts = useMemo(() => buildQuickQuizPrompts(pos), [pos]);
  const [activeQuizHand, setActiveQuizHand] = useState(() => quickPrompts[0] || 'A5s');
  const [lastResult, setLastResult] = useState(null);
  const [answeredMap, setAnsweredMap] = useState({});
  const [score, setScore] = useState({ correct: 0, total: 0 });

  useEffect(() => {
    setActiveQuizHand(quickPrompts[0] || 'A5s');
    setLastResult(null);
    setAnsweredMap({});
    setScore({ correct: 0, total: 0 });
  }, [pos, quickPrompts]);

  const quizMatrix = useMemo(() => {
    const grid = [];
    for (let r = 0; r < 13; r += 1) {
      const row = [];
      for (let c = 0; c < 13; c += 1) {
        const hand = r === c ? `${RANKS[r]}${RANKS[c]}` : r < c ? `${RANKS[r]}${RANKS[c]}s` : `${RANKS[c]}${RANKS[r]}o`;
        row.push(hand);
      }
      grid.push(row);
    }
    return grid;
  }, []);

  const handleSelectQuizHand = (hand) => {
    setActiveQuizHand(hand);
    setLastResult(answeredMap[hand] || null);
  };

  const handleQuizDecision = (choice) => {
    if (!activeQuizHand) return;
    const evaluation = evaluatePreflopQuizAnswer(pos, activeQuizHand, choice);
    setLastResult(evaluation);
    setAnsweredMap((prev) => ({ ...prev, [activeQuizHand]: evaluation }));
    setScore((prev) => ({
      correct: prev.correct + (evaluation.isCorrect ? 1 : 0),
      total: prev.total + 1,
    }));

    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(
          new CustomEvent('sp:seo-tool-engaged', {
            detail: { tool: 'preflop-range-quiz', position: pos, hand: activeQuizHand },
          }),
        );
      }
    } catch (_) {
      /* non-blocking */
    }

    trackSeoFunnelEvent('seo_mini_gto_drill_answered', {
      position: pos,
      hand: activeQuizHand,
    });
  };

  const handleSaveQuizCta = () => {
    persistPreflopQuizSpot({
      position: pos,
      correct: score.correct,
      total: score.total,
      canonicalPath,
    });
    trackSeoFunnelEvent('seo_mini_gto_drill_cta_click', {
      position: pos,
      score: score.correct,
      total: score.total,
    });
    if (hasStoredAuthSession()) {
      import('../../../src/components/seo/SmarterUnlockedWelcomeBanner')
        .then((mod) => {
          if (typeof mod?.syncGuestSavedSpotsToCloud === 'function') {
            return mod.syncGuestSavedSpotsToCloud();
          }
          return false;
        })
        .catch(() => {});
      if (typeof window !== 'undefined' && window.location) {
        window.location.assign('/hub/training');
      }
      return;
    }
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(
          new CustomEvent('sp:peak-utility-pwa', {
            detail: { unlockKey: 'solver-matrix' },
          }),
        );
      }
    } catch (_) {
      /* non-blocking */
    }
    openQuickSignup({
      unlockKey: 'solver-matrix',
      eyebrow: 'Free GTO Training Account',
      title: 'Save Your GTO Quiz Score & Play 107 Games Free',
      subtitle: `You Scored ${score.correct}/${score.total} On ${pos} 100BB Preflop Spots. Create Your Free Account In 10 Seconds To Track Streaks And Claim 500 Free Diamonds On Phone Verify.`,
      source: 'preflop-range-quiz',
      redirectPath: canonicalPath,
      benefits: [
        '100% Free Forever - Zero Credit Card Required',
        'Play 107 Interactive GTO Training Games & Track Accuracy',
        '500 Free Diamonds On Phone Verify, Or $1 VIP With 500 Diamonds + 25 Chips',
      ],
    });
  };

  return (
    <PreflopRangeMatrixHub
      initialPosition={pos}
      canonicalPath={canonicalPath}
      markdownPath={markdownPath}
      ogImageOverride={quizOgImage}
      unlockGateSlot={
        <>
          <section
            aria-label="Preflop Range Interactive Mode"
            className={'sd-panel ' + styles.quiz}
          >
            <div
              data-testid="preflop-quiz-toggle"
              className={styles.quizHead}
            >
              <div className={styles.quizIntro}>
                <div className={styles.quizEyebrow}>
                  Interactive 100BB Range Trainer
                </div>
                <div className={styles.quizLine}>
                  Test Your {pos} Opening Decisions Against Real 100BB Frequencies
                </div>
              </div>

              <div className={styles.quizModes}>
                <button
                  type="button"
                  data-testid="preflop-mode-chart"
                  aria-pressed={viewMode === 'chart'}
                  onClick={() => setViewMode('chart')}
                  className="sd-button"
                >
                  Chart View
                </button>
                <button
                  type="button"
                  data-testid="preflop-mode-quiz"
                  aria-pressed={viewMode === 'quiz'}
                  onClick={() => setViewMode('quiz')}
                  className="sd-button"
                >
                  Quiz Yourself (Tap Any Hand)
                </button>
              </div>
            </div>

            {viewMode === 'quiz' && (
              <div
                data-testid="preflop-quiz-panel"
                className={styles.quizPanel}
              >
                <div className={styles.quizStatus}>
                  <div className={styles.quizSpot}>
                    Active Spot: {pos} 100BB 6-Max | Selected Hand:{' '}
                    <span className={styles.quizHand}>{activeQuizHand}</span>
                  </div>
                  <div
                    data-testid="preflop-quiz-score"
                    className={styles.quizScore}
                  >
                    {score.correct}/{score.total} Correct
                  </div>
                </div>

                {/* Quick Hand Prompts */}
                <div
                  data-testid="preflop-quiz-prompts"
                  className={styles.quizPrompts}
                >
                  <span className={styles.quizPromptLabel}>
                    Quick Hand Prompts:
                  </span>
                  {quickPrompts.map((promptHand) => {
                    const isActive = activeQuizHand === promptHand;
                    return (
                      <button
                        key={promptHand}
                        type="button"
                        data-testid={`preflop-quiz-prompt-${promptHand}`}
                        onClick={() => handleSelectQuizHand(promptHand)}
                        aria-pressed={isActive}
                        className="sd-button"
                      >
                        {promptHand}
                      </button>
                    );
                  })}
                </div>

                {/* Action Buttons: Open Raise Vs Fold */}
                <div className={styles.quizActions}>
                  <button
                    type="button"
                    data-testid="preflop-quiz-open-btn"
                    onClick={() => handleQuizDecision('open')}
                    className="sd-button sd-primary"
                  >
                    Open Raise
                  </button>
                  <button
                    type="button"
                    data-testid="preflop-quiz-fold-btn"
                    onClick={() => handleQuizDecision('fold')}
                    className="sd-button"
                  >
                    Fold
                  </button>
                </div>

                {/* Instant Solver Frequency Feedback: green and red mark a
                    graded answer (right or wrong), the one place they belong. */}
                {lastResult && (
                  <div
                    data-testid="preflop-quiz-feedback"
                    role="status"
                    className={styles.quizFeedback + ' ' + (lastResult.isCorrect ? styles.isRight : styles.isWrong)}
                  >
                    <strong className={styles.quizVerdict}>
                      {lastResult.isCorrect ? 'Correct:' : 'Review Spot:'}
                    </strong>
                    <span>{lastResult.verdict}</span>
                    {' | '}
                    <span>{lastResult.feedback}</span>
                  </div>
                )}

                {/* Peak-Dopamine 1-Tap Save + Viral Scorecard Share CTA After 2+ Quiz Answers */}
                {score.total >= 2 && (
                  <div className={styles.quizCtas}>
                    <button
                      type="button"
                      data-testid="preflop-quiz-save-cta"
                      onClick={handleSaveQuizCta}
                      className="sd-button sd-primary"
                    >
                      Save Your GTO Quiz Score &amp; Play 107 Games Free
                    </button>
                    <button
                      type="button"
                      data-testid="preflop-quiz-share-btn"
                      data-state={shareCopied ? 'done' : undefined}
                      onClick={async () => {
                        const refCode = readStoredReferralCode();
                        const pct = Math.round((score.correct / Math.max(1, score.total)) * 100);
                        const shareUrl = buildCanonicalShareUrl(
                          canonicalPath,
                          { quiz_correct: score.correct, quiz_total: score.total },
                          refCode,
                        );
                        await shareOrCopyCard({
                          url: shareUrl,
                          title: `${pos} 100BB Preflop GTO Quiz: ${score.correct}/${score.total} (${pct}%) - Smarter.Poker`,
                          text: `I Scored ${score.correct}/${score.total} (${pct}%) On The ${pos} 100BB GTO Preflop Quiz. Can You Beat My Score Free?`,
                        });
                        trackSeoFunnelEvent('seo_mini_gto_drill_share', {
                          position: pos,
                          correct: score.correct,
                          total: score.total,
                          has_ref: Boolean(refCode),
                        });
                        if (refCode) {
                          trackSeoFunnelEvent('seo_member_referral_link_copied', {
                            source: 'preflop-quiz-share',
                            position: pos,
                          });
                        }
                        setShareCopied(true);
                        setTimeout(() => setShareCopied(false), 2600);
                      }}
                      className={'sd-button ' + styles.quizShare}
                    >
                      {shareCopied ? 'Quiz Scorecard Link Copied' : `Share My ${pos} Quiz Scorecard (${score.correct}/${score.total})`}
                    </button>
                  </div>
                )}

                {/* Blind 13x13 Tap-Any-Hand Matrix */}
                <div className={styles.quizMatrixLabel}>
                  Tap Any Cell In The 13x13 Matrix To Quiz That Hand:
                </div>
                <div
                  data-testid="preflop-quiz-matrix"
                  className="sd-hand-grid-frame"
                >
                  <div className="sd-hand-grid">
                    {quizMatrix.map((row) =>
                      row.map((hand) => {
                        const graded = answeredMap[hand];
                        const isSelected = activeQuizHand === hand;
                        let tone = '';
                        if (graded) tone = graded.isCorrect ? styles.gradedRight : styles.gradedWrong;
                        if (isSelected) tone = 'is-active ' + styles.selected;
                        return (
                          <button
                            key={hand}
                            type="button"
                            data-testid={`preflop-quiz-cell-${hand}`}
                            onClick={() => handleSelectQuizHand(hand)}
                            aria-label={`Quiz Hand ${hand}`}
                            aria-pressed={isSelected}
                            className={'sd-hand-cell ' + styles.cell + (tone ? ' ' + tone : '')}
                          >
                            <span className="sd-hand-label">{hand}</span>
                          </button>
                        );
                      }),
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          <SmarterScheduleAlertBar
            variant="tool"
            label="Position Preflop Ranges"
            redirectPath="/tools/preflop-ranges"
          />
          <SmarterAccountUnlockGate
            variant="solver-matrix"
            context={`tools-preflop-ranges-${pos.toLowerCase()}`}
            redirectPath={canonicalPath}
          />
          <CitationBacklinkBox
            title={`${pos} GTO Preflop Opening Range`}
            canonicalUrl={`https://smarter.poker${canonicalPath}`}
          />
        </>
      }
    />
  );
}
