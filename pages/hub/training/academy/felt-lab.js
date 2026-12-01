/**
 * ZERO-TO-HERO POKER ACADEMY - THE FELT LAB (TRAINING WHEELS PRACTICE TABLE)
 * ═══════════════════════════════════════════════════════════════════════════
 * Route: /hub/training/academy/felt-lab
 *
 * Playable 6-Max NLHE beginner-to-winning practice table against 4 named AI
 * archetypes with Phase 1–5 progressive Training Wheels overlays.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ArrowLeft, BookMarked, Gamepad2 } from 'lucide-react';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../src/components/ui/HubPageShell';
import PageTransition from '../../../../src/components/transitions/PageTransition';
import { ACADEMY_PROVENANCE } from '../../../../src/content/academy/curriculum';
import FeltLabPracticeTable from '../../../../src/components/training/academy/labs/FeltLabPracticeTable';
import CheatSheetDrawer from '../../../../src/components/training/academy/CheatSheetDrawer';

export default function FeltLabPage() {
  const router = useRouter();
  const initialTier = Math.min(5, Math.max(1, Number(router.query.tier) || 1));
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);

  return (
    <PageTransition disableInitialAnimation>
      <SEOHead
        title="The Felt Lab - Guided Training-Wheels Poker Practice Table"
        description="Play Guided 6-Max No-Limit Hold'em Hands Against 4 Named Archetypes With Phase 1-5 Training Wheels Inside Smarter.Poker's Zero-To-Hero Poker Academy. Play-Credit Only."
        canonical="/hub/training/academy/felt-lab"
      />

      <HubPageShell className="training" maxWidth={1180} header={<UniversalHeader />}>
        <main
          id="main"
          data-training-authority={ACADEMY_PROVENANCE.authority}
          style={{ padding: '20px 16px 64px', color: '#F1F5F9', display: 'grid', gap: 16 }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <Link
              href="/hub/training/academy"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#94A3B8', fontWeight: 700, fontSize: 13, textDecoration: 'none', minHeight: 44 }}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back To Academy Roadmap</span>
            </Link>

            <button
              type="button"
              onClick={() => setCheatSheetOpen(true)}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 10,
                border: '1px solid rgba(0, 212, 255, 0.35)',
                background: 'rgba(0, 212, 255, 0.1)',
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

          <header style={{ display: 'grid', gap: 6 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#4ADE80', fontSize: 12, fontWeight: 800, textTransform: 'uppercase' }}>
              <Gamepad2 size={15} aria-hidden="true" />
              <span>Authored Teaching Simulation · Play Credits Only</span>
            </div>
            <h1 style={{ margin: 0, fontSize: 'clamp(22px, 3vw, 28px)', fontWeight: 900 }}>
              The Felt Lab - Guided Training-Wheels Practice Table
            </h1>
            <p style={{ margin: 0, fontSize: 14, color: '#CBD5E1', maxWidth: 720 }}>
              Practice Real Multi-Street Hold&apos;Em Decisions Against Passive Pete, Tight Tina, Maniac Mike, And Solid Sam.
              Choose Your Phase Tier To Fade Out The Training Wheels As Your Confidence Grows.
            </p>
          </header>

          <FeltLabPracticeTable initialTier={initialTier} />
        </main>
      </HubPageShell>

      <CheatSheetDrawer isOpen={cheatSheetOpen} onClose={() => setCheatSheetOpen(false)} />
    </PageTransition>
  );
}
