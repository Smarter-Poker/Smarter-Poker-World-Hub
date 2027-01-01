/**
 * SOLUTIONS BROWSER — Audited PioSOLVER Strategy Artifacts
 *
 * This page intentionally renders only fields returned by the provenance-
 * complete v2 browse contract: action frequencies, hand-class EVs, local hand
 * classifications, bookmarks, decision-node metadata, and solver provenance.
 * It must never infer unavailable solver outputs or fall back to legacy rows.
 */

// TRAIN-CSS-TOKENS-BATCH4-1 — hex sweep batch 4: literals routed to --sp-* tokens
// TRAIN-CSS-TOKENS-BATCH5-54 — hex sweep batch 5: literals routed to --sp-* tokens
// TRAIN-CSS-GRADIENT-ADOPT-47 — gradient hex routed to rgba(var(--sp-*-rgb), 1)
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { motion } from 'framer-motion';
import { classifyAllHands, groupByClassification } from '../../../src/utils/pokerHandEvaluator';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';

const RangeGrid = dynamic(() => import('../../../src/components/training/RangeGrid'), { ssr: false });
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { eventBus } from '../../../src/engine/EventBus';
import { authedFetch, getFreshAccessToken } from '../../../src/lib/authUtils';
import { createBoundedTrainingFetch } from '../../../src/lib/training/boundedTrainingFetch';
import usePersistedFilters from '../../../src/hooks/usePersistedFilters';
import Card from '../../../src/components/training/Card';
import ErrorBanner from '../../../src/components/training/ErrorBanner';
import { SkeletonBox } from '../../../src/components/ui/SkeletonLoader';
import ConnectionToast from '../../../src/components/training/ConnectionToast';
import { analyzeBoard } from '../../../src/engines/BoardTextureEngine';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import SEOHead from '../../../src/components/seo/SEOHead';
import { hubProductSchema } from '../../../src/lib/seo/hubPageSchema';

const SOLUTIONS_FAQS = Object.freeze([
  {
    question: 'What Solver Engine Generates The Solutions In The Smarter.Poker Browser?',
    answer:
      'Every Strategy Row In The Solutions Browser Is Exported From Provenance-Complete PioSOLVER 3.8.0 V2 Artifacts With A Verified Solver Version, Machine ID, Manifest Version, And 40-Character Pipeline Commit Hash. Legacy Or Partial Rows Are Never Displayed.',
  },
  {
    question: 'Which Game Formats, Streets, And Board Textures Can I Filter?',
    answer:
      'Players Can Filter Audited Solutions Across Heads-Up Cash (40BB, 100BB, 200BB), 6-Max Postflop Cash (100BB), And 6-Max MTT ChipEV (10BB, 20BB, 40BB, 100BB) On Flop, Turn, And River Streets Using Monotone, Paired, Broadway, Low-Connected, And Ace-High Texture Chips.',
  },
  {
    question: 'How Does The Solutions Browser Connect To Pro Spot Lab And Study Groups?',
    answer:
      'Every Verified Solution Card Provides One-Click Deep Links To Open The Exact Scenario Hash Inside Pro Spot And Range Lab For 52-Card Runout Shift Analysis Or Pin The Spot Directly To Your Collaborative Study Group Board.',
  },
]);

const SOLUTIONS_SCHEMA = hubProductSchema({
  path: '/hub/training/solutions',
  name: 'Smarter.Poker PioSOLVER GTO Solutions And Board Texture Browser',
  description:
    'Browse Free Provenance-Complete PioSOLVER 3.8.0 GTO Solutions By Flop, Turn, River, And Board Texture With 13x13 Action Grids And Hand EV On Smarter.Poker.',
  applicationCategory: 'GameApplication',
  applicationSubCategory: 'Poker',
  trail: [['Hub', '/hub'], ['GTO Training', '/hub/training'], ['Solutions', '/hub/training/solutions']],
  featureList: [
    'Provenance-Complete PioSOLVER 3.8.0 V2 Strategy Artifacts',
    'Flop, Turn, And River Street Filtering Across Cash HU, 6-Max Cash, And MTT ChipEV',
    'Board Texture Filters: Monotone, Paired, Broadway, Low-Connected, And Ace-High',
    'Interactive 13x13 GTO Action Frequency Matrix And Audited Hand-Class EV Overlay',
    'One-Click Pro Spot Lab Deep Links And Study Group Pinning',
  ],
  faqs: SOLUTIONS_FAQS,
});

const trainingFetch = createBoundedTrainingFetch(authedFetch);

// The solution library is open to everyone (Dan, 2026-10-12: "THEY SHOULD OPEN
// TO EVERYONE"). Only bookmarks are personal, so only a bookmark action sends a
// signed-out visitor to sign in, and it brings them straight back here.
// Bookmarks are personal, so saving one sends a signed-out visitor to sign in
// and back here. Built as an object (not a constant string pushed on its own)
// because this navigation only ever follows a tap on a bookmark control - the
// library itself never redirects (Dan, 2026-10-12: open to everyone).
const BOOKMARK_SIGN_IN = Object.freeze({ pathname: '/auth/login', query: { redirect: '/hub/training/solutions' } });

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// CONFIG
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

const GAME_TYPES = [
  { value: 'hu_cash', label: 'Cash HU', icon: '●', description: 'Heads-Up Cash Game' },
  { value: 'postflop_complete', label: 'Cash 6-Max', icon: '◇', description: '6-Max Postflop' },
  { value: 'mtt_6max_chipev', label: 'MTT ChipEV', icon: '■', description: 'MTT ChipEV' },
];

const STACK_DEPTHS = {
  hu_cash: [40, 100, 200],
  postflop_complete: [100],
  mtt_6max_chipev: [10, 20, 40, 100],
};

const BROWSE_AUTHORITY = 'provenance_complete_piosolver_v2_only';
const BROWSE_STREET = 'flop';
const BROWSE_STREETS = [
  { value: 'flop', label: 'Flop', boardLength: 3 },
  { value: 'turn', label: 'Turn', boardLength: 4 },
  { value: 'river', label: 'River', boardLength: 5 },
];
const BOARD_LENGTH_BY_STREET = Object.freeze({ flop: 3, turn: 4, river: 5 });

const POSITIONS = ['BTN', 'SB', 'BB', 'CO', 'HJ', 'MP', 'UTG'];
const BOARD_TEXTURES = ['All', 'Monotone', 'Paired', 'Broadway', 'Low-Connected', 'Ace-High'];
const TEXTURE_FILTER_COLORS = {
  All: '#00D4FF',
  Monotone: '#38BDF8',
  Paired: '#8FA6BE',
  Broadway: '#00D4FF',
  'Low-Connected': '#38BDF8',
  'Ace-High': '#E4E6EB',
};

const ACTION_COLORS = {
  r: 'var(--sp-accent-red)',
  R: 'var(--sp-accent-red)',
  b: 'var(--sp-accent-red)',
  B: 'var(--sp-accent-red)',
  c: 'var(--sp-accent-green)',
  C: 'var(--sp-accent-green)',
  x: 'var(--sp-accent-blue)',
  X: 'var(--sp-accent-blue)',
  f: 'var(--sp-fg-dim)',
  F: 'var(--sp-fg-dim)',
};

