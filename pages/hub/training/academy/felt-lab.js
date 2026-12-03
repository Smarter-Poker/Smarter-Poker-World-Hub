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
import { useRouter } from 'next/router';
import {
  ArrowLeft,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Gamepad2,
  Infinity as InfinityIcon,
  Trophy,
} from 'lucide-react';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../src/components/ui/HubPageShell';
import PageTransition from '../../../../src/components/transitions/PageTransition';
import { authedFetch, getAccessToken } from '../../../../src/lib/authUtils';
import { ACADEMY_PROVENANCE } from '../../../../src/content/academy/curriculum';
import { useClubArenaTableTheme } from '../../../../src/lib/academy/useClubArenaTableTheme';
import {
  ARENA_BACKGROUND_SIZE,
  ARENA_BACKGROUND_REPEAT,
  ARENA_BACKDROP_COLOR,
} from '../../../../src/lib/clubArenaTheme';
import LabDispatcher from '../../../../src/components/training/academy/labs/LabDispatcher';

const CheatSheetDrawer = dynamic(
  () => import('../../../../src/components/training/academy/CheatSheetDrawer'),
  { ssr: false }
);
const LingoEncyclopediaModal = dynamic(
  () => import('../../../../src/components/training/academy/LingoEncyclopediaModal'),
  { ssr: false }
);

export default function FeltLabPage() {
  const router = useRouter();
  const arenaTheme = useClubArenaTableTheme('NLH');
  const initialTier = Math.min(6, Math.max(1, Number(router.query.tier) || 1));
  const rawSpot = Array.isArray(router.query.spot) ? router.query.spot[0] : router.query.spot;
  const initialSpotLessonId = rawSpot ? String(rawSpot).trim() : null;
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [lingoOpen, setLingoOpen] = useState(false);
  const [clearedTiers, setClearedTiers] = useState([]);
  const [isChampion, setIsChampion] = useState(false);

  const loadMastery = useCallback(() => {
    if (typeof getAccessToken !== 'function' || !getAccessToken()) return;
    authedFetch('/api/training/academy/progress')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.success) return;
        setClearedTiers(
          Array.isArray(data.labSummary?.feltLabTiersCleared)
            ? data.labSummary.feltLabTiersCleared
            : []
        );
        setIsChampion(Boolean(data.labSummary?.feltLabChampion));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadMastery();
  }, [loadMastery]);

  return (
    <PageTransition disableInitialAnimation>
      <SEOHead
        title="The Felt Lab Poker Practice Table"
        description="Play Guided 6-Max No-Limit Holdem Hands Against 4 Named Archetypes With Phase 1-5 Training Wheels And Tier 6 Endless Arena Inside Smarter.Poker Zero-To-Hero Poker Academy. Play-Credit Only."
        canonical="/hub/training/academy/felt-lab"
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
            style={{
              padding: '20px 16px 64px',
              color: '#F1F5F9',
              display: 'grid',
              gap: 16,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <Link
                href="/hub/training/academy"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  color: '#CBD5E1',
                  fontWeight: 700,
                  fontSize: 13,
                  textDecoration: 'none',
                  minHeight: 44,
                }}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Back To Academy Roadmap</span>
              </Link>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setLingoOpen(true)}
                  style={{
                    minHeight: 44,
                    padding: '0 14px',
                    borderRadius: 8,
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    background: 'rgba(15, 23, 42, 0.88)',
                    color: '#E2E8F0',
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <BookOpen size={15} color="#38BDF8" aria-hidden="true" />
                  <span>Lingo Vault</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCheatSheetOpen(true)}
                  style={{
                    minHeight: 44,
                    padding: '0 14px',
                    borderRadius: 8,
                    border: '1px solid rgba(0, 212, 255, 0.35)',
                    background: 'rgba(0, 212, 255, 0.12)',
                    color: '#E0F2FE',
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <BookMarked size={15} color="#00D4FF" aria-hidden="true" />
                  <span>Pocket Cheat Sheet</span>
                </button>
              </div>
            </div>

            <header
              style={{
                display: 'grid',
                gap: 8,
                padding: '14px 16px',
                borderRadius: 8,
                background: 'rgba(6, 16, 31, 0.86)',
                border: '1px solid rgba(56, 189, 248, 0.24)',
              }}
            >
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  color: '#4ADE80',
                  fontSize: 12,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                }}
              >
                <Gamepad2 size={15} aria-hidden="true" />
                <span>Authored Teaching Simulation · Play Credits Only</span>
              </div>
              <h1 style={{ margin: 0, fontSize: 'clamp(22px, 3vw, 28px)', fontWeight: 900 }}>
                The Felt Lab - Guided Club Arena Practice Table
              </h1>
              <p style={{ margin: 0, fontSize: 14, color: '#CBD5E1', maxWidth: 780 }}>
                Practice Real Multi-Street No-Limit Holdem Decisions Against Passive Pete, Tight
                Tina, Maniac Mike, And Solid Sam. Clear All 5 Phase Tiers (80%+ Across 10 Hands) To
                Unlock The Felt Lab Champion Badge, Or Enter Tier 6 Endless Arena For Infinite
                Procedural 6-Max Play.
              </p>

              {/* Tier 1-5 Live Mastery Strip + Tier 6 Endless Arena Badge */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'rgba(11, 18, 32, 0.92)',
                  border: '1px solid rgba(56, 189, 248, 0.22)',
                }}
              >
                {[1, 2, 3, 4, 5].map((t) => {
                  const cleared = clearedTiers.includes(t);
                  return (
                    <span
                      key={t}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '4px 10px',
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 800,
                        background: cleared
                          ? 'rgba(74, 222, 128, 0.14)'
                          : 'rgba(148, 163, 184, 0.08)',
                        border: `1px solid ${
                          cleared ? 'rgba(74, 222, 128, 0.45)' : 'rgba(148, 163, 184, 0.2)'
                        }`,
                        color: cleared ? '#4ADE80' : '#94A3B8',
                      }}
                    >
                      {cleared && <CheckCircle2 size={13} aria-hidden="true" />}
                      <span>Tier {t}</span>
                    </span>
                  );
                })}

                <Link
                  href="/hub/training/academy/felt-lab?tier=6"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '4px 10px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 800,
                    textDecoration: 'none',
                    background: 'rgba(74, 222, 128, 0.16)',
                    border: '1px solid rgba(74, 222, 128, 0.5)',
                    color: '#4ADE80',
                  }}
                >
                  <InfinityIcon size={13} aria-hidden="true" />
                  <span>Tier 6: Endless Arena</span>
                </Link>

                {isChampion && (
                  <span
                    style={{
                      marginLeft: 'auto',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 10px',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 800,
                      background: 'rgba(0, 212, 255, 0.16)',
                      border: '1px solid rgba(0, 212, 255, 0.45)',
                      color: '#00D4FF',
                    }}
                  >
                    <Trophy size={13} aria-hidden="true" />
                    <span>Felt Lab Champion</span>
                  </span>
                )}
              </div>
            </header>

            <LabDispatcher
              labId="felt-lab"
              phaseNumber={initialTier}
              initialSpotLessonId={initialSpotLessonId}
              onComplete={loadMastery}
            />
          </main>
        </HubPageShell>
      </div>

      {cheatSheetOpen && (
        <CheatSheetDrawer isOpen={cheatSheetOpen} onClose={() => setCheatSheetOpen(false)} />
      )}
      {lingoOpen && (
        <LingoEncyclopediaModal isOpen={lingoOpen} onClose={() => setLingoOpen(false)} />
      )}
    </PageTransition>
  );
}
