/**
 * Player Leaderboard Page
 * Public view of venue leaderboards and promotions
 * Dark industrial sci-fi gaming theme
 */
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { useState, useEffect } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { Trophy, Clock, Medal, Star } from 'lucide-react';
import LeaderboardDisplay from '../../../../src/components/commander/leaderboards/LeaderboardDisplay';
import { supabase } from '../../../../src/lib/supabase';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import { publicLeaderboardsUrl, publicPromotionsUrl, normalizePublicPromotion } from '../../../../src/lib/commanderPublicReads';

/* Inline LeaderboardRow replaced by shared LeaderboardDisplay component */

function PromotionCard({ promo }) {
  const isActive = promo.is_active;

  return (
    <div className={`cmd-panel ${isActive ? 'border-[#38BDF8]' : ''}`}>
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2">
          <Trophy className="w-5 h-5 text-[#22D3EE]" />
          <h3 className="font-semibold text-white">{promo.name}</h3>
        </div>
        {isActive && (
          <span className="cmd-badge cmd-badge-live">
            LIVE
          </span>
        )}
      </div>

      <p className="text-2xl font-bold text-[#38BDF8] mb-2">
        ${promo.prize_amount?.toLocaleString() || 0}
      </p>

      <div className="flex items-center gap-4 text-sm text-[#9FB3C8]">
        <span className="flex items-center gap-1">
          <Clock className="w-4 h-4" />
          {promo.frequency}
        </span>
        <span>
          {promo.start_time?.slice(0, 5)} - {promo.end_time?.slice(0, 5)}
        </span>
      </div>

      {promo.description && (
        <p className="text-sm text-[#9FB3C8] mt-2">{promo.description}</p>
      )}
    </div>
  );
}

