/**
 * PUBLIC PROOF-OF-MATH METHODOLOGY & BOARD-TEXTURE COMPARISON EXPLORER
 * -----------------------------------------------------------------------------
 * Transparently documents how Smarter.Poker Training Games verifies every
 * reviewed question, separates PioSOLVER 3.8.0 fixed-flop solutions from exact
 * math drills and mental-game modules, and lets players compare verified flop
 * texture families side by side.
 */

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck, Layers, Scale } from 'lucide-react';
import SEOHead from '../../../src/components/seo/SEOHead';
import { authedFetch } from '../../../src/lib/authUtils';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import TRAINING_LIBRARY from '../../../src/data/TRAINING_LIBRARY';
import { APPROVED_TRAINING_QUESTION_REVIEWS } from '../../../src/lib/training/approvedQuestionReviews.mjs';
import {
  GTO_TRUTH_CLASSIFICATIONS,
  trainingTruthClassificationForGame,
} from '../../../src/lib/training/trainingReviewCoverage.mjs';

const BOARD_TEXTURE_PROFILES = Object.freeze([
  {
    id: 'dry_high',
    label: 'Dry High-Card (A-7-2 Rainbow)',
    rangeEdge: 'IP Preflop Raiser Advantage',
    cbetProfile: 'High-Frequency Small Sizing (25% To 33% Pot)',
    keyConcept: 'Strong range advantage and low draw density allow frequent small continuation bets with both thin value and backdoor bluffs.',
    recommendedGameId: 'cash-002',
    recommendedGameLabel: 'Practice In C-Bet Academy',
  },
  {
    id: 'paired_low',
    label: 'Paired Low Board (8-8-3 Two-Tone)',
    rangeEdge: 'IP Overpair Density Advantage',
    cbetProfile: 'Polarized Mix Between Check And Small Bet',
    keyConcept: 'Trips are rare for both ranges, so IP leverages overpair advantage while protecting check-backs with medium showdown value.',
    recommendedGameId: 'cash-021',
    recommendedGameLabel: 'Practice In Mixed Strategies',
  },
  {
    id: 'coordinated_wet',
    label: 'Coordinated Wet Board (J-T-8 Two-Tone)',
    rangeEdge: 'Closer Equity And Strong OOP Nut Density',
    cbetProfile: 'Lower C-Bet Frequency With Larger Polarized Sizing',
    keyConcept: 'Defender connects heavily with straights and two-pair combos; aggressor checks medium pairs often and sizes up with nutted draws and sets.',
    recommendedGameId: 'cash-022',
    recommendedGameLabel: 'Practice In Texture Reading',
  },
  {
    id: 'suit_blocker',
    label: 'Suited Blocker Sensitivity (K-9-4 Two-Tone)',
    rangeEdge: 'Card Removal Drives Check Vs Bet Frequency',
    cbetProfile: 'Identical Hand Class Splits Sharply By Suit',
    keyConcept: 'Holding a backdoor flush draw or blocking opponent continuing combos shifts equilibrium check frequency by 48+ percentage points on identical ranks.',
    recommendedGameId: 'adv-002',
    recommendedGameLabel: 'Practice In Suit & Blocker Lab',
  },
]);

export function getStaticProps() {
  const countsByCode = {};
  const gamesByCode = {};
  const approvedByGame = {};
  const ledgerRows = Array.isArray(APPROVED_TRAINING_QUESTION_REVIEWS)
    ? APPROVED_TRAINING_QUESTION_REVIEWS
    : (Array.isArray(APPROVED_TRAINING_QUESTION_REVIEWS?.reviews) ? APPROVED_TRAINING_QUESTION_REVIEWS.reviews : []);
  for (const row of ledgerRows) {
    if (!row || row.status !== 'approved') continue;
    approvedByGame[row.gameId] = (approvedByGame[row.gameId] || 0) + 1;
  }

  for (const game of TRAINING_LIBRARY) {
    const cls = trainingTruthClassificationForGame(game.id);
    const code = cls.code;
    gamesByCode[code] = (gamesByCode[code] || 0) + 1;
    countsByCode[code] = (countsByCode[code] || 0) + (approvedByGame[game.id] || 0);
  }

  return {
    props: {
      totalGames: TRAINING_LIBRARY.length,
      totalApproved: Object.values(approvedByGame).reduce((s, n) => s + n, 0),
      breakdown: Object.values(GTO_TRUTH_CLASSIFICATIONS)
        .filter((item) => item.code !== 'UNVERIFIED')
        .map((item) => ({
          code: item.code,
          label: item.label,
          description: item.summary || item.description || '',
          games: gamesByCode[item.code] || 0,
          questions: countsByCode[item.code] || 0,
        })),
    },
  };
}

