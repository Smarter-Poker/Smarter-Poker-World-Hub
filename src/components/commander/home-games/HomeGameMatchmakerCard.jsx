/**
 * HomeGameMatchmakerCard - AI Home-Game Matchmaker & Exact-Address Privacy Shield (P5-20 / P5-21)
 *
 * Calls GET /api/commander/home-games/matchmaker with the signed-in player's
 * Bearer token and optional game_type, stakes, city, and state filters.
 * Respects 429 rate-limit responses gracefully (5/min, 50/day caps) and never
 * exposes private street addresses (Exact-Address Privacy Shield).
 *
 * UI: #SMARTERDESIGN Cobalt/Satin (#0B1426 / #1054AE / #F2F7FF), >=44px touch targets,
 * 5-locale (`EN`/`ES`/`VI`/`ZH`/`KO`) support, zero emojis, zero em/en-dashes.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { Compass, Shield, RefreshCw, Users, ChevronRight, Loader2 } from 'lucide-react';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';
import { getAccessToken, getFreshAccessToken } from '../../../lib/authUtils';
import { tripStakeKey } from '../../../lib/home-games/travelSearch.mjs';
import { blindsLabel } from '../../../lib/home-games/searchFilters.mjs';

export const MATCHMAKER_FILTER_MAX = 80;
export const MATCHMAKER_RATE_LIMIT_TEXT =
  'Recommendation Limit Reached (5 Per Minute, 50 Per Day). Please Wait Before Refreshing.';

/** The directory calls Hold'em `nlh`; the matchmaker and its list call it `nlhe`. */
export function matchmakerGameType(value) {
  const game = String(value || '').trim().toLowerCase();
  if (game === 'nlh') return 'nlhe';
  return ['nlhe', 'plo', 'mixed'].includes(game) ? game : 'all';
}

export function buildMatchmakerQueryParams({
  gameType = '',
  city = '',
  state = '',
  maxResults = 5,
} = {}) {
  const params = new URLSearchParams();
  const cleanGame = String(gameType || '').trim().toLowerCase();
  if (cleanGame && cleanGame !== 'all') {
    params.set('game_type', cleanGame.slice(0, MATCHMAKER_FILTER_MAX));
  }
  const cleanCity = String(city || '').trim().slice(0, MATCHMAKER_FILTER_MAX);
  if (cleanCity) params.set('city', cleanCity);

  const cleanState = String(state || '').trim().toUpperCase();
  if (cleanState && cleanState !== 'ALL' && /^[A-Z]{2}$/.test(cleanState)) {
    params.set('state', cleanState);
  }

  const cappedMax = Math.min(Math.max(Number.parseInt(maxResults, 10) || 5, 1), 10);
  params.set('max_results', String(cappedMax));

  return params.toString();
}

/**
 * Normalize matchmaker results while strictly stripping any private address fields
 * (`address`, `street`, `exact_address`, `location_notes`, `notes_for_attendees`).
 */
export function matchDestination(match) {
  const group = match.group_id;
  if (!group || !/^[a-zA-Z0-9_-]+$/.test(group)) return '/hub/home-games';
  const room = '/hub/commander/home-games/' + encodeURIComponent(group);
  return match.type === 'game' ? room + '?lineupEvent=' + encodeURIComponent(match.id) : room;
}

export function normalizeMatchmakerMatches(payload) {
  const root = payload?.data && typeof payload.data === 'object' ? payload.data : payload;
  const rawMatches = Array.isArray(root?.matches) ? root.matches : [];

  return rawMatches
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const type = item.type === 'game' || item.type === 'group' ? item.type : 'group';
      const id = String(item.id || '').trim();
      if (!id) return null;
      const name = String(item.name || 'Private Home Game').replace(/[\u2013\u2014]/g, '-').trim();
      const reason = String(item.reason || '')
        .replace(/[\u2013\u2014]/g, '-')
        .trim()
        .slice(0, 300);

      // Exact-Address Privacy Shield: never retain any street or arrival note keys
      return {
        type,
        id,
        group_id: type === 'game' ? String(item.group_id || '').trim() : id,
        name,
        reason,
        // Commander's own score, or null. A missing score is never filled in.
        score: typeof item.score === 'number' && item.score >= 0 && item.score <= 100 ? Math.round(item.score) : null,
        address_shielded: true,
      };
    })
    .filter(Boolean);
}

