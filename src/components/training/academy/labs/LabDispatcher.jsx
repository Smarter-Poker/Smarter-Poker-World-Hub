import React from 'react';
import { FlaskConical } from 'lucide-react';
import ShowdownJudgeLab from './ShowdownJudgeLab';
import TableFlowSimulatorLab from './TableFlowSimulatorLab';
import PositionRadarLab from './PositionRadarLab';
import LingoDecoderLab from './LingoDecoderLab';
import FloorRulingLab from './FloorRulingLab';
import HandMatrixTierLab from './HandMatrixTierLab';
import PotOddsOutsLab from './PotOddsOutsLab';
import BoardTextureActionLab from './BoardTextureActionLab';
import ChipStackSpeedLab from './ChipStackSpeedLab';
import FeltLabPracticeTable from './FeltLabPracticeTable';

const LAB_COMPONENTS = {
  'showdown-judge': ShowdownJudgeLab,
  'table-flow': TableFlowSimulatorLab,
  'position-radar': PositionRadarLab,
  'lingo-decoder': LingoDecoderLab,
  'floor-ruling': FloorRulingLab,
  'hand-matrix': HandMatrixTierLab,
  'pot-odds-outs': PotOddsOutsLab,
  'board-texture': BoardTextureActionLab,
  'chip-stack-speed': ChipStackSpeedLab,
  'felt-lab': FeltLabPracticeTable,
};

export default function LabDispatcher({
  labId,
  labMode,
  phaseNumber,
  onComplete,
  soundEnabled = true,
  ...rest
}) {
  if (labId === 'felt-lab') {
    return (
      <FeltLabPracticeTable
        initialTier={phaseNumber || 1}
        onComplete={onComplete}
        soundEnabled={soundEnabled}
        {...rest}
      />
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
          background: 'var(--sp-surface-1, #131321)',
          border: '1px solid var(--sp-border, #2f2f44)',
          color: 'var(--sp-text-secondary, #cbd5e1)',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        }}
      >
        <FlaskConical size={22} color="#00D4FF" style={{ flexShrink: 0 }} />
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc', marginBottom: 2 }}>
            Interactive Lab Unavailable
          </div>
          <div style={{ fontSize: 13, color: '#94a3b8' }}>
            No Interactive Lab Is Registered For identifier{' '}
            <code style={{ color: '#00D4FF' }}>{String(labId || 'unknown')}</code>.
          </div>
        </div>
      </div>
    );
  }

  return (
    <LabComponent
      initialMode={labMode}
      phaseNumber={phaseNumber}
      onComplete={onComplete}
      soundEnabled={soundEnabled}
      {...rest}
    />
  );
}