// Card rendering uses shared Card.tsx custom PNG deck

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// SPOT LIST ITEM
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function SpotCard({ spot, isSelected, onClick, isBookmarked, onToggleBookmark, canBookmark }) {
  const scenarioHash = spot.scenarioHash || spot.scenario_hash || '';
  const scenarioKey = scenarioHash || spot.id || '';
  const spotLabHref = spot.id && scenarioHash
    ? `/hub/training/spot-lab?artifactId=${encodeURIComponent(spot.id)}&scenarioHash=${encodeURIComponent(scenarioHash)}`
    : spot.id
      ? `/hub/training/spot-lab?artifactId=${encodeURIComponent(spot.id)}`
      : `/hub/training/spot-lab?scenarioHash=${encodeURIComponent(scenarioKey)}`;
  const studyGroupHref = `/hub/training/study-group?pinSpot=${encodeURIComponent(scenarioKey)}`;

  return (
    <motion.div
      layout
      role="button"
      tabIndex={0}
      aria-pressed={Boolean(isSelected)}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.target && e.target.closest && e.target.closest('button, a')) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick?.(e);
        }
      }}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      style={{
        padding: '10px 14px',
        background: isSelected
          ? 'linear-gradient(135deg, rgba(0,212,255,0.15), rgba(0,212,255,0.05))'
          : 'rgba(255,255,255,0.03)',
        border: isSelected ? '1px solid rgba(0,212,255,0.4)' : '1px solid rgba(255,255,255,0.06)',
        borderRadius: 8,
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        transition: 'all 0.2s ease',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'flex', gap: 2 }}>
          {(spot.board || []).map((card, i) => (
            <Card key={i} rank={card[0]?.toUpperCase()} suit={card[1]?.toLowerCase()} size="tiny" />
          ))}
        </div>
        <div style={{ flex: 1 }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: isSelected ? 'var(--sp-accent-cyan)' : 'var(--sp-fg)',
              fontFamily: "'Inter', sans-serif",
            }}
          >
            {spot.heroPosition} • {spot.board?.join(' ') || 'Preflop'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--sp-fg-dim)', marginTop: 2 }}>
            {spot.stackDepth}BB • {spot.gameType}
          </div>
        </div>
        {/* Bookmark star */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleBookmark && onToggleBookmark(spot);
          }}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            fontSize: 16,
            padding: 2,
            lineHeight: 1,
            color: isBookmarked ? '#86daff' : 'var(--sp-fg-faint)',
            transition: 'color 0.15s',
          }}
          title={!canBookmark
            ? 'Sign in to bookmark this spot'
            : isBookmarked ? 'Remove bookmark' : 'Bookmark this spot'}
          aria-label={!canBookmark
            ? 'Sign in to bookmark this spot'
            : isBookmarked ? 'Remove bookmark' : 'Bookmark this spot'}
        >
          {isBookmarked ? '★' : '☆'}
        </button>
      </div>
      {scenarioKey && (
        <div
          data-solution-actions="true"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
            paddingTop: 6,
            borderTop: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <Link
            href={spotLabHref}
            onClick={(e) => e.stopPropagation()}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              fontSize: 12,
              fontWeight: 700,
              textDecoration: 'none',
              background: 'rgba(0, 212, 255, 0.12)',
              border: '1px solid rgba(0, 212, 255, 0.35)',
              color: '#00D4FF',
              whiteSpace: 'nowrap',
            }}
          >
            Load In Spot Lab
          </Link>
          <Link
            href={studyGroupHref}
            onClick={(e) => e.stopPropagation()}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              fontSize: 12,
              fontWeight: 700,
              textDecoration: 'none',
              background: 'rgba(56, 189, 248, 0.1)',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              color: '#38BDF8',
              whiteSpace: 'nowrap',
            }}
          >
            Pin To Study Group
          </Link>
        </div>
      )}
    </motion.div>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// CLASSIFICATION SIDEBAR
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function ClassificationSidebar({ groups, actions, lockedClassifications, onToggleLock }) {
  if (!groups || groups.length === 0) return null;

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      style={{
        width: 240,
        maxHeight: 500,
        overflowY: 'auto',
        background: 'linear-gradient(145deg, rgba(255,255,255,0.03), rgba(255,255,255,0.01))',
        border: '1px solid rgba(255,255,255,0.08)',
        borderRadius: 0,
        padding: 12,
      }}
    >
      <div
        style={{
          fontSize: 12,
          fontWeight: 700,
          color: 'var(--sp-fg-dim)',
          textTransform: 'uppercase',
          letterSpacing: 1,
          marginBottom: 10,
          fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
        }}
      >
        Hand Classes
      </div>

      {groups.map((g) => {
        const isLocked = lockedClassifications && lockedClassifications.includes(g.classification);
        return (
          <div
            key={g.classification}
            role="button"
            tabIndex={0}
            aria-pressed={Boolean(isLocked)}
            style={{
              marginBottom: 10,
              padding: '8px 10px',
              background: isLocked ? 'rgba(0,212,255,0.08)' : 'rgba(255,255,255,0.02)',
              borderRadius: 8,
              borderLeft: `3px solid ${g.color}`,
              cursor: 'pointer',
              transition: 'background 0.15s',
            }}
            onClick={() => onToggleLock && onToggleLock(g.classification)}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onToggleLock?.(g.classification); } }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 4,
              }}
            >
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: g.color,
                }}
              >
                {isLocked ? '✓ ' : ''}
                {g.label}
              </span>
              <span
                style={{
                  fontSize: 12,
                  color: 'var(--sp-fg-dim)',
                  background: 'rgba(255,255,255,0.04)',
                  padding: '1px 6px',
                  borderRadius: 8,
                }}
              >
                {countLabel(g.handCount, 'Hand')}
              </span>
            </div>
            {/* Action Summary */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {Object.entries(g.actionSummary || {})
                .filter(([_, pct]) => pct > 0)
                .sort((a, b) => b[1] - a[1])
                .map(([action, pct]) => (
                  <span
                    key={action}
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: ACTION_COLORS[action] || '#888',
                      background: 'rgba(255,255,255,0.04)',
                      padding: '1px 5px',
                      borderRadius: 4,
                    }}
                  >
                    {action.toUpperCase()} {pct}%
                  </span>
                ))}
            </div>
          </div>
        );
      })}
    </motion.div>
  );
}

function isPlainRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isAuditedListResponse(data, expected) {
  const expectedStreet = expected.street || BROWSE_STREET;
  const expectedBoardLength = BOARD_LENGTH_BY_STREET[expectedStreet] || 3;
  return Boolean(
    data?.success === true
    && data.authority === BROWSE_AUTHORITY
    && Array.isArray(data.spots)
    && data.spots.every((spot) => (
      spot?.source === 'PioSOLVER'
      && spot.street === expectedStreet
      && spot.gameType === expected.gameType
      && Number(spot.stackDepth) === expected.stackDepth
      && Array.isArray(spot.board)
      && spot.board.length === expectedBoardLength
      && Boolean(spot.scenarioHash)
      && Boolean(spot.auditedAt)
    ))
    && data.page === expected.page
    && data.limit === 30
    && Number.isSafeInteger(data.returnedCount)
    && data.returnedCount === data.spots.length
    && typeof data.hasMore === 'boolean'
    && data.total === null
    && data.totalIsExact === false
  );
}

function isAuditedSpot(spot) {
  const provenance = spot?.provenance;
  const handEVs = isPlainRecord(spot?.handEVs) ? Object.values(spot.handEVs) : [];
  const gridRows = isPlainRecord(spot?.gridData) ? Object.values(spot.gridData).filter(Boolean) : [];
  const decisionNode = spot?.decisionNode;
  const expectedBoardLength = BOARD_LENGTH_BY_STREET[spot?.street];
  return Boolean(
    spot
    && Boolean(spot.id)
    && Boolean(spot.scenarioHash)
    && spot.source === 'PioSOLVER'
    && Boolean(expectedBoardLength)
    && Array.isArray(spot.board)
    && spot.board.length === expectedBoardLength
    && new Set(spot.board).size === expectedBoardLength
    && spot.board.every((card) => /^[2-9TJQKA][cdhs]$/.test(String(card)))
    && Array.isArray(spot.actions)
    && spot.actions.length >= 2
    && new Set(spot.actions).size === spot.actions.length
    && spot.actions.every((action) => typeof action === 'string' && action.length > 0)
    && isPlainRecord(spot.gridData)
    && gridRows.length > 0
    && Number.isSafeInteger(spot.handCount)
    && spot.handCount === gridRows.length
    && handEVs.length > 0
    && handEVs.every(Number.isFinite)
    && isPlainRecord(decisionNode)
    && decisionNode.node === spot.node
    && decisionNode.actorRole === spot.actorRole
    && Number.isFinite(decisionNode.potBb)
    && decisionNode.potBb > 0
    && Number.isFinite(decisionNode.effectiveStackBb)
    && decisionNode.effectiveStackBb > 0
    && provenance?.verified === true
    && provenance.source === 'PioSOLVER'
    && provenance.qualityStatus === 'validated'
    && Boolean(provenance.solverVersion)
    && ['M1', 'M2'].includes(String(provenance.machineId || ''))
    && /^[0-9a-f]{40}$/i.test(String(provenance.pipelineCommit || ''))
    && Boolean(provenance.manifestVersion)
    && Boolean(provenance.auditedAt)
    && provenance.auditedAt === spot.auditedAt
  );
}

