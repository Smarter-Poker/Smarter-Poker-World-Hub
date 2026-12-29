/**
 * ZERO-TO-HERO POKER ACADEMY - THE FELT LAB (1:1 CLUB ARENA PRACTICE TABLE)
 * ===========================================================================
 * Route: /hub/training/academy/felt-lab
 *
 * Playable 6-Max NLHE beginner-to-winning practice table against 4 named AI
 * archetypes with Phase 1-5 progressive Training Wheels overlays, Tier 6
 * Endless Arena procedural 6-Max mode, server-persisted mastery strip,
 * Pocket Cheat Sheet, and 120-Term Lingo Vault.
 * ===========================================================================
 */

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { FOUNDATION_DRILLS } from '../../../../src/lib/academy/foundationPractice.mjs';
import { FIRST_TABLE_HOME, firstTableLessonHref } from '../../../../src/lib/academy/firstTablePath.mjs';
import { useRouter } from 'next/router';
import styles from '../../../../src/components/training/academy/AcademyActivities.module.css';
import AcademyShellHeader from '../../../../src/components/training/academy/AcademyShellHeader';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../src/components/ui/HubPageShell';
import { authedFetch, getAccessToken } from '../../../../src/lib/authUtils';
import { ACADEMY_PROVENANCE } from '../../../../src/content/academy/curriculum';
import { useClubArenaTableTheme } from '../../../../src/lib/academy/useClubArenaTableTheme';
import {
  ARENA_BACKGROUND_SIZE,
  ARENA_BACKGROUND_REPEAT,
  ARENA_BACKDROP_COLOR,
} from '../../../../src/lib/clubArenaTheme';
import LabDispatcher from '../../../../src/components/training/academy/labs/LabDispatcher';
import { phaseTableHandoff } from '../../../../src/lib/academy/phaseTableHandoff.mjs';

const RiverDecisionLab = dynamic(() => import('../../../../src/components/training/academy/labs/RiverDecisionLab'), { ssr: false });

const FeltLabChampionRun = dynamic(() => import('../../../../src/components/training/academy/labs/FeltLabChampionRun'), { ssr: false });

const FoundationPractice = dynamic(() => import('../../../../src/components/training/academy/labs/AcademyFoundationPractice'));

const CheatSheetDrawer = typeof window === 'undefined' ? () => null : dynamic(
  () => import('../../../../src/components/training/academy/CheatSheetDrawer'),
  { ssr: false }
);
const AcademySpotReport = dynamic(
  () => import('../../../../src/components/training/academy/AcademySpotReport'),
  { ssr: false }
);

// The static page wrapper matches PageTransition disableInitialAnimation
// without shipping unused framer-motion JS in the Felt Lab bundle.
const STATIC_PAGE_STYLE = { width: '100%', minHeight: '100dvh' };

const LingoEncyclopediaModal = dynamic(
  () => import('../../../../src/components/training/academy/LingoEncyclopediaModal'),
  { ssr: false }
);

