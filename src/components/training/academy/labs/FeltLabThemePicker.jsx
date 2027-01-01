import React from 'react';
import { Palette, X, Check } from 'lucide-react';
import {
  ARENA_SKIN_CATALOG,
  ARENA_CONTROL_CATALOG,
  saveClubArenaThemeOverride,
  ARENA_DEFAULT_SKIN_ID,
} from '../../../../lib/clubArenaTheme';
import {
  resolveAcademyDeckStyle,
  useAcademyPrefs,
} from '../../../../lib/academy/academyPrefs';

const DECK_STYLE_OPTIONS = Object.freeze([
  Object.freeze({
    id: '4color',
    label: '4-Color Standard',
    patch: Object.freeze({ fourColorDeck: true, colorBlindDeck: false }),
    swatches: Object.freeze(['#111827', '#C81E2B', '#0F52BA', '#16794B']),
  }),
  Object.freeze({
    id: '2color',
    label: '2-Color Classic',
    patch: Object.freeze({ fourColorDeck: false, colorBlindDeck: false }),
    swatches: Object.freeze(['#111827', '#C81E2B', '#C81E2B', '#111827']),
  }),
  Object.freeze({
    id: 'colorblind',
    label: 'Color-Blind Safe',
    patch: Object.freeze({ fourColorDeck: true, colorBlindDeck: true }),
    swatches: Object.freeze(['#0F172A', '#DC2626', '#1D4ED8', '#0D9488']),
  }),
]);

