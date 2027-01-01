import React, { Suspense, lazy } from 'react';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const ArenaCounterfactualWhyPanel = lazy(() => import('./ArenaCounterfactualWhyPanel'));

const HAND_CLASS_TOKEN_RE = /\b(AA|KK|QQ|JJ|TT|99|88|77|66|55|44|33|22|[AKQJT98765432]{2}[so])\b/g;

function renderTextWithHandClassPills(text, onHighlightHandClass) {
  const str = String(text ?? '');
  if (!onHighlightHandClass || !str) return str;
  const parts = str.split(HAND_CLASS_TOKEN_RE);
  if (parts.length <= 1) return str;
  return parts.map((part, idx) => {
    if (idx % 2 === 1) {
      return (
        <button
          key={`${part}-${idx}`}
          type="button"
          data-jarvis-hand-pill={part}
          onClick={() => onHighlightHandClass(part)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            margin: '0 2px',
            padding: '1px 6px',
            borderRadius: 4,
            background: 'rgba(14, 165, 233, 0.2)',
            border: '1px solid rgba(56, 189, 248, 0.55)',
            color: '#38bdf8',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            verticalAlign: 'baseline',
          }}
          title={`Highlight ${part} on 13x13 Solver Matrix`}
        >
          {part}
        </button>
      );
    }
    return <React.Fragment key={`txt-${idx}`}>{part}</React.Fragment>;
  });
}

/**
 * Code-split Trust Provenance Drawer + Ask Jarvis "Why" Panel +
 * All-Action EV Comparison Strip + Bluff-Catcher Indifference Boundary Inspector.
 * Strictly obeys #SMARTERDESIGN (zero purple/gold/amber, borderRadius <= 8, fontSize >= 12).
 */
