import React from 'react';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { History, ChevronLeft, ChevronRight } from 'lucide-react';
import { TableCard } from '../../../sandbox/TableCard';
import InlineLingoHighlighter from '../InlineLingoHighlighter';
import { resolveAcademyDeckStyle, useAcademyPrefs } from '../../../../lib/academy/academyPrefs';

function ReplayCard({ rank, suit, deckStyle = '4color' }) {
  return <TableCard card={rank + suit} deckStyle={deckStyle} />;
}

export default function FeltLabReplayScrubber({
  streetSnapshots = [],
  isOpen = false,
  onToggle,
  activeIdx = 0,
  onSelectIdx,
  villainName = 'Opponent',
  formatAmount,
  fourColorDeck,
  colorBlindDeck,
  deckStyle,
}) {
  const [prefs] = useAcademyPrefs();
  if (!Array.isArray(streetSnapshots) || streetSnapshots.length === 0) {
    return null;
  }

  const resolvedDeckStyle =
    deckStyle ||
    resolveAcademyDeckStyle({
      fourColorDeck: fourColorDeck !== undefined ? fourColorDeck : prefs.fourColorDeck,
      colorBlindDeck: colorBlindDeck !== undefined ? colorBlindDeck : prefs.colorBlindDeck,
    });

  const clampedIdx = Math.max(0, Math.min(streetSnapshots.length - 1, activeIdx));
  const activeSnapshot = streetSnapshots[clampedIdx] || streetSnapshots[0];
  const fmt = typeof formatAmount === 'function' ? formatAmount : (n) => countLabel(n, 'Chip');

  return (
    <div
      role="region"
      aria-label="Street-By-Street Hand Replay"
      style={{
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(56, 189, 248, 0.38)',
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        style={{
          width: '100%',
          minHeight: 44,
          padding: '10px 14px',
          border: 'none',
          background: 'rgba(0, 212, 255, 0.08)',
          color: '#E0F2FE',
          fontSize: 'var(--academy-copy, 1.125rem)',
          fontWeight: 800,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <History size={15} color="#00D4FF" aria-hidden="true" />
          <span>Street-By-Street Hand Replay</span>
        </span>
        <span style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#38BDF8' }}>
          {isOpen ? 'Hide Replay' : `Inspect ${countLabel(streetSnapshots.length, 'Replay Step')}`}
        </span>
      </button>

      {isOpen && activeSnapshot && (
        <div
          style={{
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            borderTop: '1px solid rgba(56, 189, 248, 0.24)',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {streetSnapshots.map((snap, idx) => {
                const isCurrent = idx === clampedIdx;
                return (
                  <button
                    key={`${snap.street}-${idx}`}
                    type="button"
                    aria-pressed={isCurrent}
                    onClick={() => onSelectIdx?.(idx)}
                    style={{
                      minHeight: 44,
                      padding: '4px 10px',
                      borderRadius: 6,
                      border: `1px solid ${
                        isCurrent ? '#00D4FF' : 'rgba(148, 163, 184, 0.3)'
                      }`,
                      background: isCurrent ? 'rgba(0, 212, 255, 0.18)' : '#0B1220',
                      color: isCurrent ? '#00D4FF' : '#CBD5E1',
                      fontSize: 'var(--academy-detail, 1rem)',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {snap.label}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                disabled={clampedIdx <= 0}
                onClick={() => onSelectIdx?.(Math.max(0, clampedIdx - 1))}
                style={{
                  minHeight: 44,
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                  background: '#0B1220',
                  color: clampedIdx <= 0 ? '#64748B' : '#E2E8F0',
                  fontSize: 'var(--academy-detail, 1rem)',
                  fontWeight: 700,
                  cursor: clampedIdx <= 0 ? 'default' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <ChevronLeft size={14} aria-hidden="true" />
                <span>Previous Step</span>
              </button>
              <button
                type="button"
                disabled={clampedIdx >= streetSnapshots.length - 1}
                onClick={() =>
                  onSelectIdx?.(Math.min(streetSnapshots.length - 1, clampedIdx + 1))
                }
                style={{
                  minHeight: 44,
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                  background: '#0B1220',
                  color: clampedIdx >= streetSnapshots.length - 1 ? '#64748B' : '#E2E8F0',
                  fontSize: 'var(--academy-detail, 1rem)',
                  fontWeight: 700,
                  cursor: clampedIdx >= streetSnapshots.length - 1 ? 'default' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <span>Next Step</span>
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 6,
              background: '#0B1220',
              border: '1px solid rgba(56, 189, 248, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 800,
                    padding: '3px 8px',
                    borderRadius: 4,
                    background: activeSnapshot.isCorrect
                      ? 'rgba(125, 211, 252, 0.16)'
                      : 'rgba(248, 113, 113, 0.16)',
                    border: `1px solid ${
                      activeSnapshot.isCorrect
                        ? 'rgba(125, 211, 252, 0.45)'
                        : 'rgba(248, 113, 113, 0.45)'
                    }`,
                    color: activeSnapshot.isCorrect ? '#7DD3FC' : '#FCA5A5',
                  }}
                >
                  {activeSnapshot.action === 'RAISE' ? 'RAISE TO' : activeSnapshot.action}
                  {activeSnapshot.actionAmount > 0 && activeSnapshot.street !== 'showdown'
                    ? ` ${fmt(activeSnapshot.actionAmount)}`
                    : ''}
                </span>
                <span style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800, color: '#00D4FF' }}>
                  Pot: {fmt(activeSnapshot.pot)}
                </span>
              </div>
              <span style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8', fontWeight: 700 }}>
                Hero: {fmt(activeSnapshot.heroStack)} · {villainName}:{' '}
                {fmt(activeSnapshot.villainStack)}
              </span>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {!activeSnapshot.board || activeSnapshot.board.length === 0 ? (
                <span style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8', fontWeight: 700 }}>
                  Preflop - No Community Cards Dealt Yet
                </span>
              ) : (
                activeSnapshot.board.map((c) => (
                  <ReplayCard
                    key={`snap-${activeSnapshot.street}-${c.rank}${c.suit}`}
                    rank={c.rank}
                    suit={c.suit}
                    deckStyle={resolvedDeckStyle}
                  />
                ))
              )}
            </div>

            <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#E2E8F0', lineHeight: 1.5 }}>
              <strong style={{ color: '#38BDF8' }}>Coach Note: </strong>
              <InlineLingoHighlighter text={activeSnapshot.coachNote} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