function formatAuditedAt(value) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Verified Timestamp Unavailable' : parsed.toLocaleString();
}

function AuditedProvenanceSeal({ spot = null }) {
  const provenance = spot?.provenance;
  return (
    <div
      data-testid={spot ? 'solver-provenance-seal' : 'solver-catalog-authority-seal'}
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '9px 12px',
        marginTop: spot ? 0 : 12,
        marginBottom: spot ? 12 : 0,
        background: 'linear-gradient(135deg, rgba(0,212,255,0.10), rgba(143,166,190,0.06))',
        border: '1px solid rgba(0,212,255,0.28)',
        borderRadius: 8,
        color: 'var(--sp-fg-muted)',
        flexWrap: 'wrap',
      }}
    >
      <span aria-hidden="true" style={{ color: 'var(--sp-accent-green)', fontSize: 18 }}>◆</span>
      <div style={{ flex: '1 1 220px' }}>
        <div style={{ color: 'var(--sp-fg)', fontSize: 12, fontWeight: 800, letterSpacing: 0.7 }}>
          Audited PioSOLVER • Provenance-Complete V2 Only
        </div>
        <div style={{ color: 'var(--sp-fg-dim)', fontSize: 12, marginTop: 2 }}>
          {spot
            ? `Validated On ${formatAuditedAt(provenance?.auditedAt)}`
            : 'Legacy, Partial, And Unverified Solver Rows Are Never Displayed.'}
        </div>
      </div>
      {spot && (
        <div style={{ fontSize: 12, color: 'var(--sp-accent-cyan)', textAlign: 'right' }}>
          <div>Solver {provenance.solverVersion} • Machine {provenance.machineId}</div>
          <div>Manifest {provenance.manifestVersion} • Pipeline {provenance.pipelineCommit.slice(0, 8)}</div>
        </div>
      )}
    </div>
  );
}

function AuditedStrategyReport({ spot, classificationGroups }) {
  const evSummary = useMemo(() => {
    const values = Object.values(spot?.handEVs || {}).filter(Number.isFinite);
    if (values.length === 0) return null;
    const total = values.reduce((sum, value) => sum + value, 0);
    return {
      count: values.length,
      mean: total / values.length,
      minimum: Math.min(...values),
      maximum: Math.max(...values),
    };
  }, [spot]);

  const decisionNode = spot?.decisionNode || {};
  return (
    <div
      data-testid="audited-strategy-report"
      style={{
        width: '100%',
        padding: 18,
        background: 'linear-gradient(145deg, rgba(255,255,255,0.04), rgba(255,255,255,0.015))',
        border: '1px solid rgba(0,212,255,0.18)',
        borderRadius: 10,
      }}
    >
      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--sp-accent-cyan)', marginBottom: 4 }}>
        Audited Strategy Report
      </div>
      <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--sp-fg-dim)' }}>
        Action Frequencies And Hand EVs Come From This Verified V2 Artifact. Hand Labels Are Derived Locally From The Displayed Flop.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginBottom: 14 }}>
        {[
          ['Decision Node', decisionNode.node || spot.node || 'Unavailable'],
          ['Acting Seat', decisionNode.actorRole || spot.actorRole || 'Unavailable'],
          ['Pot', Number.isFinite(decisionNode.potBb) ? `${decisionNode.potBb.toFixed(2)} BB` : 'Unavailable'],
          ['Effective Stack', Number.isFinite(decisionNode.effectiveStackBb) ? `${decisionNode.effectiveStackBb.toFixed(2)} BB` : 'Unavailable'],
          ['Strategy Hand Classes', String(spot.handCount)],
          ['Hand EV Coverage', evSummary ? `${evSummary.count} Classes` : 'Unavailable'],
        ].map(([label, value]) => (
          <div key={label} style={{ padding: 9, background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 6 }}>
            <div style={{ fontSize: 12, color: 'var(--sp-fg-faint)', textTransform: 'uppercase', letterSpacing: 0.7 }}>{label}</div>
            <div style={{ marginTop: 3, fontSize: 12, color: 'var(--sp-fg)', fontWeight: 700, overflowWrap: 'anywhere' }}>{value}</div>
          </div>
        ))}
      </div>

      {evSummary && (
        <div style={{ marginBottom: 14, padding: 10, background: 'rgba(143,166,190,0.045)', border: '1px solid rgba(143,166,190,0.12)', borderRadius: 6 }}>
          <div style={{ fontSize: 12, color: 'var(--sp-fg-dim)', marginBottom: 4 }}>Returned Hand-Class EV Values (BB)</div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12, fontWeight: 700 }}>
            <span>Mean {evSummary.mean.toFixed(2)}</span>
            <span>Low {evSummary.minimum.toFixed(2)}</span>
            <span>High {evSummary.maximum.toFixed(2)}</span>
          </div>
        </div>
      )}

      <div style={{ fontSize: 12, color: 'var(--sp-fg-dim)', marginBottom: 7, textTransform: 'uppercase', letterSpacing: 0.8 }}>
        Locally Derived Hand Classifications
      </div>
      {classificationGroups.length > 0 ? classificationGroups.map((group) => (
        <div key={group.classification} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <span style={{ width: 110, color: group.color, fontSize: 12, fontWeight: 700 }}>{group.label}</span>
          <span style={{ color: 'var(--sp-fg-muted)', fontSize: 12 }}>{group.handCount} Hand Classes</span>
          <span style={{ marginLeft: 'auto', color: 'var(--sp-fg-dim)', fontSize: 12 }}>
            {Object.entries(group.actionSummary || {})
              .filter(([, percent]) => percent > 0)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 2)
              .map(([action, percent]) => `${action.toUpperCase()} ${Number(percent).toFixed(0)}%`)
              .join(' • ') || 'No Action Frequency'}
          </span>
        </div>
      )) : (
        <p style={{ color: 'var(--sp-fg-dim)', fontSize: 12 }}>No Local Classification Could Be Derived For This Audited Flop.</p>
      )}
    </div>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// MAIN PAGE
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

export default function SolutionsBrowser() {
  // Wrap main component in an error boundary pattern since it's a top-level page
  const [renderError, setRenderError] = useState(null);

  if (renderError) {
    return (
      <>
      <div style={{ padding: 40, textAlign: 'center', color: '#ff4444' }}>
        <h2>Error Loading Solutions Browser</h2>
        <p>{renderError.message}</p>
        <button onClick={() => setRenderError(null)} style={{ padding: '8px 16px', background: '#333', color: 'white', border: 'none', borderRadius: 0, cursor: 'pointer', marginTop: 10 }}>Retry</button>
      </div>
      {/* A page that failed to load still says what it is, to a reader and
          to a crawler (AEO phase 3, 2026-09-17). */}
      <HubPageSummary page="training-solutions" />
      </>
    );
  }

  return <SolutionsBrowserInner />;
}