export default function FeltLabThemePicker({ arenaTheme, onClose }) {
  const [prefs, updatePrefs] = useAcademyPrefs();
  const activeDeckStyle = resolveAcademyDeckStyle(prefs);
  const activeTableId = arenaTheme?.tableId || ARENA_DEFAULT_SKIN_ID;
  const activeButtonId =
    arenaTheme?.buttonId || arenaTheme?.actionControls?.themeKey || 'classic-white';

  const handleSelectSkin = (tableId) => {
    saveClubArenaThemeOverride({ tableId });
  };

  const handleSelectControls = (buttonId) => {
    saveClubArenaThemeOverride({ buttonId });
  };

  const handleSelectDeckStyle = (patch) => {
    updatePrefs(patch);
  };

  return (
    <div
      role="region"
      aria-label="Table Look Live Theme Picker"
      style={{
        padding: 14,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.45)',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        marginBottom: 14,
      }}
    >
      <style
        dangerouslySetInnerHTML={{
          __html: `
        .sp-fl-tp-skin-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 8px;
        }
        .sp-fl-tp-ctrl-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 8px;
        }
        @media (max-width: 768px) {
          .sp-fl-tp-skin-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .sp-fl-tp-ctrl-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 600px) {
          .sp-fl-tp-ctrl-grid {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .sp-fl-tp-puck {
          width: 22px;
          height: 22px;
          border-radius: 50%;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 12px;
          font-weight: 900;
          border: 1px solid rgba(15, 23, 42, 0.55);
          flex-shrink: 0;
        }
      `,
        }}
      />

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
          <Palette size={16} color="#00D4FF" aria-hidden="true" />
          <strong style={{ fontSize: 'var(--academy-copy, 1.125rem)', color: '#F8FAFC' }}>Table Look</strong>
          <span
            style={{
              fontSize: 'var(--academy-detail, 1rem)',
              fontWeight: 800,
              padding: '3px 8px',
              borderRadius: 6,
              background: 'rgba(125, 211, 252, 0.14)',
              border: '1px solid rgba(125, 211, 252, 0.45)',
              color: '#BAE6FD',
            }}
          >
            Synced 1:1 With Club Arena
          </span>
        </div>

        <button
          type="button"
          aria-label="Close Table Look Picker"
          onClick={onClose}
          style={{
            minHeight: 44,
            minWidth: 44,
            padding: '4px 10px',
            borderRadius: 6,
            border: '1px solid rgba(148, 163, 184, 0.35)',
            background: '#0B1220',
            color: '#CBD5E1',
            fontSize: 'var(--academy-detail, 1rem)',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
          }}
        >
          <X size={15} aria-hidden="true" />
          <span>Close</span>
        </button>
      </div>

      {/* 3-Way Card Deck Style Control */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span
          style={{
            fontSize: 'var(--academy-detail, 1rem)',
            fontWeight: 800,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            color: '#94A3B8',
          }}
        >
          Card Deck Style (3)
        </span>
        <div
          className="sp-fl-tp-ctrl-grid"
          role="group"
          aria-label="Card Deck Style"
        >
          {DECK_STYLE_OPTIONS.map((opt) => {
            const selected = activeDeckStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={selected}
                onClick={() => handleSelectDeckStyle(opt.patch)}
                style={{
                  minHeight: 44,
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: selected
                    ? '1px solid #00D4FF'
                    : '1px solid rgba(148, 163, 184, 0.28)',
                  background: selected ? 'rgba(0, 212, 255, 0.14)' : '#0B1220',
                  color: selected ? '#F8FAFC' : '#CBD5E1',
                  fontSize: 'var(--academy-detail, 1rem)',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  textAlign: 'left',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      display: 'inline-grid',
                      gridTemplateColumns: 'repeat(2, 8px)',
                      gap: 2,
                      flexShrink: 0,
                    }}
                  >
                    {opt.swatches.map((hex, sIdx) => (
                      <span
                        key={`${opt.id}-${sIdx}`}
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 2,
                          background: hex,
                          border: '1px solid rgba(255, 255, 255, 0.35)',
                        }}
                      />
                    ))}
                  </span>
                  <span
                    style={{
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {opt.label}
                  </span>
                </span>
                {selected && <Check size={14} color="#00D4FF" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* 8 Real Club Arena Table Skins */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span
          style={{
            fontSize: 'var(--academy-detail, 1rem)',
            fontWeight: 800,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            color: '#94A3B8',
          }}
        >
          Club Arena Table Skins (8)
        </span>
        <div className="sp-fl-tp-skin-grid" role="group" aria-label="Club Arena Table Skins">
          {ARENA_SKIN_CATALOG.map((skin) => {
            const selected = activeTableId === skin.id;
            return (
              <button
                key={skin.id}
                type="button"
                aria-pressed={selected}
                onClick={() => handleSelectSkin(skin.id)}
                style={{
                  minHeight: 46,
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: selected
                    ? '1px solid #00D4FF'
                    : '1px solid rgba(148, 163, 184, 0.28)',
                  background: selected ? 'rgba(0, 212, 255, 0.14)' : '#0B1220',
                  color: selected ? '#F8FAFC' : '#CBD5E1',
                  fontSize: 'var(--academy-detail, 1rem)',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  textAlign: 'left',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 24,
                      height: 18,
                      borderRadius: 4,
                      background: skin.gradient,
                      border: '1px solid rgba(255, 255, 255, 0.28)',
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {skin.label}
                  </span>
                </span>
                {selected && <Check size={14} color="#00D4FF" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* 6 Real Club Arena Action Control Themes */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span
          style={{
            fontSize: 'var(--academy-detail, 1rem)',
            fontWeight: 800,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            color: '#94A3B8',
          }}
        >
          Dealer Button &amp; Action Controls (6)
        </span>
        <div
          className="sp-fl-tp-ctrl-grid"
          role="group"
          aria-label="Club Arena Action Control Themes"
        >
          {ARENA_CONTROL_CATALOG.map((ctrl) => {
            const selected = activeButtonId === ctrl.id;
            return (
              <button
                key={ctrl.id}
                type="button"
                aria-pressed={selected}
                onClick={() => handleSelectControls(ctrl.id)}
                style={{
                  minHeight: 44,
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: selected
                    ? '1px solid #7DD3FC'
                    : '1px solid rgba(148, 163, 184, 0.28)',
                  background: selected ? 'rgba(125, 211, 252, 0.14)' : '#0B1220',
                  color: selected ? '#F8FAFC' : '#CBD5E1',
                  fontSize: 'var(--academy-detail, 1rem)',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  textAlign: 'left',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span
                    aria-hidden="true"
                    className="sp-fl-tp-puck"
                    style={{
                      background: ctrl.dealerBg,
                      color: ctrl.dealerColor,
                    }}
                  >
                    D
                  </span>
                  <span
                    style={{
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {ctrl.label}
                  </span>
                </span>
                {selected && <Check size={14} color="#7DD3FC" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8' }}>
        Every Selection Repaints Felt Lab Instantly And Syncs Straight Into Your Club Arena Tables.
      </div>
    </div>
  );
}