export default function LeaderboardPage() {
  const router = useRouter();
  const { venueId } = router.query;
  const { t } = usePlayerLocale();

  const [boardId, setBoardId] = useState(null);
  const [period, setPeriod] = useState('');
  const [metric, setMetric] = useState('');
  useEffect(() => { setBoardId(null); setPeriod(''); setMetric(''); }, [venueId]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  // Each published board already has a period, a metric and ranked entries.
  const swrKey = mounted && venueId ? publicLeaderboardsUrl(venueId) : null;
  const { data: swrData, error, isLoading: loading, mutate: refreshLeaderboard } = useSWR(swrKey, async () => {
    const safeJson = async (res) => (res && res.ok && typeof res.json === 'function') ? res.json().catch(() => ({})) : {};
    const [listRes, promosRes, venueRes] = await Promise.all([
      // 2026-10-19: public routes. The staff listings (/leaderboards,
      // /leaderboards/:id, /promotions) answered 401 to every player.
      fetch(publicLeaderboardsUrl(venueId)).catch(() => ({ ok: false })),
      fetch(publicPromotionsUrl(venueId)).catch(() => ({ ok: false })),
      fetch(`/api/commander/venues/${venueId}`).catch(() => ({ ok: false }))
    ]);
    if (!listRes.ok) throw new Error(`Request failed (${listRes.status || 'network'})`);
    const [ls, pr, vn] = await Promise.all([safeJson(listRes), safeJson(promosRes), safeJson(venueRes)]);
    const boards = ls.data?.leaderboards || ls.leaderboards;
    if (ls.success === false || !Array.isArray(boards)) throw new Error('Boards Unavailable');
    return {
      promotions: pr.success ? (pr.data?.promotions || []).map(normalizePublicPromotion).filter(Boolean) : [],
      venue: vn.success || vn.venue ? (vn.venue || vn.data?.venue) : null,
      leaderboardsList: boards
    };
  });
  const promotions = swrData?.promotions || [];
  const venue = swrData?.venue || null;
  const boards = swrData?.leaderboardsList || [];
  const periods = [...new Set(boards.map(board => board.period_type).filter(Boolean))];
  const inPeriod = boards.filter(board => !period || board.period_type === period);
  const metrics = [...new Set(inPeriod.map(board => board.leaderboard_type).filter(Boolean))];
  const leaderboardsList = inPeriod.filter(board => !metric || board.leaderboard_type === metric);
  const selectedLeaderboard = leaderboardsList.find(board => board.id === boardId)
    || leaderboardsList.find(board => board.status === 'active') || leaderboardsList[0];
  const selectedLeaderboardId = selectedLeaderboard?.id || null;
  const leaderboard = selectedLeaderboard?.entries || [];

  // Realtime listener - live updates for venue leaderboard
  useEffect(() => {
    if (!venueId) return;
    let ch = supabase
      .channel(`lb:${venueId}:${selectedLeaderboardId || 'none'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_checkins', filter: `venue_id=eq.${venueId}` }, () => { refreshLeaderboard(); });
    if (selectedLeaderboardId) {
      ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: 'commander_leaderboard_entries', filter: `leaderboard_id=eq.${selectedLeaderboardId}` }, () => { refreshLeaderboard(); });
    }
    ch.subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [venueId, selectedLeaderboardId, refreshLeaderboard]);

  // AEO phase 3 (2026-09-18): the head used to sit below this guard.
  // The guard is true on the server, so the branch a crawler always
  // takes returned nothing and the page served a 200 with no title and
  // zero words. The head is hoisted above it and returned from it, so
  // the page says what it is before it says it is still loading.
  const pageHead = (
    <SEOHead
      title="Venue Leaderboard"
      description="Smarter.Poker - The Future Of The Game."
      noindex={true}
    />
  );

  if (!router.isReady) return pageHead;

  return (
    <CommanderPageShell>
    <>
      {pageHead}

      <div className="cmd-page">
        {/* Header */}
        <header className="cmd-header-full text-white">
          <div className="max-w-4xl mx-auto px-4 py-6">
            <div className="flex items-center gap-3 mb-2">
              <div className="cmd-icon-box cmd-icon-box-glow">
                <Trophy className="w-8 h-8" />
              </div>
              <h1 className="text-2xl font-bold">{venue?.name || t('leaderboard_title')}</h1>
            </div>
            <p className="text-white/80">{selectedLeaderboard?.name || t('leaderboard_title')}</p>
          </div>
        </header>

        <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>
          {/* Active Promotions */}
          {promotions.length > 0 && (
            <div>
              <h2 className="font-bold text-white uppercase tracking-wide text-sm mb-3 flex items-center gap-2">
                <Star className="w-5 h-5 text-[#22D3EE]" />
                Active Promotions
              </h2>
              <div className="grid gap-4 md:grid-cols-2">
                {promotions.map((promo) => (
                  <PromotionCard key={promo.id} promo={promo} />
                ))}
              </div>
            </div>
          )}

          {/* Available Leaderboards */}
          {(periods.length > 1 || metrics.length > 1 || period || metric) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid min-w-0 gap-1">Period
                <select className="cmd-input min-h-11 min-w-0 w-full" value={period} onChange={event => {
                  setPeriod(event.target.value); setMetric(''); setBoardId(null);
                }}>
                  <option value="">All Periods</option>
                  {periods.map(key => <option key={key} value={key}>{key.replaceAll('_', ' ')}</option>)}
                </select>
              </label>
              <label className="grid min-w-0 gap-1">Metric
                <select className="cmd-input min-h-11 min-w-0 w-full" value={metric} onChange={event => {
                  setMetric(event.target.value); setBoardId(null);
                }}>
                  <option value="">All Metrics</option>
                  {metrics.map(key => <option key={key} value={key}>{key.replaceAll('_', ' ')}</option>)}
                </select>
              </label>
            </div>
          )}
          {leaderboardsList.length > 0 && (
            <div>
              <h2 className="font-bold text-white uppercase tracking-wide text-sm mb-3 flex items-center gap-2">
                <Medal className="w-5 h-5 text-[#22D3EE]" />
                Available Leaderboards
              </h2>
              <div className="flex flex-wrap gap-2">
                {leaderboardsList.map((lb) => (
                  <button
                    key={lb.id}
                    onClick={() => setBoardId(lb.id)}
                    aria-pressed={selectedLeaderboard?.id === lb.id}
                    className={`min-h-11 max-w-full flex-wrap break-words px-3 py-2 rounded-lg text-sm font-medium transition-colors ${selectedLeaderboard?.id === lb.id
                        ? 'cmd-tab cmd-tab--active'
                        : 'cmd-tab'
                      }`}
                  >
                    <span>{lb.name}</span>
                    {lb.period_type && (
                      <span className="text-xs text-[#8FA6BE] ml-1">({lb.period_type})</span>
                    )}
                  </button>
                ))}
              </div>
              {selectedLeaderboard?.description && (
                <p className="text-sm text-[#9FB3C8] mt-2">{selectedLeaderboard.description}</p>
              )}
            </div>
          )}

          {error ? <button className="cmd-btn min-h-11" onClick={() => refreshLeaderboard()}>Retry Leaderboards</button> :
          (loading) ? (<div style={{ padding: 24 }}><SkeletonLoader variant="leaderboard" rows={8} /></div>) : leaderboard.length === 0 ? (
            <div className="cmd-panel p-8 text-center">
              <Trophy className="w-12 h-12 text-[#9CA3AF] mx-auto mb-3" />
              <p className="text-[#9FB3C8]">No Leaderboard Data Available</p>
            </div>
          ) : (
            <LeaderboardDisplay
              leaderboard={selectedLeaderboard}
              entries={leaderboard.map((player, idx) => ({
                // 2026-07-25 audit fix: real entries rows already carry rank,
                // score and a nested profiles object - prefer those, keep the
                // old flat fields as fallbacks, default missing numbers to 0.
                id: player.id,
                rank: player.rank ?? idx + 1,
                player_id: player.player_id || player.id,
                profiles: player.profiles || {
                  display_name: player.display_name || player.player_name,
                  avatar_url: player.avatar_url
                },
                hours_played: Number(player.hours_played ?? player.total_hours ?? player.score ?? 0),
                sessions_count: player.sessions_count ?? player.sessions ?? player.score ?? 0,
                points_earned: player.points_earned ?? player.points ?? player.score ?? 0,
                score: Number(player.score ?? player.total_buyins ?? 0)
              }))}
            />
          )}
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

LeaderboardPage.getLayout = commanderPageLayout;