function SolutionsBrowserInner() {
  useTrainingBus('solutions-browser');
  const router = useRouter();

  const { filters, setFilter } = usePersistedFilters('solutions-browser', {
    gameType: 'hu_cash',
    stackDepth: 100,
    street: BROWSE_STREET,
    position: '',
    colorMode: 'action',
    rxTexture: 'All',
  });

  const requestedGameType = filters.gameType;
  const gameType = Object.prototype.hasOwnProperty.call(STACK_DEPTHS, requestedGameType)
    ? requestedGameType
    : 'hu_cash';
  const validStacks = STACK_DEPTHS[gameType];
  const requestedStackDepth = Number(filters.stackDepth);
  const stackDepth = validStacks.includes(requestedStackDepth)
    ? requestedStackDepth
    : (validStacks.includes(100) ? 100 : validStacks[0]);
  const street = Object.prototype.hasOwnProperty.call(BOARD_LENGTH_BY_STREET, filters.street)
    ? filters.street
    : BROWSE_STREET;
  const streetLabel = BROWSE_STREETS.find((s) => s.value === street)?.label || 'Flop';
  const position = POSITIONS.includes(filters.position) ? filters.position : '';
  const colorMode = ['action', 'classification'].includes(filters.colorMode)
    ? filters.colorMode
    : 'action';
  const boardTexture = BOARD_TEXTURES.includes(filters.rxTexture) ? filters.rxTexture : 'All';

  const setGameType = (v) => setFilter('gameType', v);
  const setStackDepth = (v) => setFilter('stackDepth', v);
  const setStreet = (v) => setFilter('street', v);
  const setPosition = (v) => setFilter('position', v);
  const setColorMode = (v) => setFilter('colorMode', v);

  const [page, setPage] = useState(1);

  // Data
  const [spots, setSpots] = useState([]);
  const [returnedCount, setReturnedCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(null);

  // Selected spot detail
  const [selectedSpot, setSelectedSpot] = useState(null);
  const [spotDetail, setSpotDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState(null);

  // Phase 15: Color mode & classification
  const [classificationData, setClassificationData] = useState(null);
  const [classificationGroups, setClassificationGroups] = useState([]);

  const [activeTab, setActiveTab] = useState('grid');
  const [gridCellSize, setGridCellSize] = useState(34);
  const listRequestId = useRef(0);
  const detailRequestId = useRef(0);
  const listAbortRef = useRef(null);
  const detailAbortRef = useRef(null);
  const detailContainerRef = useRef(null);

  useEffect(() => {
    const computeCellSize = () => {
      const containerW = detailContainerRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 520);
      const usableW = Math.max(230, containerW - 44);
      const next = Math.max(18, Math.min(34, Math.floor((usableW - 24) / 13)));
      setGridCellSize(next);
    };
    computeCellSize();
    window.addEventListener('resize', computeCellSize);
    return () => window.removeEventListener('resize', computeCellSize);
  }, []);

  useEffect(() => () => {
    if (listAbortRef.current) listAbortRef.current.abort();
    if (detailAbortRef.current) detailAbortRef.current.abort();
  }, []);



  // Available stack depths for current game type
  const availableStacks = useMemo(() => STACK_DEPTHS[gameType] || [100], [gameType]);

  // Normalize any obsolete values left in persisted filters without issuing an
  // invalid catalog request first.
  useEffect(() => {
    if (requestedGameType !== gameType) setFilter('gameType', gameType);
    if (Number(filters.stackDepth) !== stackDepth) setFilter('stackDepth', stackDepth);
    if (filters.street !== street) setFilter('street', street);
    if (filters.position && !position) setFilter('position', '');
    if (filters.colorMode !== colorMode) setFilter('colorMode', colorMode);
    if (filters.rxTexture !== boardTexture) setFilter('rxTexture', boardTexture);
  }, [boardTexture, colorMode, filters.colorMode, filters.position, filters.rxTexture, filters.stackDepth, filters.street, gameType, position, requestedGameType, setFilter, stackDepth, street]);

  useEffect(() => {
    detailRequestId.current += 1;
    setPage(1);
    setSelectedSpot(null);
    setSpotDetail(null);
    setLoadingDetail(false);
    setDetailError(null);
    setClassificationData(null);
    setClassificationGroups([]);
    setActiveTab('grid');
  }, [gameType, stackDepth, street]);

  useEffect(() => {
    detailRequestId.current += 1;
    setSelectedSpot(null);
    setSpotDetail(null);
    setLoadingDetail(false);
    setDetailError(null);
    setClassificationData(null);
    setClassificationGroups([]);
    setActiveTab('grid');
  }, [page, position]);

  // Phase 16: Range Locking
  const [lockedClassifications, setLockedClassifications] = useState([]);

  // Phase 16: Bookmarks
  const [bookmarkedHashes, setBookmarkedHashes] = useState(new Set());
  const [showBookmarksOnly, setShowBookmarksOnly] = useState(false);
  const [bookmarkError, setBookmarkError] = useState(null);
  // Read after mount so server and first client render agree (no session on
  // the server). Signed-out visitors never call the personal bookmark API.
  const [viewerSignedIn, setViewerSignedIn] = useState(false);

  // Board texture classifier — uses Phase 1 BoardTextureEngine plus canonical Wave 17 texture tags
  function classifyBoardTexture(boardCards) {
    if (!boardCards || boardCards.length < 3) return [];

    const flop = boardCards.slice(0, 3);
    const rankOrder = '23456789TJQKA';
    const suits = flop.map((c) => (typeof c === 'string' && c.length >= 2 ? c[c.length - 1].toLowerCase() : ''));
    const numericRanks = boardCards
      .map((c) => (typeof c === 'string' && c.length >= 1 ? rankOrder.indexOf(c[0].toUpperCase()) + 2 : 0))
      .filter((r) => r >= 2);
    const flopRanks = flop
      .map((c) => (typeof c === 'string' && c.length >= 1 ? rankOrder.indexOf(c[0].toUpperCase()) + 2 : 0))
      .filter((r) => r >= 2);

    const tagSet = new Set();

    // Try engine first for flush/pairing/connectivity analysis
    try {
      const engineResult = analyzeBoard(boardCards);
      if (engineResult) {
        if (engineResult.flushTexture === 'monotone') tagSet.add('Monotone');
        if (engineResult.paired) tagSet.add('Paired');
      }
    } catch (error) {
      const message = error?.message || String(error);
      console.warn('[Solutions] Board classification engine unavailable; using local fallback:', message);
    }

    if (suits.length === 3 && new Set(suits).size === 1) tagSet.add('Monotone');
    if (numericRanks.length >= 2 && new Set(numericRanks).size < numericRanks.length) tagSet.add('Paired');

    // Ace-High: board contains an Ace (rank 14)
    if (numericRanks.includes(14)) tagSet.add('Ace-High');

    // Broadway: at least two T-A cards on the flop
    const broadwayCount = flopRanks.filter((r) => r >= 10).length;
    if (broadwayCount >= 2) tagSet.add('Broadway');

    // Low-Connected: all flop cards <= T (10) and within a 4-rank span
    if (flopRanks.length === 3) {
      const sorted = [...flopRanks].sort((a, b) => a - b);
      const maxR = sorted[sorted.length - 1];
      const minR = sorted[0];
      if (maxR <= 10 && new Set(sorted).size >= 2 && (maxR - minR) <= 4) {
        tagSet.add('Low-Connected');
      }
    }

    return Array.from(tagSet);
  }

  // Fetch bookmarks on mount
  useEffect(() => {
    async function loadBookmarks() {
      const token = await getFreshAccessToken();
      const signedIn = Boolean(token);
      setViewerSignedIn(signedIn);
      if (!signedIn) {
        setBookmarkedHashes(new Set());
        setBookmarkError(null);
        return;
      }
      try {
        const res = await trainingFetch('/api/training/bookmark-solution');
        if (res.status === 401) {
          // An expired session reads the library as a signed-out visitor.
          setViewerSignedIn(false);
          setBookmarkedHashes(new Set());
          setBookmarkError(null);
          return;
        }
        const data = await res.json();
        if (!res.ok || data?.success !== true || !Array.isArray(data.bookmarks)) {
          throw new Error(data?.error || `HTTP error! status: ${res.status}`);
        }
        setBookmarkedHashes(new Set(data.bookmarks.map((b) => b.scenario_hash)));
        setBookmarkError(null);
      } catch (e) {
        console.warn('[Solutions] Bookmarks fetch failed:', e);
        setBookmarkError('Bookmarks Could Not Be Loaded. Retry When Your Connection Is Available.');
      }
    }
    loadBookmarks();

    // Listen for external bookmark updates (e.g. from Sandbox)
    eventBus?.on?.('pa-data-updated', loadBookmarks);
    return () => eventBus?.off?.('pa-data-updated', loadBookmarks);
  }, []);

  // Toggle bookmark
  const toggleBookmark = useCallback(
    async (spot) => {
      const hash = spot.scenarioHash || spot.scenario_hash;
      if (!hash) return;
      const token = await getFreshAccessToken();
      if (!token) {
        await router.push({ ...BOOKMARK_SIGN_IN });
        return;
      }
      const isBookmarked = bookmarkedHashes.has(hash);
      const action = isBookmarked ? 'delete' : 'save';
      try {
        setBookmarkError(null);
        const res = await trainingFetch('/api/training/bookmark-solution', {
          method: 'POST',
          
          body: JSON.stringify({ scenarioHash: hash, spotId: spot.id, action }),
        });
        if (res.status === 401) {
          setViewerSignedIn(false);
          await router.push({ ...BOOKMARK_SIGN_IN });
          return;
        }
        const body = await res.json().catch(() => null);
        const validSave = action !== 'save' || Boolean(body?.bookmarkId);
        const validAction = isBookmarked
          ? body?.action === 'deleted'
          : body?.action === 'saved' || body?.action === 'updated';
        if (!res.ok || body?.success !== true || !validAction || !validSave) {
          throw new Error(body?.error || `HTTP error! status: ${res.status}`);
        }
        setBookmarkedHashes((prev) => {
          const next = new Set(prev);
          if (isBookmarked) next.delete(hash);
          else next.add(hash);
          return next;
        });
        // Broadcast so other pages (like Sandbox) can sync
        eventBus?.emit?.('pa-data-updated', {}, 'SolutionsBrowser');
      } catch (e) {
        console.warn('[Solutions] Bookmark toggle failed:', e);
        setBookmarkError('Bookmark Change Was Not Saved. Your Display Has Not Been Changed.');
      }
    },
    [bookmarkedHashes, router]
  );

  // Toggle range lock
  const toggleClassificationLock = useCallback((classification) => {
    setLockedClassifications((prev) => {
      if (prev.includes(classification)) {
        return prev.filter((c) => c !== classification);
      }
      return [...prev, classification];
    });
  }, []);

  // Reset locked classifications when spot changes
  useEffect(() => {
    setLockedClassifications([]);
  }, [spotDetail]);

  // Compute classification when spot detail changes
  useEffect(() => {
    if (spotDetail?.board && spotDetail.board.length >= 3) {
      try {
        const classified = classifyAllHands(spotDetail.board);
        setClassificationData(classified);
        const groups = groupByClassification(classified, spotDetail.gridData);
        setClassificationGroups(groups);
      } catch (e) {
        console.warn('[Solutions] Classification error:', e);
        // Do not crash the app, just fallback to empty classification
        setClassificationData({});
        setClassificationGroups([]);
      }
    } else {
      setClassificationData(null);
      setClassificationGroups([]);
    }
  }, [spotDetail]);

  // Fetch spots list
  const fetchSpots = useCallback(async () => {
    const requestId = ++listRequestId.current;
    if (listAbortRef.current) listAbortRef.current.abort();
    const controller = new AbortController();
    listAbortRef.current = controller;
    setLoading(true);
    setFetchError(null);
    try {
      const params = new URLSearchParams({
        gameType,
        stackDepth: stackDepth.toString(),
        street,
        page: page.toString(),
        limit: '30',
        compact: '1',
      });
      if (position) params.set('position', position);

      const res = await trainingFetch(`/api/training/browse-solutions?${params}`, {
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);
      if (controller.signal.aborted || requestId !== listRequestId.current) return;
      if (!res.ok || !isAuditedListResponse(data, { gameType, stackDepth, street, page })) {
        throw new Error(data?.error || 'Audited solver catalog response did not pass validation');
      }
      setSpots(data.spots);
      setReturnedCount(data.returnedCount);
      setHasMore(data.hasMore);
    } catch (err) {
      if (controller.signal.aborted || err?.name === 'AbortError' || requestId !== listRequestId.current) return;
      console.warn('[Solutions] Fetch error:', err);
      setSpots([]);
      setReturnedCount(0);
      setHasMore(false);
      setFetchError('Audited PioSOLVER Artifacts Are Temporarily Unavailable. No Unverified Fallback Will Be Shown.');
    } finally {
      if (!controller.signal.aborted && requestId === listRequestId.current) setLoading(false);
    }
  }, [gameType, stackDepth, street, position, page]);

  useEffect(() => {
    fetchSpots();
  }, [fetchSpots]);

  // Fetch full spot detail (with 13×13 grid)
  const loadSpotDetail = useCallback(async (spotId) => {
    const requestId = ++detailRequestId.current;
    if (detailAbortRef.current) detailAbortRef.current.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    setLoadingDetail(true);
    setSelectedSpot(spotId);
    setSpotDetail(null);
    setDetailError(null);
    setActiveTab('grid');
    try {
      const res = await trainingFetch(`/api/training/browse-solutions?spotId=${spotId}`, {
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);
      if (controller.signal.aborted || requestId !== detailRequestId.current) return;
      if (!res.ok || data?.success !== true || !isAuditedSpot(data.spot)) {
        throw new Error(data?.error || 'Solver artifact did not pass provenance validation');
      }
      setSpotDetail(data.spot);
    } catch (err) {
      if (controller.signal.aborted || err?.name === 'AbortError' || requestId !== detailRequestId.current) return;
      console.warn('[Solutions] Detail fetch error:', err);
      setDetailError('This Artifact Could Not Be Verified. No Legacy Or Partial Strategy Will Be Displayed.');
    } finally {
      if (!controller.signal.aborted && requestId === detailRequestId.current) setLoadingDetail(false);
    }
  }, []);

  const visibleSpots = spots
    .filter((spot) => {
      if (!showBookmarksOnly) return true;
      const hash = spot.scenarioHash || spot.scenario_hash;
      return hash && bookmarkedHashes.has(hash);
    })
    .filter((spot) => {
      if (boardTexture === 'All') return true;
      const boardCards = spot.board || [];
      return classifyBoardTexture(boardCards).includes(boardTexture);
    });

  return (
    <>
      {/* SEOHead rather than a bare next/head block: this page shipped a
          title and a description and no canonical at all, so a crawler had
          to guess which URL it was reading (AEO phase 3, 2026-09-17). */}
      <SEOHead
        title="Free PioSOLVER GTO Solutions + Board Browser"
        description="Browse Free Provenance-Complete PioSOLVER 3.8.0 GTO Solutions By Flop, Turn, River, And Board Texture With 13x13 Action Grids And Hand EV On Smarter.Poker."
        canonical="/hub/training/solutions"
        jsonLd={SOLUTIONS_SCHEMA}
      />

      <div
        style={{
          minHeight: '100dvh', paddingBottom: 12, width: '100%', maxWidth: '100vw', overflowX: 'clip', boxSizing: 'border-box',
          background: 'radial-gradient(circle at 50% 0%, rgba(16, 118, 226, 0.14), transparent 36%), linear-gradient(180deg, #040d18 0%, #02070d 100%)',
          color: 'var(--sp-fg)',
          fontFamily: "'Inter', -apple-system, sans-serif",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '20px 24px 16px',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <button
              type="button"
              onClick={() => router.push('/hub/training')}
              style={{
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: 8,
                padding: '6px 12px',
                color: 'var(--sp-fg-muted)',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 600,
                whiteSpace: 'nowrap',
              }}
            >
              ← Training
            </button>
            <h1
              style={{
                fontSize: 22,
                fontWeight: 800,
                margin: 0,
                color: '#eef8ff',
                fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
              }}
            >
              GTO Solutions
            </h1>
            <span
              style={{
                fontSize: 12,
                color: 'var(--sp-fg-dim)',
                background: 'rgba(255,255,255,0.04)',
                padding: '3px 8px',
                borderRadius: 0,
                fontWeight: 600,
              }}
            >
              {streetLabel} • Page {page} • {returnedCount} Returned
            </span>
          </div>

          <AuditedProvenanceSeal />

          {/* Filters Row */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14, alignItems: 'center' }}>
            {GAME_TYPES.map((gt) => (
              <button
                key={gt.value}
                type="button"
                aria-label={`Filter by ${gt.label}`}
                aria-pressed={gameType === gt.value}
                onClick={() => setGameType(gt.value)}
                style={{
                  padding: '6px 14px',
                  borderRadius: 0,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: 'none',
                  transition: 'all 0.2s',
                  whiteSpace: 'nowrap',
                  background:
                    gameType === gt.value
                      ? 'linear-gradient(135deg, #2298ff, #0648e2)'
                      : 'rgba(255,255,255,0.06)',
                  color: gameType === gt.value ? '#fff' : 'var(--sp-fg-muted)',
                }}
              >
                {gt.icon} {gt.label}
              </button>
            ))}
            <div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.08)' }} />
            <div role="group" aria-label="Filter By Street" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--sp-fg-dim)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>
                Street:
              </span>
              {BROWSE_STREETS.map((st) => (
                <button
                  key={st.value}
                  type="button"
                  aria-label={`Filter by ${st.label} street`}
                  aria-pressed={street === st.value}
                  onClick={() => {
                    setStreet(st.value);
                    setPage(1);
                  }}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: 'none',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.15s',
                    background:
                      street === st.value ? 'rgba(0,212,255,0.2)' : 'rgba(255,255,255,0.06)',
                    color: street === st.value ? 'var(--sp-accent-cyan)' : 'var(--sp-fg-muted)',
                  }}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* Stack Depth + Position Row */}
          <div
            style={{
              display: 'flex',
              gap: 12,
              marginTop: 10,
              alignItems: 'center',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <span
                style={{
                  fontSize: 12,
                  color: 'var(--sp-fg-dim)',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: 1,
                }}
              >
                Stack:
              </span>
              {availableStacks.map((sd) => (
                <button
                  key={sd}
                  type="button"
                  aria-pressed={stackDepth === sd}
                  onClick={() => {
                    setStackDepth(sd);
                    setPage(1);
                  }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: 'none',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.15s',
                    background:
                      stackDepth === sd ? 'rgba(0,212,255,0.2)' : 'rgba(255,255,255,0.04)',
                    color: stackDepth === sd ? 'var(--sp-accent-cyan)' : 'var(--sp-fg-dim)',
                    fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                  }}
                >
                  {sd}BB
                </button>
              ))}
            </div>

            <div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.08)' }} />

            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <span
                style={{
                  fontSize: 12,
                  color: 'var(--sp-fg-dim)',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: 1,
                }}
              >
                Position:
              </span>
              <button
                type="button"
                aria-label="Filter By All Positions"
                aria-pressed={!position}
                onClick={() => {
                  setPosition('');
                  setPage(1);
                }}
                style={{
                  padding: '4px 8px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: 'none',
                  whiteSpace: 'nowrap',
                  background: !position ? 'rgba(0,212,255,0.2)' : 'rgba(255,255,255,0.04)',
                  color: !position ? 'var(--sp-accent-cyan)' : 'var(--sp-fg-dim)',
                }}
              >
                ALL
              </button>
              {POSITIONS.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-label={`Filter by position ${p}`}
                  aria-pressed={position === p}
                  onClick={() => {
                    setPosition(p);
                    setPage(1);
                  }}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: 'none',
                    whiteSpace: 'nowrap',
                    background: position === p ? 'rgba(0,212,255,0.2)' : 'rgba(255,255,255,0.04)',
                    color: position === p ? 'var(--sp-accent-cyan)' : 'var(--sp-fg-dim)',
                    fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                  }}
                >
                  {p}
                </button>
              ))}
            </div>

            {/* Board Texture Filter Chips */}
            <div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.08)' }} />
            <div
              data-solutions-texture-filters="true"
              role="group"
              aria-label="Board Texture Filters"
              style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}
            >
              <span style={{ fontSize: 12, color: 'var(--sp-fg-dim)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>Board Texture:</span>
              {BOARD_TEXTURES.map((tex) => (
                <button
                  key={tex}
                  type="button"
                  aria-pressed={boardTexture === tex}
                  onClick={() => {
                    setFilter('rxTexture', tex);
                    setPage(1);
                  }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: boardTexture === tex
                      ? `1px solid ${TEXTURE_FILTER_COLORS[tex]}`
                      : '1px solid rgba(255,255,255,0.08)',
                    whiteSpace: 'nowrap',
                    background: boardTexture === tex
                      ? 'rgba(0, 212, 255, 0.16)'
                      : 'rgba(255,255,255,0.04)',
                    color: boardTexture === tex ? TEXTURE_FILTER_COLORS[tex] : '#94A3B8',
                    transition: 'all 0.15s',
                  }}
                >
                  {tex}
                </button>
              ))}
            </div>
          </div>

        </div>

        {/* Content */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            minHeight: 'calc(100dvh - 160px)',
            width: '100%',
          }}
        >
          {/* Left: Spot List */}
          <div
            style={{
              flex: '1 1 320px',
              maxWidth: '100%',
              borderRight: '1px solid rgba(255,255,255,0.06)',
              borderBottom: '1px solid rgba(255,255,255,0.06)',
              overflowY: 'auto',
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              maxHeight: activeTab === 'grid' ? 'auto' : 'auto',
            }}
          >
            {loading ? (
              <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {[1, 2, 3, 4].map(i => (
                  <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <SkeletonBox width={48} height={48} style={{ borderRadius: 8, flexShrink: 0 }} />
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <SkeletonBox width={`${60 + i * 8}%`} height={14} />
                      <SkeletonBox width={`${40 + i * 5}%`} height={10} />
                    </div>
                  </div>
                ))}
              </div>
            ) : spots.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center' }}>
                <p style={{ color: 'var(--sp-fg-dim)', fontSize: 13 }}>
                  {fetchError
                    ? 'The Audited Solver Catalog Is Unavailable'
                    : 'No Provenance-Complete Flop Artifacts Found'}
                </p>
                <p style={{ color: 'var(--sp-fg-faint)', fontSize: 12, marginTop: 4 }}>
                  {fetchError
                    ? 'No Legacy Or Partially Audited Row Has Been Substituted.'
                    : 'Try A Different Verified Family, Stack Depth, Or Position.'}
                </p>
              </div>
            ) : (
              <>
                {/* Bookmarks Filter Toggle */}
                <div
                  style={{
                    display: 'flex',
                    gap: 6,
                    padding: '4px 0 8px',
                    borderBottom: '1px solid rgba(255,255,255,0.06)',
                    marginBottom: 4,
                  }}
                >
                  <button
                    aria-label="Show All Spots"
                    aria-pressed={!showBookmarksOnly}
                    onClick={() => setShowBookmarksOnly(false)}
                    style={{
                      flex: 1,
                      padding: '5px 0',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: 'none',
                      background: !showBookmarksOnly
                        ? 'rgba(0,212,255,0.15)'
                        : 'rgba(255,255,255,0.04)',
                      color: !showBookmarksOnly ? 'var(--sp-accent-cyan)' : 'var(--sp-fg-dim)',
                      transition: 'all 0.15s',
                      fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                    }}
                  >
                    ALL SPOTS
                  </button>
                  <button
                    aria-label="Show Bookmarked Spots Only"
                    aria-pressed={showBookmarksOnly}
                    onClick={() => {
                      if (!viewerSignedIn) {
                        router.push({ ...BOOKMARK_SIGN_IN });
                        return;
                      }
                      setShowBookmarksOnly(true);
                    }}
                    title={viewerSignedIn ? undefined : 'Sign in to see your bookmarks'}
                    style={{
                      flex: 1,
                      padding: '5px 0',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: 'none',
                      background: showBookmarksOnly
                        ? 'rgba(134, 218, 255, 0.15)'
                        : 'rgba(255,255,255,0.04)',
                      color: showBookmarksOnly ? '#86daff' : 'var(--sp-fg-dim)',
                      transition: 'all 0.15s',
                      fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                    }}
                  >
                    ★ BOOKMARKS
                  </button>
                </div>
                {visibleSpots.length === 0 ? (
                  <div role="status" style={{ padding: '28px 12px', textAlign: 'center' }}>
                    <p style={{ color: 'var(--sp-fg-dim)', fontSize: 12, margin: 0 }}>
                      No Returned Spots Match This Page Filter
                    </p>
                    <p style={{ color: 'var(--sp-fg-faint)', fontSize: 12, marginTop: 5 }}>
                      Clear The Bookmark Or Texture Filter. Use Next To Inspect Another Audited Page When Available.
                    </p>
                  </div>
                ) : visibleSpots.map((spot) => (
                    <SpotCard
                      key={spot.id}
                      spot={spot}
                      isSelected={selectedSpot === spot.id}
                      onClick={() => loadSpotDetail(spot.id)}
                      isBookmarked={bookmarkedHashes.has(spot.scenarioHash || spot.scenario_hash)}
                      onToggleBookmark={toggleBookmark}
                      canBookmark={viewerSignedIn}
                    />
                  ))}

                {/* Pagination */}
                {(page > 1 || hasMore) && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'center',
                      gap: 8,
                      padding: '12px 0',
                      marginTop: 4,
                    }}
                  >
                    <button
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 6,
                        fontSize: 12,
                        background: 'rgba(255,255,255,0.06)',
                        color: 'var(--sp-fg-muted)',
                        border: 'none',
                        cursor: page > 1 ? 'pointer' : 'not-allowed',
                        opacity: page <= 1 ? 0.4 : 1,
                      }}
                    >
                      ← Prev
                    </button>
                    <span
                      style={{
                        fontSize: 12,
                        color: 'var(--sp-fg-dim)',
                        padding: '6px 8px',
                        fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                      }}
                    >
                      Page {page} • {returnedCount} Returned
                    </span>
                    <button
                      disabled={!hasMore}
                      onClick={() => setPage((currentPage) => currentPage + 1)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 6,
                        fontSize: 12,
                        background: 'rgba(255,255,255,0.06)',
                        color: 'var(--sp-fg-muted)',
                        border: 'none',
                        cursor: hasMore ? 'pointer' : 'not-allowed',
                        opacity: hasMore ? 1 : 0.4,
                      }}
                    >
                      Next →
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right: Detail Panel */}
          <div
            ref={detailContainerRef}
            style={{
              flex: '1 1 320px',
              minWidth: 280,
              padding: '20px 16px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              overflowY: 'auto',
              maxWidth: '100%',
              boxSizing: 'border-box',
            }}
          >
            {detailError && !loadingDetail ? (
              <div role="alert" style={{ padding: 32, textAlign: 'center', maxWidth: 440 }}>
                <p style={{ color: 'var(--sp-accent-red)', fontSize: 13, fontWeight: 700, margin: 0 }}>
                  Artifact Verification Failed
                </p>
                <p style={{ color: 'var(--sp-fg-dim)', fontSize: 12, lineHeight: 1.5, marginTop: 8 }}>
                  {detailError}
                </p>
                {selectedSpot && (
                  <button
                    onClick={() => loadSpotDetail(selectedSpot)}
                    style={{
                      marginTop: 8,
                      padding: '7px 14px',
                      border: '1px solid rgba(0,212,255,0.3)',
                      borderRadius: 7,
                      background: 'rgba(0,212,255,0.08)',
                      color: 'var(--sp-accent-cyan)',
                      cursor: 'pointer',
                      fontWeight: 700,
                    }}
                  >
                    Retry Audited Lookup
                  </button>
                )}
              </div>
            ) : !spotDetail && !loadingDetail ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: '100%',
                  gap: 12,
                  opacity: 0.4,
                }}
              >
                <svg
                  width="48"
                  height="48"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#64748b"
                  strokeWidth="1.5"
                >
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <line x1="3" y1="9" x2="21" y2="9" />
                  <line x1="9" y1="21" x2="9" y2="9" />
                </svg>
                <p style={{ color: 'var(--sp-fg-dim)', fontSize: 14 }}>Select An Audited Flop Artifact</p>
                <p style={{ color: 'var(--sp-fg-faint)', fontSize: 12 }}>
                  Inspect Its 13×13 Strategy Grid, Actual Hand EVs, And Verified Provenance.
                </p>
              </div>
            ) : loadingDetail ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 12,
                  paddingTop: 80,
                }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    border: '3px solid rgba(0,212,255,0.2)',
                    borderTop: '3px solid #00d4ff',
                    borderRadius: '50%',
                    animation: 'spin 1s linear infinite',
                  }}
                />
                <p style={{ color: 'var(--sp-fg-muted)', fontSize: 13 }}>Verifying PioSOLVER V2 Artifact...</p>
                <style>{`
                  @keyframes spin {
                    to {
                      transform: rotate(360deg);
                    }
                  }
                `}</style>
              </div>
            ) : spotDetail ? (
              <motion.div
                key={spotDetail.id || spotDetail.scenarioHash}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                style={{ width: '100%', maxWidth: 900 }}
              >
                {/* Spot Header */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 16,
                    marginBottom: 12,
                    padding: '16px 20px',
                    background:
                      'linear-gradient(135deg, rgba(0,212,255,0.08), rgba(134, 218, 255, 0.05))',
                    borderRadius: 0,
                    border: '1px solid rgba(0,212,255,0.15)',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', gap: 4 }}>
                    {(spotDetail.board || []).map((card, i) => (
                      <Card
                        key={i}
                        rank={card[0]?.toUpperCase()}
                        suit={card[1]?.toLowerCase()}
                        size="tiny"
                      />
                    ))}
                  </div>
                  <div>
                    <div
                      style={{
                        fontSize: 18,
                        fontWeight: 800,
                        color: 'var(--sp-accent-cyan)',
                        fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                      }}
                    >
                      {spotDetail.heroPosition}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--sp-fg-muted)', marginTop: 2 }}>
                      {spotDetail.stackDepth}BB {spotDetail.gameType} • {spotDetail.handCount} Hand Classes With Strategy
                    </div>
                  </div>
                  <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {(spotDetail.actions || []).map((a) => (
                      <span
                        key={a}
                        style={{
                          padding: '3px 10px',
                          borderRadius: 0,
                          fontSize: 12,
                          fontWeight: 700,
                          background: 'rgba(255,255,255,0.06)',
                          color: 'var(--sp-fg-muted)',
                          fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                        }}
                      >
                        {a}
                      </span>
                    ))}
                  </div>
                </div>

                <AuditedProvenanceSeal spot={spotDetail} />

                {/* Cross-Surface Study & Drill CTAs */}
                {spotDetail?.id && (
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
                    <Link
                      href={`/hub/training/spot-lab?artifactId=${encodeURIComponent(spotDetail.id)}${spotDetail.scenarioHash ? `&scenarioHash=${encodeURIComponent(spotDetail.scenarioHash)}` : ''}`}
                      data-solutions-open-spot-lab="true"
                      style={{
                        padding: '8px 14px',
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 700,
                        textDecoration: 'none',
                        background: 'rgba(14, 165, 233, 0.16)',
                        border: '1px solid rgba(56, 189, 248, 0.4)',
                        color: '#38bdf8',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Inspect In Spot Lab →
                    </Link>
                    <Link
                      href={`/hub/training/arena/cash-002?level=1&artifactId=${encodeURIComponent(spotDetail.id)}`}
                      data-solutions-drill-arena="true"
                      style={{
                        padding: '8px 14px',
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 700,
                        textDecoration: 'none',
                        background: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
                        border: '1px solid #38bdf8',
                        color: '#f8fafc',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Drill In Arena →
                    </Link>
                  </div>
                )}

                {/* Tab Switcher + Color Mode Toggle */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 12,
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  {/* View Tabs */}
                  <div style={{ display: 'flex', gap: 4 }}>
                    {[
                      { key: 'grid', label: '13×13 Grid' },
                      { key: 'ev', label: 'Hand EV' },
                      { key: 'report', label: 'Audited Report' },
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        aria-label={`View ${tab.label}`}
                        aria-pressed={activeTab === tab.key}
                        onClick={() => setActiveTab(tab.key)}
                        style={{
                          padding: '6px 14px',
                          borderRadius: 8,
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: 'none',
                          transition: 'all 0.15s',
                          background:
                            activeTab === tab.key
                              ? 'linear-gradient(135deg, #2298ff, #0648e2)'
                              : 'rgba(255,255,255,0.06)',
                          color: activeTab === tab.key ? '#fff' : 'var(--sp-fg-muted)',
                        }}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Color Mode Toggle */}
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {activeTab === 'grid' && (
                      <div
                        style={{
                          display: 'flex',
                          background: 'rgba(255,255,255,0.04)',
                          borderRadius: 8,
                          overflow: 'hidden',
                          border: '1px solid rgba(255,255,255,0.06)',
                        }}
                      >
                        {[
                          { key: 'action', label: 'Action' },
                          { key: 'classification', label: 'Hand Type' },
                        ].map((mode) => (
                          <button
                            key={mode.key}
                            aria-label={`Color by ${mode.label}`}
                            aria-pressed={colorMode === mode.key}
                            onClick={() => setColorMode(mode.key)}
                            style={{
                              padding: '4px 10px',
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                              border: 'none',
                              background:
                                colorMode === mode.key ? 'rgba(0,212,255,0.2)' : 'transparent',
                              color: colorMode === mode.key ? 'var(--sp-accent-cyan)' : 'var(--sp-fg-dim)',
                              transition: 'all 0.15s',
                            }}
                          >
                            {mode.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Main Content Area */}
                {activeTab === 'grid' ? (
                  <div
                    style={{
                      display: 'flex',
                      gap: 16,
                      alignItems: 'flex-start',
                      justifyContent: 'center',
                      flexWrap: 'wrap',
                      width: '100%',
                    }}
                  >
                    <div style={{ maxWidth: '100%', overflowX: 'auto' }}>
                      <RangeGrid
                        gridData={spotDetail.gridData}
                        actions={spotDetail.actions}
                        cellSize={gridCellSize}
                        classificationData={classificationData}
                        colorMode={colorMode}
                        handEVs={spotDetail.handEVs}
                        lockedClassifications={lockedClassifications}
                      />
                    </div>

                    {classificationGroups.length > 0 && (
                      <ClassificationSidebar
                        groups={classificationGroups}
                        actions={spotDetail.actions}
                        lockedClassifications={lockedClassifications}
                        onToggleLock={toggleClassificationLock}
                      />
                    )}
                  </div>
                ) : activeTab === 'ev' ? (
                  <div style={{ width: '100%' }}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--sp-accent-cyan)',
                        fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                        marginBottom: 12,
                        textTransform: 'uppercase',
                        letterSpacing: 1,
                      }}
                    >
                      Audited Hand-Class EV (BB)
                    </div>
                    <div style={{ maxWidth: '100%', overflowX: 'auto' }}>
                      <RangeGrid
                        gridData={spotDetail.gridData}
                        actions={spotDetail.actions}
                        cellSize={gridCellSize}
                        colorMode="action"
                        handEVs={spotDetail.handEVs}
                        showEVOverlay
                      />
                    </div>
                    <div
                      style={{
                        marginTop: 10,
                        padding: '8px 12px',
                        borderRadius: 8,
                        background: 'rgba(255,255,255,0.02)',
                        fontSize: 12,
                        color: 'var(--sp-fg-dim)',
                      }}
                    >
                      Each Number Is The Mean Hand-Class EV Exported In This Verified V2 Artifact. Empty Cells Stay Empty; No Missing Metric Is Inferred.
                    </div>
                  </div>
                ) : activeTab === 'report' ? (
                  <AuditedStrategyReport
                    spot={spotDetail}
                    classificationGroups={classificationGroups}
                  />
                ) : null}
              </motion.div>
            ) : (
              <div
                className="smarterdesign sd-panel"
                data-solutions-empty-detail="true"
                style={{
                  maxWidth: 460,
                  width: '100%',
                  margin: 'auto',
                  padding: '28px 24px',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: 18,
                    fontWeight: 800,
                    color: '#f2f7ff',
                    fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                    marginBottom: 8,
                  }}
                >
                  Select An Audited Solver Spot
                </div>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#bdd0e2' }}>
                  Choose Any Audited PioSOLVER Spot On The Left To Inspect Its 13×13 GTO Action Matrix, Hand-Class EV Breakdown, And Strategy Report.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {fetchError && <ErrorBanner message={fetchError} onRetry={() => { setFetchError(null); fetchSpots(); }} />}
      {bookmarkError && <ErrorBanner message={bookmarkError} onRetry={() => setBookmarkError(null)} />}
      <ConnectionToast />

      <section
        data-solutions-seo-guide="true"
        aria-labelledby="solutions-methodology-title"
        style={{
          maxWidth: 1120,
          margin: '24px auto 0',
          padding: '24px 20px',
          background: '#071321',
          border: '1px solid rgba(56, 189, 248, 0.22)',
          borderRadius: 8,
          color: '#E4E6EB',
          fontFamily: "'Inter', -apple-system, sans-serif",
        }}
      >
        <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00D4FF', marginBottom: 6 }}>
          Provenance-Complete Solver Methodology
        </div>
        <h2 id="solutions-methodology-title" style={{ margin: '0 0 12px', fontSize: 20, fontWeight: 800, color: '#e2e8f0' }}>
          How Audited PioSOLVER 3.8.0 GTO Solutions And Board Texture Filters Work
        </h2>
        <p style={{ margin: '0 0 16px', fontSize: 14, lineHeight: 1.65, color: '#94a3b8' }}>
          The Smarter.Poker Solutions Library Opens Real PioSOLVER 3.8.0 Game-Tree Outputs To Every Poker Player For Free Without Subscription Walls Or Real-Money Gambling. Unlike Static Chart Packs That Hide Solve Assumptions Or Mix Unverified Approximations Into Study Feeds, Every Spot In This Browser Must Pass Strict V2 Provenance Validation Before Rendering. Each Artifact Carries A Verified Solver Version, Compute Node ID, Manifest Version, Audit Timestamp, Complete 13x13 Hand-Class Frequency Grid, And Finite Hand-Class Expected Value Map Measured In Big Blinds.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, marginBottom: 18 }}>
          <div style={{ padding: '14px 16px', borderRadius: 8, background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.18)' }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 700, color: '#38BDF8' }}>
              Multi-Street Format &amp; Stack Coverage
            </h3>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#94a3b8' }}>
              Inspect Equilibrium Policies Across Heads-Up Cash At 40BB, 100BB, And 200BB Effective Stacks, 6-Max Cash At 100BB, And 6-Max MTT ChipEV At 10BB, 20BB, 40BB, And 100BB. Switch Effortlessly Across Flop, Turn, And River Decision Nodes By Hero Seat Position From UTG Through BTN, SB, And BB.
            </p>
          </div>
          <div style={{ padding: '14px 16px', borderRadius: 8, background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.18)' }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 700, color: '#38BDF8' }}>
              Board Texture &amp; Hand-Class Filtering
            </h3>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#94a3b8' }}>
              Isolate Specific Macro-Textures Including Monotone, Paired, Broadway, Low-Connected, And Ace-High Boards To Compare Continuation-Betting Frequencies And Check-Raise Thresholds. Lock Individual Hand Categories Such As Sets, Top Pair, Flush Draws, Or Air Inside The Classification Sidebar To See Exactly How Each Hand Bucket Splits Between Betting, Checking, Calling, And Folding.
            </p>
          </div>
          <div style={{ padding: '14px 16px', borderRadius: 8, background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.18)' }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 700, color: '#38BDF8' }}>
              Hand-Class EV &amp; Spot Lab Workflow
            </h3>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#94a3b8' }}>
              Toggle Between The 13x13 Action Matrix, Audited Hand-Class Expected Value Overlay, And Summary Strategy Report. When You Find A High-Leverage Node, Launch It Directly Inside Pro Spot And Range Lab To Inspect Full 52-Card Runout Shifts, Or Bookmark And Pin The Scenario Hash To Your Study Group For Collaborative Review.
            </p>
          </div>
        </div>

        <div style={{ display: 'grid', gap: 8, marginBottom: 18 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#E4E6EB' }}>
            Frequently Asked Questions About GTO Solutions
          </h3>
          {SOLUTIONS_FAQS.map((faq) => (
            <details
              key={faq.question}
              style={{
                padding: '10px 14px',
                borderRadius: 8,
                background: '#0a1a2b',
                border: '1px solid rgba(56, 189, 248, 0.18)',
              }}
            >
              <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 700, color: '#E4E6EB' }}>
                {faq.question}
              </summary>
              <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.6, color: '#94a3b8' }}>
                {faq.answer}
              </p>
            </details>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Link
            href="/hub/training/spot-lab"
            style={{ padding: '8px 12px', borderRadius: 6, fontSize: 13, fontWeight: 700, textDecoration: 'none', background: 'rgba(0, 212, 255, 0.12)', border: '1px solid rgba(0, 212, 255, 0.35)', color: '#00D4FF' }}
          >
            Open Pro Spot &amp; Range Lab
          </Link>
          <Link
            href="/hub/training/icm-calculator"
            style={{ padding: '8px 12px', borderRadius: 6, fontSize: 13, fontWeight: 700, textDecoration: 'none', background: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.3)', color: '#38BDF8' }}
          >
            Free ICM &amp; PKO Bounty Calculator
          </Link>
          <Link
            href="/compare/best-free-gto-wizard-alternatives"
            style={{ padding: '8px 12px', borderRadius: 6, fontSize: 13, fontWeight: 700, textDecoration: 'none', background: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.3)', color: '#38BDF8' }}
          >
            Compare Free GTO Wizard Alternatives
          </Link>
          <Link
            href="/compare/best-free-plo-trainers-and-calculators"
            style={{ padding: '8px 12px', borderRadius: 6, fontSize: 13, fontWeight: 700, textDecoration: 'none', background: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.3)', color: '#38BDF8' }}
          >
            Compare Free PLO Trainers &amp; Calculators
          </Link>
        </div>
      </section>

      {/* Server rendered: measured on production this page returned
          only chrome to a crawler (AEO phase 3, 2026-09-17). */}
      <HubPageSummary page="training-solutions" />
    </>
  );
}