export default function ArenaTrustAndJarvisDrawer({
  showTrust,
  showJarvis,
  loadingMatrix,
  matrixPayload,
  onCloseTrust,
  onCloseJarvis,
  onOpenSpotLab,
  onHighlightHandClass = null,
  heroHand = '',
  heroCards = null,
  boardCards = null,
  options = null,
  gtoFrequencies = null,
  actionEVs = null,
  chosenActionId = '',
  bestActionId = '',
}) {
  if (!showTrust && !showJarvis) return null;

  const prov = matrixPayload?.provenance || null;
  const why = matrixPayload?.why || null;
  const actionEvs = Array.isArray(why?.actionEvSummary) ? why.actionEvSummary : [];
  const boundary = why?.bluffCatcherBoundary || null;

  return (
    <div style={{ display: 'grid', gap: 10, marginTop: 10 }} data-arena-trust-jarvis="true">
      {showTrust && (
        <section
          role="region"
          aria-label="Verified PioSOLVER Provenance"
          data-training-trust-drawer="true"
          data-trust-provenance-drawer="true"
          style={{
            background: 'rgba(15, 23, 42, 0.94)',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            borderRadius: 8,
            padding: 12,
            color: '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong style={{ fontSize: 13, color: '#38bdf8' }}>Verified PioSOLVER 3.8.0 Provenance</strong>
            <button
              type="button"
              onClick={onCloseTrust}
              style={{
                background: 'rgba(30, 41, 59, 0.9)',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                borderRadius: 6,
                color: '#e2e8f0',
                fontSize: 12,
                minHeight: 44,
                minWidth: 44,
                padding: '6px 12px',
                cursor: 'pointer',
              }}
            >
              Close
            </button>
          </div>
          {loadingMatrix && !prov ? (
            <p style={{ margin: 0, fontSize: 12, color: '#cbd5e1' }}>Loading Provenance Seal...</p>
          ) : prov ? (
            <div style={{ display: 'grid', gap: 6, fontSize: 12, color: '#e2e8f0' }}>
              <div>
                <strong>Engine:</strong> {prov.solverVersion || 'PioSOLVER 3.8.0'} · <strong>Host:</strong> {prov.machineId || 'M1/M2'} · <strong>Objective:</strong> {String(prov.objective || 'cash_ev').toUpperCase()}
              </div>
              <div>
                <strong>Pot:</strong> {prov.potBb ?? '--'} BB · <strong>Stack:</strong> {prov.effStackBb ?? '--'} BB · <strong>Rake:</strong> {prov.rakePct ?? 0}% (Cap {prov.rakeCapBb ?? 0} BB) · <strong>Node:</strong> {prov.nodePath || 'r:0'}
              </div>
              {prov.icmModelId && (
                <div style={{ color: '#a5dcfb' }}>
                  <strong>Verified ICM Snapshot:</strong> {prov.icmModelId}
                </div>
              )}
              {prov.nodelockSummary && (
                <div style={{ color: '#38bdf8' }}>
                  <strong>Node-Lock Profile:</strong> {prov.nodelockSummary}
                </div>
              )}
              <div style={{ fontSize: 12, color: '#94a3b8', wordBreak: 'break-all' }}>
                <strong>Artifact SHA-256:</strong> {prov.sourceArtifactChecksum ? `${String(prov.sourceArtifactChecksum).slice(0, 32)}...` : 'Sealed'}
              </div>
              {onOpenSpotLab && prov.artifactId && (
                <div style={{ marginTop: 4 }}>
                  <button
                    type="button"
                    onClick={() => onOpenSpotLab(prov.artifactId)}
                    style={{
                      background: 'rgba(14, 165, 233, 0.2)',
                      border: '1px solid rgba(56, 189, 248, 0.55)',
                      borderRadius: 6,
                      color: '#38bdf8',
                      fontSize: 12,
                      fontWeight: 600,
                      minHeight: 44,
                      padding: '8px 14px',
                      cursor: 'pointer',
                    }}
                  >
                    Open Full Node In Spot Lab
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: 12, color: '#cbd5e1' }}>
              Provenance Record Loads For Validated PioSOLVER Nodes.
            </p>
          )}
          <Suspense
            fallback={(
              <div style={{ marginTop: 10, fontSize: 12, color: '#94a3b8' }}>
                Loading Counterfactual Blocker &amp; Equity Analysis...
              </div>
            )}
          >
            <ArenaCounterfactualWhyPanel
              matrixPayload={matrixPayload}
              heroHand={heroHand}
              heroCards={heroCards}
              boardCards={boardCards}
              options={options}
              gtoFrequencies={gtoFrequencies}
              actionEVs={actionEVs}
              chosenActionId={chosenActionId}
              bestActionId={bestActionId}
            />
          </Suspense>
        </section>
      )}

      {showJarvis && (
        <section
          role="region"
          aria-label="Ask Jarvis Deterministic Solver Reasoning"
          data-jarvis-why-drawer="true"
          style={{
            background: 'rgba(15, 23, 42, 0.94)',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            borderRadius: 8,
            padding: 12,
            color: '#f8fafc',
            display: 'grid',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 13, color: '#a5dcfb' }}>Ask Jarvis: Deterministic Solver Reasoning</strong>
            <button
              type="button"
              onClick={onCloseJarvis}
              style={{
                background: 'rgba(30, 41, 59, 0.9)',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                borderRadius: 6,
                color: '#e2e8f0',
                fontSize: 12,
                minHeight: 44,
                minWidth: 44,
                padding: '6px 12px',
                cursor: 'pointer',
              }}
            >
              Close
            </button>
          </div>

          {loadingMatrix && !why ? (
            <p style={{ margin: 0, fontSize: 12, color: '#cbd5e1' }}>Computing Exact Solver Breakdown...</p>
          ) : why ? (
            <>
              {actionEvs.length > 0 && (
                <div
                  data-all-action-ev-strip="true"
                  style={{
                    background: 'rgba(30, 41, 59, 0.72)',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    borderRadius: 8,
                    padding: 10,
                    display: 'grid',
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8' }}>
                    All-Action EV Comparison ({why.holding ? why.holding.join(' ') : 'Range Average'})
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 6 }}>
                    {actionEvs.map((act) => (
                      <div
                        key={act.id}
                        style={{
                          background: act.isBest ? 'rgba(56, 189, 248, 0.16)' : 'rgba(15, 23, 42, 0.75)',
                          border: `1px solid ${act.isBest ? 'rgba(56, 189, 248, 0.55)' : 'rgba(148, 163, 184, 0.25)'}`,
                          borderRadius: 6,
                          padding: '6px 8px',
                          fontSize: 12,
                        }}
                      >
                        <div style={{ fontWeight: 700, color: '#f8fafc' }}>{act.label}</div>
                        <div style={{ color: '#cbd5e1' }}>Freq: {act.frequencyPct}%</div>
                        <div style={{ color: act.isBest ? '#a5dcfb' : '#f87171', fontWeight: 600 }}>
                          EV: {act.evBb >= 0 ? `+${act.evBb}` : act.evBb} BB ({act.evDeltaBb === 0 ? 'Best' : `${act.evDeltaBb} BB`})
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {boundary && (
                <div
                  data-bluff-catcher-boundary="true"
                  style={{
                    background: 'rgba(30, 41, 59, 0.72)',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    borderRadius: 8,
                    padding: 10,
                    display: 'grid',
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8' }}>
                    Bluff-Catcher Indifference Boundary
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 12, color: '#e2e8f0' }}>
                    <span>Pure Call: <strong style={{ color: '#a5dcfb' }}>{boundary.pureCallPct}%</strong></span>
                    <span>0-EV Mixed Boundary: <strong style={{ color: '#38bdf8' }}>{boundary.indifferentMixedPct}%</strong></span>
                    <span>Pure Fold: <strong style={{ color: '#f87171' }}>{boundary.pureFoldPct}%</strong></span>
                    {boundary.raisePct > 0 && (
                      <span>Raise: <strong style={{ color: '#e2e8f0' }}>{boundary.raisePct}%</strong></span>
                    )}
                  </div>
                  {Array.isArray(boundary.boundaryCombos) && boundary.boundaryCombos.length > 0 && (
                    <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                      <strong>Key Indifferent Combos ({countLabel(boundary.boundaryCombos.length, 'Combo')}):</strong>{' '}
                      {boundary.boundaryCombos
                        .map((c) => `${c.cards.join('')} (Call ${c.callPct}% / Fold ${c.foldPct}%)`)
                        .join(' · ')}
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'grid', gap: 6 }}>
                {(Array.isArray(why.bullets) ? why.bullets : []).map((b, idx) => (
                  <div
                    key={`${b.label}-${idx}`}
                    style={{
                      background: 'rgba(30, 41, 59, 0.55)',
                      borderRadius: 6,
                      padding: '8px 10px',
                      fontSize: 12,
                      color: '#e2e8f0',
                    }}
                  >
                    <strong style={{ color: '#38bdf8' }}>{b.label}:</strong>{' '}
                    {renderTextWithHandClassPills(b.detail, onHighlightHandClass)}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p style={{ margin: 0, fontSize: 12, color: '#cbd5e1' }}>
              Deterministic Solver Reasoning Loads On Validated PioSOLVER Nodes.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