export default function FeltLabPage({ feltLabJsonLd = [], feltLabOgImage = '/cards/poker-academy.webp' }) {
  const router = useRouter();
  const arenaTheme = useClubArenaTableTheme('NLH');
  const guided = typeof router.query.drill === 'string' && Object.hasOwn(FOUNDATION_DRILLS, router.query.drill);
  const freePractice = router.query.mode === 'free';
  const decisionLab = router.query.mode === 'decision';
  const championRun = router.query.mode === 'champion';
  const initialTier = freePractice ? 6 : Math.min(6, Math.max(1, Math.trunc(Number(router.query.tier)) || 1));
  // Deep links: ?pack=<nine-max|multiway|plo|bubble|live-rules> opens a practice pack and
  // ?spot=<lessonId> opens the pack hand that matches a lesson. The table
  // validates both and keeps Guided Hands for anything it does not recognize.
  const packId = typeof router.query.pack === 'string' ? router.query.pack : null;
  const spotId = typeof router.query.spot === 'string' ? router.query.spot : null;
  // ?session=phase-<1-4> opens the end-of-phase 20-hand practice session offered
  // after a passed phase exam. Phase 5 ends with the Club Arena graduation hand-off.
  const sessionHandoff = typeof router.query.session === 'string' ? phaseTableHandoff(router.query.session) : null;
  const sessionId = sessionHandoff?.kind === 'practice' ? `phase-${sessionHandoff.phase}` : null;
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [lingoOpen, setLingoOpen] = useState(false);
  const [clearedTiers, setClearedTiers] = useState([]);
  const [isChampion, setIsChampion] = useState(false);
  const [masteryStatus, setMasteryStatus] = useState('loading');

  const loadMastery = useCallback(() => {
    if (!getAccessToken()) {
      setMasteryStatus('guest');
      return;
    }
    setMasteryStatus('loading');
    authedFetch('/api/training/academy/progress')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.success) {
          setMasteryStatus('error');
          return;
        }
        setMasteryStatus('ready');
        setClearedTiers(
          Array.isArray(data.labSummary?.feltLabTiersCleared)
            ? data.labSummary.feltLabTiersCleared
            : []
        );
        setIsChampion(Boolean(data.labSummary?.feltLabChampion));
      })
      .catch(() => setMasteryStatus('error'));
  }, []);

  useEffect(() => {
    loadMastery();
  }, [loadMastery]);

  return (
    <div style={STATIC_PAGE_STYLE}>
      <SEOHead
        title="The Felt Lab: Free 6-Max Practice Table"
        description="Play Free 6-Max Texas Hold’em Hands In Smarter.Poker Felt Lab: Step-By-Step Coaching Overlays, 4 AI Archetypes, 6 Skill Tiers & 5 Practice Packs."
        canonical="/hub/training/academy/felt-lab"
        ogImage={feltLabOgImage}
        jsonLd={feltLabJsonLd}
      />

      <div
        style={{
          minHeight: '100vh',
          background: arenaTheme?.backgroundLayers || ARENA_BACKDROP_COLOR,
          backgroundColor: ARENA_BACKDROP_COLOR,
          backgroundSize: ARENA_BACKGROUND_SIZE,
          backgroundRepeat: ARENA_BACKGROUND_REPEAT,
        }}
      >
        <HubPageShell className="training" maxWidth={1180} header={<UniversalHeader />}>
          <main
            id="main"
            data-training-authority={ACADEMY_PROVENANCE.authority}
            className={`smarterdesign ${styles.page}`}
            style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
          >
            <AcademyShellHeader activeTab="practice"
              pageTitle="Practice Table"
              helpContent={<><p>Look At Your Two Private Cards. When It Is Your Turn, Choose An Action Below The Table. After Each Choice, The Coach Explains What Happened. Every Chip Here Is For Practice.</p><AcademySpotReport label="Practice Table" includeLab /></>}
            />
            {guided ? <FoundationPractice /> : decisionLab ? <RiverDecisionLab /> : <>
              <div className={styles.practiceEntries}>
                {freePractice && <p><strong>Free Practice</strong> · Play At Your Own Pace With Practice Chips.</p>}
                {sessionId && (
                  <p data-phase-practice-intro={sessionId}>
                    <strong>{`Phase ${sessionHandoff.phase} Practice Session`}</strong>
                    {' · '}Play 20 Practice Hands With Play Credits Against Practice Opponents. No Buy-In Necessary. A Review Of Every Decision Follows The Last Hand.
                  </p>
                )}
                {championRun ? (
                  <Link className="sd-button" href="/hub/training/academy/felt-lab">Back To The Practice Table</Link>
                ) : (
                  <Link className="sd-button" data-felt-champion-entry href={{ pathname: '/hub/training/academy/felt-lab', query: { mode: 'champion' } }}>
                    Champion Run: Earn The Felt Lab Champion Badge
                  </Link>
                )}
                {!championRun && !sessionId && <Link className="sd-button" href="/hub/training/academy/felt-lab?mode=decision">
                  River Decision Lab
                </Link>}
                <details className={`guided-practice-option sd-panel ${styles.guided}`}>
                  <summary>Want A Guided Hand? <span>Optional Step-By-Step Practice</span></summary>
                  <p>Choose A Sample Hand And Get A Coach Explanation After Each Decision.</p>
                  <Link className="sd-button" href={{ pathname: '/hub/training/academy/felt-lab',
                    query: { drill: 'showdown', ...(router.query.path === 'first-table' ? { path: 'first-table', lesson: router.query.lesson || FOUNDATION_DRILLS.showdown.lesson } : {}) } }}>
                    Start Guided Practice
                  </Link>
                </details>
                {router.query.path === 'first-table' && <>
                  <Link className="sd-button" href={firstTableLessonHref(router.query.lesson || FOUNDATION_DRILLS.showdown.lesson)}>Back To My Lesson</Link>
                  <Link className="sd-button" href={FIRST_TABLE_HOME}>My First Table Path</Link>
                </>}
              </div>
              {router.isReady && championRun ? (
                <FeltLabChampionRun onComplete={loadMastery} />
              ) : router.isReady ? (
                <LabDispatcher labId="felt-lab" phaseNumber={initialTier} packId={packId} spotId={spotId} initialSession={sessionId} onComplete={loadMastery} />
              ) : (
                <div role="status" className={`sd-panel ${styles.status}`}>
                  Loading Practice Table…
                </div>
              )}
            </>}
            <details className={`sd-panel ${styles.reference}`}>
              <summary style={{ cursor: 'pointer', minHeight: 44, alignContent: 'center', fontWeight: 750 }}>Practice Progress And Reference</summary>
              <p>Score At Least 80% In The Ten-Hand Graduation Match To Earn The Felt Lab Champion Badge. Pass A Server-Graded Champion Run (12 Of 15 Spots) To Also Earn A One-Time Diamond Reward.</p>
              {masteryStatus === 'guest' && <p>Sign In To Save Practice Levels To Your Account.</p>}
              {masteryStatus === 'loading' && <p role="status">Loading Saved Progress…</p>}
              {masteryStatus === 'error' && <p role="status">Saved Progress Is Unavailable. <button type="button" className="sd-button" onClick={loadMastery}>Try Again</button></p>}
              {masteryStatus === 'ready' && isChampion && <p><strong>Felt Lab Champion</strong></p>}
              <ul className={styles.levels} aria-label="Level progress">
                {[1, 2, 3, 4, 5].map((level) => (
                  <li key={level} className="sd-metric">
                    <strong>Tier {level}</strong>{clearedTiers.includes(level) && <small>Cleared</small>}
                  </li>
                ))}
              </ul>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="sd-button" onClick={() => setLingoOpen(true)}>Poker Dictionary</button>
                <button type="button" className="sd-button" onClick={() => setCheatSheetOpen(true)}>Pocket Cheat Sheet</button>
              </div>
            </details>

            <details className={`sd-panel ${styles.reference}`} data-felt-lab-seo-aeo="true">
              <summary style={{ cursor: 'pointer', minHeight: 44, alignContent: 'center', fontWeight: 750 }}>
                About The Free 6-Max Felt Lab &amp; Practice Guide
              </summary>
              <div id="felt-lab-aeo-summary" style={{ display: 'grid', gap: 10 }}>
                <p style={{ margin: 0, fontSize: '1.125rem', lineHeight: 1.55 }}>
                  The Felt Lab Is A Free Interactive 6-Max Texas Hold’em Practice Table
                  Built Into The Zero-To-Hero Poker Academy. Practice Against 4 Named AI Archetypes
                  Across 6 Progressive Skill Tiers And 5 Specialized Packs (9-Max, Multiway, PLO,
                  Tournament Bubble, And Live Casino Rules) Using Play Credits Only.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <Link className="sd-button" href="/hub/poker-academy" prefetch={false}>
                    Open Full 20-Course Poker Academy
                  </Link>
                  <Link className="sd-button" href="/hub/poker-academy/lingo" prefetch={false}>
                    Bilingual Poker Lingo Dictionary
                  </Link>
                  <Link className="sd-button" href="/tools/poker-odds-calculator" prefetch={false}>
                    Free Poker Odds Calculator
                  </Link>
                </div>
              </div>
              <div id="felt-lab-faq-section" style={{ display: 'grid', gap: 8, marginTop: 12 }}>
                <h2 style={{ margin: 0, fontSize: '1.375rem', fontWeight: 800 }}>
                  Frequently Asked Questions About The Felt Lab
                </h2>
                <div>
                  <strong style={{ fontSize: '1.125rem' }}>Is The Felt Lab Free And Play-Credit Only?</strong>
                  <p style={{ margin: '4px 0 0', fontSize: '1.125rem', lineHeight: 1.5 }}>
                    Yes. Every Hand, Coaching Overlay, Practice Pack, And Tier Progression Inside The
                    Felt Lab Is 100% Always Free With Play Credits Only And Zero Paywalls.
                  </p>
                </div>
                <div>
                  <strong style={{ fontSize: '1.125rem' }}>How Do I Earn The Felt Lab Champion Badge?</strong>
                  <p style={{ margin: '4px 0 0', fontSize: '1.125rem', lineHeight: 1.5 }}>
                    Complete Tiers 1 Through 5 And Score At Least 80% In The Ten-Hand Graduation Match
                    To Unlock Your Server-Verified Felt Lab Champion Badge.
                  </p>
                </div>
              </div>
            </details>
          </main>
        </HubPageShell>
      </div>

      {cheatSheetOpen && (
        <CheatSheetDrawer isOpen={cheatSheetOpen} onClose={() => setCheatSheetOpen(false)} />
      )}
      {lingoOpen && (
        <LingoEncyclopediaModal isOpen={lingoOpen} onClose={() => setLingoOpen(false)} />
      )}
    </div>
  );
}

export async function getServerSideProps({ res }) {
  if (res && typeof res.setHeader === 'function') {
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=600, stale-while-revalidate=86400');
    res.setHeader('Vary', 'Accept');
    res.setHeader(
      'Link',
      '<https://smarter.poker/hub/training/academy/felt-lab.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="llms-txt"'
    );
  }
  const { POKER_ACADEMY_FELT_LAB_OG_IMAGE, buildFeltLabJsonLd } = await import(
    '../../../../src/lib/seo/pokerAcademySeo.mjs'
  );
  return {
    props: {
      feltLabOgImage: POKER_ACADEMY_FELT_LAB_OG_IMAGE,
      feltLabJsonLd: buildFeltLabJsonLd(),
    },
  };
}