/**
 * Put the preferred stakes first and say what each match plays. The matchmaker
 * does not return stakes, so they are read from the directory's own rows; a
 * match it has no stakes for is kept and says so. Nothing is hidden: until
 * 2026-12-30 the typed text was looked for in the match's name and reason, and
 * every game whose sentence did not happen to repeat it disappeared.
 */
export function withStakes(matches, listings, preferred = '') {
  const rows = new Map((listings || []).map((row) => [String(row.id), row]));
  const wanted = tripStakeKey(preferred);
  return matches
    .map((match) => {
      const row = rows.get(match.group_id);
      // A listing's stakes are its next game's; another night of that group may differ.
      const known = row && (match.type === 'group' || String(row.next_game_id) === match.id) ? tripStakeKey(row.stakes) : '';
      return { ...match, stakes: known ? blindsLabel(known) : '', preferredStakes: !!wanted && known === wanted };
    })
    .sort((a, b) => Number(b.preferredStakes) - Number(a.preferredStakes));
}

export default function HomeGameMatchmakerCard({
  defaultCity = '',
  defaultState = '',
  defaultGameType = 'all',
  autoLoadWhenSignedIn = true,
  className = '',
  returnPath = '/hub/home-games',
  listings = [],
}) {
  const { t } = usePlayerLocale();
  // The page's filters show through until the player changes a field here, so
  // filters read from the address after mount are never missed.
  const [edits, setEdits] = useState({});
  const edit = (key, value) => setEdits((previous) => ({ ...previous, [key]: value }));
  const gameType = edits.gameType ?? matchmakerGameType(defaultGameType);
  const city = edits.city ?? (defaultCity || '');
  const stateCode = edits.stateCode ?? (defaultState || '');
  const [stakes, setStakes] = useState('');
  const [matches, setMatches] = useState([]);
  const [playerSummary, setPlayerSummary] = useState(null);
  const [statusNote, setStatusNote] = useState('');
  const [rateLimited, setRateLimited] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const activeControllerRef = useRef(null);

  const resolveBearerToken = useCallback(async () => {
    try {
      const fresh = typeof getFreshAccessToken === 'function'
        ? await getFreshAccessToken().catch(() => null)
        : null;
      if (fresh) return fresh;
    } catch {
      /* fallback to synchronous token */
    }
    try {
      return typeof getAccessToken === 'function' ? getAccessToken() : null;
    } catch {
      return null;
    }
  }, []);

  const runMatchmaker = useCallback(
    async () => {
      const token = await resolveBearerToken();
      if (!token) {
        setSignedIn(false);
        return;
      }
      setSignedIn(true);

      if (activeControllerRef.current) {
        activeControllerRef.current.abort();
      }
      const controller = new AbortController();
      activeControllerRef.current = controller;

      setLoading(true);
      setRateLimited(false);
      setStatusNote('');

      const queryString = buildMatchmakerQueryParams({ gameType, city, state: stateCode });

      try {
        const res = await fetch(`/api/commander/home-games/matchmaker?${queryString}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        if (res.status === 429) {
          setRateLimited(true);
          setStatusNote(MATCHMAKER_RATE_LIMIT_TEXT);
          setHasLoadedOnce(true);
          return;
        }

        const json = await res.json().catch(() => ({}));
        if (controller.signal.aborted) return;

        if (!res.ok || json?.success === false) {
          setStatusNote(
            json?.error?.message
              ? String(json.error.message).replace(/[\u2013\u2014]/g, '-')
              : 'Recommendations Temporarily Unavailable. Try Refreshing Shortly.'
          );
          setHasLoadedOnce(true);
          return;
        }

        const normalized = normalizeMatchmakerMatches(json);
        setMatches(normalized);
        setPlayerSummary(json?.data?.player_summary || null);
        if (normalized.length === 0) {
          setStatusNote(
            json?.data?.message
              ? String(json.data.message).replace(/[\u2013\u2014]/g, '-')
              : 'No Matching Public Home Games Found For Those Filters.'
          );
        }
        setHasLoadedOnce(true);
      } catch (err) {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        setStatusNote('Network Interrupted While Loading Home-Game Recommendations.');
        setHasLoadedOnce(true);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [resolveBearerToken, gameType, city, stateCode]
  );

  useEffect(() => {
    let mounted = true;
    (async () => {
      const token = await resolveBearerToken();
      if (!mounted) return;
      if (!token) {
        setSignedIn(false);
        return;
      }
      setSignedIn(true);
      if (autoLoadWhenSignedIn) {
        runMatchmaker();
      }
    })();

    return () => {
      mounted = false;
      if (activeControllerRef.current) {
        activeControllerRef.current.abort();
      }
    };
    // Once on mount, and once more if the page only then has its filters ready.
  }, [autoLoadWhenSignedIn]);

  const shown = withStakes(matches, listings, stakes);

  return (
    <section
      data-testid="home-game-matchmaker-card"
      aria-label={t('hg_matchmaker_title')}
      className={`rounded-xl bg-[#0B1426] border border-[#1054AE]/70 p-4 sm:p-5 space-y-4 text-[#F2F7FF] ${className}`.trim()}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-lg bg-[#0A1829] border border-[#1054AE] flex items-center justify-center shrink-0">
            <Compass className="w-5 h-5 text-[#86DAFF]" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-[#F2F7FF]">
                {t('hg_matchmaker_title')}
              </h2>
              <span
                data-testid="matchmaker-privacy-shield-badge"
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#1054AE]/30 border border-[#86DAFF]/60 text-[11px] font-bold text-[#F2F7FF]"
              >
                <Shield className="w-3 h-3 text-[#86DAFF]" aria-hidden="true" />
                <span>Exact-Address Privacy Shield</span>
              </span>
            </div>
            <p className="text-xs text-[#BDD0E2] mt-1">{t('hg_matchmaker_subtitle')}</p>
          </div>
        </div>

        {signedIn ? (
          <button
            type="button"
            data-testid="matchmaker-refresh-btn"
            onClick={() => runMatchmaker()}
            disabled={loading}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-[#1054AE] hover:bg-[#1981EC] border border-[#86DAFF] text-xs font-bold text-[#F2F7FF] transition-colors disabled:opacity-50 inline-flex items-center gap-2"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{t('hg_matchmaker_find')}</span>
          </button>
        ) : (
          <Link
            href={`/auth/login?redirect=${encodeURIComponent(returnPath)}`}
            data-testid="matchmaker-signin-link"
            className="min-h-[44px] px-4 py-2 rounded-lg bg-[#1054AE] hover:bg-[#1981EC] border border-[#86DAFF] text-xs font-bold text-[#F2F7FF] transition-colors inline-flex items-center gap-2"
          >
            <span>Sign In For AI Game Matching</span>
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        )}
      </div>

      {/* Privacy Shield Notice */}
      <div className="rounded-lg bg-[#0A1829] border border-[#2A4560] px-3 py-2 flex items-center gap-2 text-xs text-[#BDD0E2]">
        <Shield className="w-4 h-4 text-[#86DAFF] shrink-0" aria-hidden="true" />
        <span>{t('hg_privacy_shield_notice')}</span>
      </div>

      {/* Filter Controls */}
      {signedIn && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <div>
            <label htmlFor="hg-mm-game-type" className="block text-[11px] font-bold text-[#9FB3C8] mb-1">
              Game Type
            </label>
            <select
              id="hg-mm-game-type"
              data-testid="matchmaker-filter-game-type"
              value={gameType}
              onChange={(e) => edit('gameType', e.target.value)}
              className="w-full min-h-[44px] rounded-lg bg-[#0A1829] border border-[#445E77] px-3 text-xs font-semibold text-[#F2F7FF] focus:outline-none focus:border-[#86DAFF]"
            >
              <option value="all">All Games</option>
              <option value="nlhe">No-Limit Hold&apos;Em</option>
              <option value="plo">Pot-Limit Omaha</option>
              <option value="mixed">Mixed Games</option>
            </select>
          </div>

          <div>
            <label htmlFor="hg-mm-stakes" className="block text-[11px] font-bold text-[#9FB3C8] mb-1">
              Preferred Stakes
            </label>
            <input
              id="hg-mm-stakes"
              data-testid="matchmaker-filter-stakes"
              type="text"
              value={stakes}
              onChange={(e) => setStakes(e.target.value.slice(0, 40))}
              maxLength={40}
              placeholder="1/2 Or 2/5"
              aria-describedby="hg-mm-stakes-hint"
              className="w-full min-h-[44px] rounded-lg bg-[#0A1829] border border-[#445E77] px-3 text-xs text-[#F2F7FF] placeholder-[#9FB3C8] focus:outline-none focus:border-[#86DAFF]"
            />
            <p id="hg-mm-stakes-hint" className="text-[11px] text-[#9FB3C8] mt-1">
              {stakes.trim() && !tripStakeKey(stakes) ? 'Enter Both Blinds, Like 1/2.' : 'Matching Stakes Are Listed First.'}
            </p>
          </div>

          <div>
            <label htmlFor="hg-mm-city" className="block text-[11px] font-bold text-[#9FB3C8] mb-1">
              City
            </label>
            <input
              id="hg-mm-city"
              data-testid="matchmaker-filter-city"
              type="text"
              value={city}
              onChange={(e) => edit('city', e.target.value.slice(0, MATCHMAKER_FILTER_MAX))}
              maxLength={MATCHMAKER_FILTER_MAX}
              placeholder="Austin"
              className="w-full min-h-[44px] rounded-lg bg-[#0A1829] border border-[#445E77] px-3 text-xs text-[#F2F7FF] placeholder-[#9FB3C8] focus:outline-none focus:border-[#86DAFF]"
            />
          </div>

          <div>
            <label htmlFor="hg-mm-state" className="block text-[11px] font-bold text-[#9FB3C8] mb-1">
              State Code
            </label>
            <input
              id="hg-mm-state"
              data-testid="matchmaker-filter-state"
              type="text"
              value={stateCode}
              onChange={(e) => edit('stateCode', e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2))}
              maxLength={2}
              placeholder="TX"
              className="w-full min-h-[44px] rounded-lg bg-[#0A1829] border border-[#445E77] px-3 text-xs text-[#F2F7FF] placeholder-[#9FB3C8] focus:outline-none focus:border-[#86DAFF]"
            />
          </div>
        </div>
      )}

      {/* Rate Limit or Status Feedback */}
      {rateLimited && (
        <div
          role="alert"
          data-testid="matchmaker-rate-limit-banner"
          className="rounded-lg bg-[#0A1829] border border-[#86DAFF] px-3.5 py-2.5 text-xs font-semibold text-[#F2F7FF]"
        >
          {statusNote || MATCHMAKER_RATE_LIMIT_TEXT}
        </div>
      )}

      {!rateLimited && statusNote && !loading && (
        <p role="status" data-testid="matchmaker-status-note" className="text-xs text-[#9FB3C8]">
          {statusNote}
        </p>
      )}

      {/* Match Cards */}
      {signedIn && matches.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3" data-testid="matchmaker-results-list">
          {shown.map((match) => (
            <div
              key={`${match.type}-${match.id}`}
              data-testid={`matchmaker-item-${match.id}`}
              className="rounded-lg bg-[#0A1829] border border-[#445E77] hover:border-[#86DAFF] p-3.5 flex flex-col justify-between gap-3 transition-colors"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#86DAFF]">
                      {match.type === 'game' ? 'Upcoming Session' : 'Home Game Club'}
                    </span>
                    <h3 className="text-sm font-bold text-[#F2F7FF] truncate">{match.name}</h3>
                  </div>
                  {match.score != null && (
                    <span className="px-2 py-0.5 rounded bg-[#1054AE] border border-[#86DAFF]/70 text-xs font-extrabold text-[#F2F7FF] shrink-0">
                      {`${match.score}% Match`}
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold text-[#F2F7FF]">
                  {match.stakes ? `Stakes ${match.stakes}` : 'Stakes Not Listed'}
                  {match.preferredStakes ? ' · Your Preferred Stakes' : ''}
                </p>
                {match.reason && (
                  <p className="text-xs text-[#BDD0E2] leading-relaxed">{match.reason}</p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#2A4560]">
                <span className="inline-flex items-center gap-1 text-[11px] text-[#9FB3C8]">
                  <Users className="w-3.5 h-3.5 text-[#86DAFF]" aria-hidden="true" />
                  <span>General Area Only</span>
                </span>
                <Link
                  href={matchDestination(match)}
                  className="min-h-[44px] px-3 py-2 rounded-lg bg-[#0D192E] hover:bg-[#1054AE] border border-[#445E77] hover:border-[#86DAFF] text-xs font-bold text-[#F2F7FF] inline-flex items-center gap-1 transition-colors"
                >
                  <span>View &amp; Request Seat</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {signedIn && hasLoadedOnce && playerSummary?.location && playerSummary.location !== 'Unknown' && (
        <p className="text-[11px] text-[#9FB3C8]">
          Matched Profile Area: {String(playerSummary.location).replace(/[\u2013\u2014]/g, '-')}
        </p>
      )}
    </section>
  );
}
