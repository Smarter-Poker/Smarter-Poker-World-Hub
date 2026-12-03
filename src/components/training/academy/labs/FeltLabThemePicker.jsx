import React, { useEffect, useState } from 'react';
import { Palette, X, Check, Eye } from 'lucide-react';
import {
  ARENA_SKIN_CATALOG,
  ARENA_CONTROL_CATALOG,
  saveClubArenaThemeOverride,
} from '../../../../lib/clubArenaTheme';
import { useAcademyPrefs } from '../../../../lib/academy/academyPrefs';
import { useHaptics } from '../../../../hooks/useHaptics';
import {
  FELT_LAB_A11Y_EVENT,
  loadFeltLabA11yPrefs,
  saveFeltLabA11yPrefs,
} from './feltLabVariantsData';

export default function FeltLabThemePicker({
  arenaTheme,
  onClose,
  colorBlindHighContrast: colorBlindProp,
  onToggleColorBlind,
}) {
  const haptic = useHaptics();
  const [prefs, updatePrefs] = useAcademyPrefs();
  const [a11yPrefs, setA11yPrefs] = useState({ colorBlindHighContrast: false });
  const activeTableId = arenaTheme?.tableId || 'classic_green';
  const activeButtonId =
    arenaTheme?.buttonId || arenaTheme?.actionControls?.themeKey || 'classic-white';

  useEffect(() => {
    setA11yPrefs(loadFeltLabA11yPrefs());
    if (typeof window === 'undefined') return undefined;
    const handleSync = (e) => {
      if (e?.detail) setA11yPrefs(e.detail);
      else setA11yPrefs(loadFeltLabA11yPrefs());
    };
    window.addEventListener(FELT_LAB_A11Y_EVENT, handleSync);
    return () => window.removeEventListener(FELT_LAB_A11Y_EVENT, handleSync);
  }, []);

  const isColorBlindOn =
    colorBlindProp !== undefined
      ? Boolean(colorBlindProp)
      : typeof prefs?.colorBlindHighContrast === 'boolean'
      ? prefs.colorBlindHighContrast
      : Boolean(a11yPrefs.colorBlindHighContrast);

  const handleToggleColorBlind = () => {
    haptic('light');
    const nextVal = !isColorBlindOn;
    const nextA11y = saveFeltLabA11yPrefs({ colorBlindHighContrast: nextVal });
    setA11yPrefs(nextA11y);
    updatePrefs({ colorBlindHighContrast: nextVal });
    onToggleColorBlind?.(nextVal);
  };

  const handleSelectSkin = (tableId) => {
    haptic('light');
    saveClubArenaThemeOverride({ tableId });
  };

  const handleSelectControls = (buttonId) => {
    haptic('light');
    saveClubArenaThemeOverride({ buttonId });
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
          <strong style={{ fontSize: 14, color: '#F8FAFC' }}>Table Look</strong>
          <span
            style={{
              fontSize: 12,
              fontWeight: 800,
              padding: '3px 8px',
              borderRadius: 6,
              background: 'rgba(74, 222, 128, 0.14)',
              border: '1px solid rgba(74, 222, 128, 0.45)',
              color: '#86EFAC',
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
            minHeight: 36,
            minWidth: 36,
            padding: '4px 10px',
            borderRadius: 6,
            border: '1px solid rgba(148, 163, 184, 0.35)',
            background: '#0B1220',
            color: '#CBD5E1',
            fontSize: 12,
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

      {/* 8 Real Club Arena Table Skins */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span
          style={{
            fontSize: 12,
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
                  fontSize: 12,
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
            fontSize: 12,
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
                    ? '1px solid #4ADE80'
                    : '1px solid rgba(148, 163, 184, 0.28)',
                  background: selected ? 'rgba(74, 222, 128, 0.14)' : '#0B1220',
                  color: selected ? '#F8FAFC' : '#CBD5E1',
                  fontSize: 12,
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
                {selected && <Check size={14} color="#4ADE80" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Color-Blind High-Contrast Accessibility Toggle */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '10px 12px',
          borderRadius: 8,
          background: isColorBlindOn ? 'rgba(56, 189, 248, 0.14)' : '#0B1220',
          border: `1px solid ${
            isColorBlindOn ? '#38BDF8' : 'rgba(148, 163, 184, 0.28)'
          }`,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: '1 1 260px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Eye size={15} color={isColorBlindOn ? '#38BDF8' : '#94A3B8'} aria-hidden="true" />
            <strong style={{ fontSize: 13, color: '#F8FAFC' }}>
              Color-Blind High-Contrast Mode
            </strong>
          </div>
          <span style={{ fontSize: 12, color: '#CBD5E1' }}>
            High-Contrast Deuteranopia/Protanopia Safe Suits &amp; Felt
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }} aria-hidden="true">
            <span style={{ fontSize: 12, fontWeight: 900, color: '#F8FAFC' }}>♠ White</span>
            <span style={{ fontSize: 12, fontWeight: 900, color: '#FB923C' }}>♥ Orange</span>
            <span style={{ fontSize: 12, fontWeight: 900, color: '#38BDF8' }}>♦ Sky Blue</span>
            <span style={{ fontSize: 12, fontWeight: 900, color: '#FACC15' }}>♣ Amber</span>
          </div>
        </div>

        <button
          type="button"
          aria-pressed={isColorBlindOn}
          aria-label="Toggle Color-Blind High-Contrast Mode"
          onClick={handleToggleColorBlind}
          style={{
            minHeight: 40,
            padding: '6px 14px',
            borderRadius: 6,
            border: isColorBlindOn
              ? '1px solid #38BDF8'
              : '1px solid rgba(148, 163, 184, 0.38)',
            background: isColorBlindOn
              ? 'rgba(56, 189, 248, 0.24)'
              : 'rgba(15, 23, 42, 0.85)',
            color: isColorBlindOn ? '#F8FAFC' : '#CBD5E1',
            fontSize: 12,
            fontWeight: 800,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          {isColorBlindOn && <Check size={14} color="#38BDF8" aria-hidden="true" />}
          <span>{isColorBlindOn ? 'High-Contrast: ON' : 'High-Contrast: OFF'}</span>
        </button>
      </div>

      <div style={{ fontSize: 12, color: '#94A3B8' }}>
        Every Selection Repaints Felt Lab Instantly And Syncs Straight Into Your Club Arena Tables.
      </div>
    </div>
  );
}
