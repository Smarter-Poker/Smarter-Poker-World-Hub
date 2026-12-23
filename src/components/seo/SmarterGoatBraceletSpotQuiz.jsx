import React, { useState } from 'react';
import { openQuickSignup } from './SmarterQuickSignupSheet';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

const OPTIONS = [
  {
    id: 'fold',
    label: 'Fold A-J Suited',
    verdict: 'Too Tight (-1.8 BB EV Loss)',
    explanation: 'Against A Polarized Button Shove With 18 BB Effective And Big Blind Ante In Play, AJs Crushes The Calling Threshold And Yields Positive Chip EV.',
  },
  {
    id: 'call',
    label: 'Call Off 18 BB',
    verdict: 'Solver Approved (+2.4 BB EV)',
    explanation: 'Correct. Championship Final-Table Solvers Call AJs Pure Here Because You Dominate Ax Shoves, Flip Ahead Against Most Pairs, And Realize High Equity.',
  },
  {
    id: 'wait',
    label: 'Fold And Wait For Pay Jump',
    verdict: 'ICM Leak (-1.1 BB EV Loss)',
    explanation: 'Even With Moderate ICM Pressure, Folding AJs To A Wide Button Jam Surrenders Too Much Tournament Equity And Lets The Table Run Over Your Stack.',
  },
];

export default function SmarterGoatBraceletSpotQuiz({ context = 'best-players-quiz' }) {
  const [selected, setSelected] = useState(null);
  const [shareCopied, setShareCopied] = useState(false);
  const chosen = OPTIONS.find((o) => o.id === selected) || null;

  const handleShareResult = async () => {
    const score = selected === 'call' ? 96 : 64;
    const shareText = `I Scored ${score}/100 On The Smarter.Poker 18 BB Championship Bracelet Spot (${chosen?.verdict || 'GTO Quiz'}). Can You Beat My Line? https://smarter.poker/learn/best-poker-players-of-all-time`;
    trackSeoFunnelEvent('seo_goat_quiz_share_click', { context, choice: selected || 'none', score });
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Smarter.Poker Championship Poker IQ Spot',
          text: shareText,
          url: 'https://smarter.poker/learn/best-poker-players-of-all-time',
        });
        return;
      } catch (_) {
        /* fall through to clipboard */
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareText);
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 3000);
      } catch (_) {
        /* non-fatal */
      }
    }
  };

  const smsShareHref = `sms:&body=${encodeURIComponent(
    `Can You Solve This 18 BB Championship Bracelet Poker Spot? Try It Free On Smarter.Poker: https://smarter.poker/learn/best-poker-players-of-all-time`,
  )}`;

  const handlePick = (optionId) => {
    setSelected(optionId);
    trackSeoFunnelEvent('seo_mini_gto_drill_answered', {
      context,
      choice: optionId,
      correct: optionId === 'call',
    });
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('sp:seo-tool-engaged', { detail: { source: context } }));
      } catch (_) {
        /* ignore */
      }
    }
  };

  const handleUnlock = () => {
    trackSeoFunnelEvent('seo_mini_gto_drill_cta_click', { context, choice: selected || 'none' });
    openQuickSignup({
      unlockKey: 'goat-spot-iq',
      eyebrow: 'Free Poker IQ & Academy',
      title: 'Save Your Poker IQ Score & Unlock 100 Free Lessons',
      subtitle: 'Train Championship Spots In The Free 6-Max Felt Lab And Track Your GTO Accuracy With One Free Account.',
      benefits: ['100% Free Forever', '100 Interactive Lessons', 'Playable 6-Max Felt Lab'],
      redirectPath: '/hub/poker-academy',
      source: context,
    });
  };

  return (
    <section
      aria-label="Championship Bracelet Spot Quiz"
      data-testid="goat-bracelet-spot-quiz"
      style={{
        background: '#0A1628',
        border: '1px solid rgba(56, 189, 248, 0.35)',
        padding: '20px 22px',
        margin: '20px 0 24px',
      }}
    >
      <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
        30-Second Interactive Championship Spot
      </div>
      <h2 style={{ margin: '0 0 8px', fontSize: 21, fontWeight: 900, color: '#F8FAFC' }}>
        Can You Play Like The GOATs? Solve This 18 BB Final-Table Spot
      </h2>
      <p style={{ margin: '0 0 14px', fontSize: 14.5, lineHeight: 1.55, color: '#CBD5E1' }}>
        Six Players Left For The Bracelet. Button (24 BB) Moves All-In. You Are In The Big Blind With 18 BB Holding A♠ J♠. What Is The Solver-Approved Play?
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {OPTIONS.map((opt) => {
          const isPicked = selected === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handlePick(opt.id)}
              style={{
                padding: '10px 14px',
                fontSize: 13.5,
                fontWeight: 800,
                cursor: 'pointer',
                background: isPicked ? '#00D4FF' : '#0F1F38',
                color: isPicked ? '#06101F' : '#F8FAFC',
                border: '1px solid rgba(56, 189, 248, 0.45)',
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {chosen ? (
        <div
          style={{
            marginTop: 14,
            padding: '14px 16px',
            background: '#06101F',
            border: '1px solid rgba(52, 211, 153, 0.4)',
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 900, color: chosen.id === 'call' ? '#34D399' : '#38BDF8', marginBottom: 6 }}>
            {chosen.verdict}
          </div>
          <p style={{ margin: '0 0 12px', fontSize: 13.5, lineHeight: 1.55, color: '#E2E8F0' }}>
            {chosen.explanation}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <button
              type="button"
              onClick={handleUnlock}
              data-testid="goat-quiz-signup-cta"
              style={{
                padding: '10px 16px',
                fontSize: 13.5,
                fontWeight: 900,
                cursor: 'pointer',
                background: '#00D4FF',
                color: '#06101F',
                border: 'none',
              }}
            >
              Save Your Score & Unlock Free Poker Academy
            </button>
            <button
              type="button"
              onClick={handleShareResult}
              data-testid="goat-quiz-share-cta"
              style={{
                padding: '10px 14px',
                fontSize: 13,
                fontWeight: 800,
                cursor: 'pointer',
                background: '#0F1F38',
                color: '#7DD3FC',
                border: '1px solid rgba(56, 189, 248, 0.45)',
              }}
            >
              {shareCopied ? 'Score Copied To Clipboard' : 'Share My Result'}
            </button>
            <a
              href={smsShareHref}
              data-testid="goat-quiz-sms-group-cta"
              style={{
                padding: '10px 14px',
                fontSize: 13,
                fontWeight: 800,
                textDecoration: 'none',
                background: '#0F1F38',
                color: '#E2E8F0',
                border: '1px solid rgba(148, 163, 184, 0.4)',
              }}
            >
              Text My Poker Group
            </a>
          </div>
        </div>
      ) : null}
    </section>
  );
}
