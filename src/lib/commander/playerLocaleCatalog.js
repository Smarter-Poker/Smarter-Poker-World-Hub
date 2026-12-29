/**
 * World Hub Re-Export Bridge For Shared 5-Locale Player Catalog (`P8-15` / `P9-18`)
 *
 * Re-exports the single-source-of-truth 5-locale (`en`, `es`, `vi`, `zh`, `ko`)
 * dictionary from `@smarter-poker/commander-shared` so both local World Hub
 * callers (`src/lib/commander/playerLocaleCatalog.js`) and cross-repo shared
 * consumers resolve identical keys and translations without duplicating the
 * catalog AST in the Next.js webpack server compilation graph.
 */
export {
  SUPPORTED_PLAYER_LOCALES,
  PLAYER_LOCALE_OPTIONS,
  normalizePlayerLocale,
  tPlayer,
  formatLocalizedWaitlistSms,
  getPlayerLocaleCatalog,
} from '../../../vendor/commander-shared/src/lib/commander/playerLocaleCatalog.js';
