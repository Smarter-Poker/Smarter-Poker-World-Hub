import React from 'react';
import referenceStyles from '../AcademyReference.module.css';
import dynamic from 'next/dynamic';
import { useAuthUser } from '../../../../lib/authUtils';
import { FlaskConical, Loader2 } from 'lucide-react';

const AcademyInlineVideoButton = dynamic(
  () => import('../AcademyInlineVideoButton'),
  { ssr: false }
);

function LabLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        width: '100%',
        maxWidth: 760,
        margin: '0 auto',
        padding: 28,
        borderRadius: 8,
        background: '#0B1220',
        border: '1px solid rgba(0, 212, 255, 0.28)',
        color: '#CBD5E1',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        minHeight: 180,
      }}
    >
      <Loader2 size={20} color="#00D4FF" aria-hidden="true" />
      <span style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 700 }}>Loading Interactive Lab...</span>
    </div>
  );
}

const dynamicLab = (loader) =>
  dynamic(loader, {
    ssr: false,
    loading: () => <LabLoadingFallback />,
  });

const LAB_COMPONENTS = {
  'showdown-judge': dynamicLab(() => import('./ShowdownJudgeLab')),
  'table-flow': dynamicLab(() => import('./TableFlowSimulatorLab')),
  'position-radar': dynamicLab(() => import('./PositionRadarLab')),
  'lingo-decoder': dynamicLab(() => import('./LingoDecoderLab')),
  'floor-ruling': dynamicLab(() => import('./FloorRulingLab')),
  'hand-matrix': dynamicLab(() => import('./HandMatrixTierLab')),
  'pot-odds-outs': dynamicLab(() => import('./PotOddsOutsLab')),
  'board-texture': dynamicLab(() => import('./BoardTextureActionLab')),
  'chip-stack-speed': dynamicLab(() => import('./ChipStackSpeedLab')),
  'felt-lab': dynamicLab(() => import('./FeltLabPracticeTable')),
  'plo-variant-trap': dynamicLab(() => import('./PloVariantTrapLab')),
  'villain-story': dynamicLab(() => import('./VillainStoryLab')),
};

const LAB_DEMO_VIDEO_SLUGS = {
  'felt-lab': 'lab-demo-felt-lab-training-wheels',
  'showdown-judge': 'lab-demo-showdown-judge-speed-arena',
  'chip-stack-speed': 'lab-demo-chip-stack-five-second-count',
  'table-flow': 'lab-demo-six-max-orbit-simulator',
  'position-radar': 'lab-demo-position-radar-drill',
  'lingo-decoder': 'lab-demo-lingo-decoder-challenge',
  'floor-ruling': 'lab-demo-floor-director-ruling-quiz',
  'hand-matrix': 'lab-demo-hand-matrix-snap-drill',
  'pot-odds-outs': 'lab-demo-pot-odds-rule-of-4-and-2',
  'board-texture': 'flop-textures-and-range-advantage',
  'plo-variant-trap': 'omaha-two-cards',
  'villain-story': 'semi-bluffs-blockers-and-river-reads',
};

export default function LabDispatcher({
  labId,
  labMode,
  phaseNumber,
  packId = null,
  spotId = null,
  onComplete,
  soundEnabled = true,
  ...rest
}) {
  const { user, loading } = useAuthUser();
  const scoreOwner = user?.id || null;
  const demoSlug = LAB_DEMO_VIDEO_SLUGS[labId] || null;

  if (labId === 'felt-lab') {
    const FeltLabComponent = LAB_COMPONENTS['felt-lab'];
    return (
      <div className={referenceStyles.reference} data-academy-lab={labId} style={{ display: 'grid', gap: 10 }}>
        {demoSlug && (
          <AcademyInlineVideoButton slug={demoSlug} label="Watch Club Arena Demo" />
        )}
        <FeltLabComponent
          initialTier={phaseNumber || 1}
          initialPack={packId}
          initialSpot={spotId}
          onComplete={onComplete}
          soundEnabled={soundEnabled}
          {...rest}
        />
      </div>
    );
  }

  const LabComponent = LAB_COMPONENTS[labId];

  if (!LabComponent) {
    return (
      <div
        role="status"
        style={{
          width: '100%',
          maxWidth: 720,
          margin: '0 auto',
          padding: 20,
          borderRadius: 8,
          background: '#0B1220',
          border: '1px solid rgba(56, 189, 248, 0.28)',
          color: '#CBD5E1',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <FlaskConical size={22} color="#00D4FF" style={{ flexShrink: 0 }} aria-hidden="true" />
        <div>
          <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 800, color: '#F8FAFC', marginBottom: 2 }}>
            Interactive Lab Unavailable
          </div>
          <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', color: '#94A3B8' }}>
            No Interactive Lab Is Registered For Identifier{' '}
            <code style={{ color: '#00D4FF' }}>{String(labId || 'unknown')}</code>.
          </div>
        </div>
      </div>
    );
  }

  if (loading) return <LabLoadingFallback />;

  return (
    <div className={referenceStyles.reference} data-academy-lab={labId} style={{ display: 'grid', gap: 10 }}>
      {demoSlug && (
        <AcademyInlineVideoButton slug={demoSlug} label="Watch Club Arena Demo" />
      )}
      <LabComponent
        key={scoreOwner || 'guest'}
        scoreOwner={scoreOwner}
        initialMode={labMode}
        phaseNumber={phaseNumber}
        onComplete={onComplete}
        soundEnabled={soundEnabled}
        {...rest}
      />
    </div>
  );
}