export default function TrainingMethodologyPage({ totalGames = 107, totalApproved = 3297, breakdown = [] }) {
  const [leftId, setLeftId] = useState('dry_high');
  const [rightId, setRightId] = useState('coordinated_wet');
  const [liveHealth, setLiveHealth] = useState(null);
  const [loading, setLoading] = useState(false);
  const [healthError, setHealthError] = useState(null);

  const checkLiveHealth = async () => {
    setLoading(true);
    setHealthError(null);
    try {
      const res = await authedFetch('/api/training/health');
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error('Live Training Health Check Failed');
      setLiveHealth(data);
    } catch (err) {
      setHealthError(err?.message || 'Unable To Reach Live Training Health');
    } finally {
      setLoading(false);
    }
  };

  const leftProfile = BOARD_TEXTURE_PROFILES.find((p) => p.id === leftId) || BOARD_TEXTURE_PROFILES[0];
  const rightProfile = BOARD_TEXTURE_PROFILES.find((p) => p.id === rightId) || BOARD_TEXTURE_PROFILES[2];

  return (
    <>
      <SEOHead
        title="Training Proof Of Math & Methodology"
        description="How Smarter.Poker verifies every Training Game question with PioSOLVER 3.8.0 convergence ceilings, individual editorial approval, and active-table RTA protection."
        canonical="/hub/training/methodology"
      />
      <div style={{ minHeight: '100vh', background: '#040d18', color: '#e6f1ff', padding: '20px 16px 64px' }}>
        <main style={{ maxWidth: 960, margin: '0 auto', display: 'grid', gap: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/hub/training" className="sd-button" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <ArrowLeft size={16} aria-hidden="true" /> Back To Training Games
            </Link>
            <Link href="/hub/training/session-dashboard" className="sd-button">
              Open Session Dashboard
            </Link>
          </div>

          <section
            className="sd-panel"
            data-training-methodology-hero="true"
            style={{ padding: 20, borderRadius: 14, border: '1px solid rgba(134, 218, 255, 0.25)', background: 'rgba(8, 22, 38, 0.92)' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#86daff', fontWeight: 800, fontSize: 13, marginBottom: 8 }}>
              <ShieldCheck size={18} aria-hidden="true" />
              <span>MATHEMATICAL INTEGRITY STANDARD</span>
            </div>
            <h1 style={{ margin: '0 0 8px', fontSize: 28, fontWeight: 800, color: '#f4fbff' }}>
              Proof Of Math &amp; Content Verification
            </h1>
            <p style={{ margin: 0, color: '#bfd4e6', lineHeight: 1.55, fontSize: 15 }}>
              Every Question Served In Smarter.Poker Training Games ({totalGames} Playable Games, {totalApproved} Individually Reviewed Records) Carries An Explicit Content Basis Label. Solver-Backed Spots Are Never Fabricated, Legacy Unverified Rows Remain Quarantined, And Active Club Arena Players Are Blocked From Real-Time Assistance Via Server-Enforced RTA Checks.
            </p>
            <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="sd-button"
                disabled={loading}
                onClick={checkLiveHealth}
              >
                {loading ? 'Loading Live Health...' : 'Check Live Catalog Health'}
              </button>
              {healthError && (
                <>
                  <span role="alert" style={{ color: '#ff6674', fontSize: 13, fontWeight: 700 }}>
                    {healthError}
                  </span>
                  <button type="button" className="sd-button" onClick={checkLiveHealth}>
                    Retry
                  </button>
                </>
              )}
              {liveHealth && !healthError && (
                <span style={{ color: '#6ee7b7', fontSize: 13, fontWeight: 700 }}>
                  Live Status: {String(liveHealth.status || 'ok').toUpperCase()} · {countLabel(liveHealth.slo?.catalogGames ?? totalGames, 'Catalog Game')}
                </span>
              )}
            </div>
          </section>

          <section
            className="sd-panel"
            data-training-truth-breakdown="true"
            style={{ padding: 20, borderRadius: 14, border: '1px solid rgba(134, 218, 255, 0.2)', background: 'rgba(8, 22, 38, 0.88)' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#86daff', fontWeight: 800, fontSize: 13, marginBottom: 10 }}>
              <Scale size={17} aria-hidden="true" />
              <span>FOUR CONTENT BASIS CLASSIFICATIONS</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
              {breakdown.map((item) => (
                <div
                  key={item.code}
                  data-truth-code={item.code}
                  style={{ padding: 14, borderRadius: 10, border: '1px solid rgba(134, 218, 255, 0.22)', background: 'rgba(5, 15, 28, 0.85)' }}
                >
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#86daff', marginBottom: 4 }}>{item.label}</div>
                  <div style={{ fontSize: 20, fontWeight: 900, color: '#f4fbff', marginBottom: 6 }}>
                    {countLabel(item.games, 'Game')} · {item.questions} Reviewed
                  </div>
                  <p style={{ margin: 0, fontSize: 13, color: '#bfd4e6', lineHeight: 1.45 }}>{item.description}</p>
                </div>
              ))}
            </div>
          </section>

          <section
            className="sd-panel"
            data-training-board-texture-explorer="true"
            style={{ padding: 20, borderRadius: 14, border: '1px solid rgba(134, 218, 255, 0.2)', background: 'rgba(8, 22, 38, 0.88)' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#6ee7b7', fontWeight: 800, fontSize: 13, marginBottom: 8 }}>
              <Layers size={17} aria-hidden="true" />
              <span>SIDE-BY-SIDE BOARD-TEXTURE COMPARISON EXPLORER</span>
            </div>
            <p style={{ margin: '0 0 14px', fontSize: 14, color: '#bfd4e6' }}>
              Compare How Verified 6-Max 80 BB Fixed-Flop Textures (PioSOLVER 3.8.0, 0.5% Root-Pot Exploitability Ceiling) Shift Continuation-Betting Frequency, Sizing, And Suit Sensitivity.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
              {[
                { side: 'left', value: leftId, onChange: setLeftId, profile: leftProfile },
                { side: 'right', value: rightId, onChange: setRightId, profile: rightProfile },
              ].map(({ side, value, onChange, profile }) => (
                <div
                  key={side}
                  data-texture-compare-card={side}
                  style={{ padding: 14, borderRadius: 10, border: '1px solid rgba(134, 218, 255, 0.25)', background: 'rgba(4, 14, 26, 0.9)', display: 'grid', gap: 8 }}
                >
                  <select
                    aria-label={side === 'left' ? 'First Board Texture' : 'Second Board Texture'}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    style={{ minHeight: 38, padding: '6px 10px', borderRadius: 8, background: '#07182b', color: '#f4fbff', border: '1px solid rgba(134, 218, 255, 0.35)', fontWeight: 700 }}
                  >
                    {BOARD_TEXTURE_PROFILES.map((opt) => (
                      <option key={opt.id} value={opt.id}>{opt.label}</option>
                    ))}
                  </select>
                  <div style={{ fontSize: 13, color: '#86daff', fontWeight: 700 }}>Range Edge: {profile.rangeEdge}</div>
                  <div style={{ fontSize: 13, color: '#6ee7b7', fontWeight: 700 }}>C-Bet Profile: {profile.cbetProfile}</div>
                  <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1', lineHeight: 1.5 }}>{profile.keyConcept}</p>
                  <Link href={`/hub/training/drills/${profile.recommendedGameId}`} className="sd-button" style={{ justifySelf: 'start', marginTop: 4 }}>
                    {profile.recommendedGameLabel}
                  </Link>
                </div>
              ))}
            </div>
          </section>

          <section
            className="sd-panel"
            style={{ padding: 18, borderRadius: 14, border: '1px solid rgba(134, 218, 255, 0.18)', background: 'rgba(8, 22, 38, 0.85)' }}
          >
            <h2 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800, color: '#f4fbff' }}>
              Grading Fairness, Uncertainty &amp; Anti-RTA Rules
            </h2>
            <ul style={{ margin: 0, paddingLeft: 20, color: '#bfd4e6', lineHeight: 1.6, fontSize: 14 }}>
              <li>Mixed-Strategy Solver Actions At Or Above 5% Unrounded Equilibrium Frequency Are Credited As Valid Mix And Never Penalized As Blunders.</li>
              <li>EV Loss Is Displayed Only When Backed By Sealed Per-Action Solver Evidence; Unmeasured Drills Never Fabricate BB Loss Numbers.</li>
              <li>Optional Confidence Calibration Uses The Proper Brier Scoring Rule To Expose Overconfident Leaks Honestly.</li>
              <li>Poker Involves Variance And Bankroll Risk; Training Teaches Mathematically Sound Decision-Making And Never Promises Guaranteed Profit.</li>
              <li>Active Club Arena Table Seats Automatically Trigger HTTP 423 RTA Protection On Live Solver Lookup Endpoints.</li>
            </ul>
          </section>
        </main>
      </div>
    </>
  );
}
