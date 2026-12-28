/**
 * Multilingual 5-Language Player Switcher (`EN` / `ES` / `VI` / `ZH` / `KO` - Item #19)
 *
 * Reusable `#SMARTERDESIGN` language selector persisting to
 * `sp_commander_player_locale` with SSR-safe `'en'` initial render.
 */
import { Globe } from 'lucide-react';
import {
  PLAYER_LOCALE_OPTIONS,
  normalizePlayerLocale,
} from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';

export default function PlayerLocaleSwitcher({
  locale: controlledLocale,
  onChange,
  compact = false,
  className = '',
}) {
  const { locale: hookLocale, setLocale, t } = usePlayerLocale();
  const activeLocale = controlledLocale ? normalizePlayerLocale(controlledLocale) : hookLocale;

  const handleSelect = (code) => {
    const normalized = normalizePlayerLocale(code);
    setLocale(normalized);
    if (typeof onChange === 'function') {
      onChange(normalized);
    }
  };

  return (
    <div
      role="group"
      aria-label="Player Language Switcher"
      data-testid="player-locale-switcher"
      className={`inline-flex items-center gap-1.5 rounded-lg bg-[#0A1829] border border-[#445E77] px-2.5 py-1.5 flex-wrap ${className}`.trim()}
    >
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#9FB3C8] mr-0.5">
        <Globe className="w-3.5 h-3.5 text-[#86DAFF]" aria-hidden="true" />
        <span>{t('kiosk_select_language')}</span>
      </span>
      {PLAYER_LOCALE_OPTIONS.map((opt) => {
        const isActive = activeLocale === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            data-testid={`player-locale-btn-${opt.code}`}
            aria-pressed={isActive}
            aria-label={`Select ${opt.label}`}
            onClick={() => handleSelect(opt.code)}
            className={`min-h-[44px] min-w-[44px] px-2.5 py-2 rounded text-xs font-bold inline-flex items-center justify-center transition-colors ${
              isActive
                ? 'bg-[#0C55C0] text-[#F2F7FF] border border-[#86DAFF]'
                : 'bg-[#040D18] text-[#BDD0E2] border border-[#2A4560] hover:border-[#86DAFF]'
            }`}
          >
            {compact ? opt.code.toUpperCase() : opt.shortLabel}
          </button>
        );
      })}
    </div>
  );
}
