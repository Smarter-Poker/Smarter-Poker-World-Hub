/**
 * Player Session History Page
 * View past poker sessions with stats
 * Dark industrial sci-fi gaming theme
 */
import React from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { History, Clock, DollarSign, TrendingUp, FileText, ChevronRight } from 'lucide-react';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { usePersistedState } from '../../../../src/hooks/usePersistedState';
import { useRequireAuth, getAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import PostSessionGtoFlywheelCard from '../../../../src/components/commander/player/PostSessionGtoFlywheelCard';

function SessionCard({ session }) {
  const checkIn = new Date(session.check_in_at);
  const checkOut = session.check_out_at ? new Date(session.check_out_at) : null;
  const duration = session.total_time_minutes || 0;
  const hours = Math.floor(duration / 60);
  const minutes = duration % 60;

  return (
    <div className="cmd-panel p-4">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="font-semibold text-white">
            {session.venue_name || session.poker_venues?.name || 'Poker Room'}
          </p>
          <p className="text-sm text-[#9FB3C8]">
            {checkIn.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
          </p>
        </div>
        <span className={
          session.status === 'active'
            ? 'cmd-badge cmd-badge-live'
            : 'cmd-badge cmd-badge-chrome'
        }>
          {session.status === 'active' ? 'In Progress' : 'Completed'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-4 text-sm">
        <div>
          <p className="text-[#9FB3C8] flex items-center gap-1">
            <Clock className="w-4 h-4" />
            Duration
          </p>
          <p className="font-semibold text-white">
            {hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`}
          </p>
        </div>
        <div>
          <p className="text-[#9FB3C8] flex items-center gap-1">
            <DollarSign className="w-4 h-4" />
            Buy-In
          </p>
          <p className="font-semibold text-white">
            ${session.total_buyin || 0}
          </p>
        </div>
        <div>
          <p className="text-[#9FB3C8] flex items-center gap-1">
            <TrendingUp className="w-4 h-4" />
            Games
          </p>
          <p className="font-semibold text-white">
            {session.games_played || 0}
          </p>
        </div>
      </div>

      {session.stakes && (
        <div className="mt-3 pt-3 border-t border-[#445E77]">
          <span className="text-sm text-[#9FB3C8]">
            {session.stakes} {session.game_type?.toUpperCase() || 'NLHE'}
          </span>
        </div>
      )}
    </div>
  );
}

export default function PlayerHistoryPage() {
  const router = useRouter();

  const [selectedPeriod, setSelectedPeriod] = usePersistedState('sp-filters-commander-history', 'all'); // 'all', 'week', 'month', 'year'

  // Auth guard - resilient session check
  const { checking: authChecking } = useRequireAuth('/hub/commander/history');
  useTrainingBus('history');

  // SWR-backed session history - requests status=all & period=${selectedPeriod} with Bearer auth
  const { data: swrData, isLoading: loading } = useSWR(
    authChecking ? null : `/api/commander/sessions?status=all&period=${encodeURIComponent(selectedPeriod)}`,
    async (url) => {
      const token = getAccessToken();
      if (!token) return null;
      return fetch(url, { headers: { Authorization: `Bearer ${token}` } })
        .then(r => r.json())
        .then(data => {
          const rawList = data?.data?.sessions ?? data?.sessions ?? [];
          const sessionList = data?.success && Array.isArray(rawList) ? rawList : [];
          const totalSessions = sessionList.length;
          const totalMinutes = sessionList.reduce((sum, s) => sum + (s.total_time_minutes || 0), 0);
          const totalBuyins = sessionList.reduce((sum, s) => sum + (s.total_buyin || 0), 0);
          return {
            sessions: sessionList,
            stats: {
              totalSessions,
              totalHours: Math.round(totalMinutes / 60),
              totalBuyins,
              avgSession: totalSessions > 0 ? Math.round(totalMinutes / totalSessions / 60 * 10) / 10 : 0
            }
          };
        });
    }
  );
  const sessions = swrData?.sessions || [];
  const stats = swrData?.stats || { totalSessions: 0, totalHours: 0, totalBuyins: 0, avgSession: 0 };

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="Commander History"
        description="Smarter.Poker - The Future Of The Game."
        noindex={true}
      />

      <div className="cmd-page">
        {/* Header */}
        <header className="cmd-header-full text-white">
          <div className="max-w-lg mx-auto px-4 py-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="cmd-icon-box cmd-icon-box-glow">
                <History className="w-8 h-8" />
              </div>
              <h1 className="text-2xl font-bold">My History</h1>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 gap-3">
              <div className="cmd-inset rounded-lg p-3">
                <p className="text-[#9FB3C8] text-sm">Total Sessions</p>
                <p className="text-2xl font-bold text-white">{stats.totalSessions}</p>
              </div>
              <div className="cmd-inset rounded-lg p-3">
                <p className="text-[#9FB3C8] text-sm">Hours Played</p>
                <p className="text-2xl font-bold text-white">{stats.totalHours}h</p>
              </div>
              <div className="cmd-inset rounded-lg p-3">
                <p className="text-[#9FB3C8] text-sm">Total Buy-Ins</p>
                <p className="text-2xl font-bold text-white">${stats.totalBuyins.toLocaleString()}</p>
              </div>
              <div className="cmd-inset rounded-lg p-3">
                <p className="text-[#9FB3C8] text-sm">Avg Session</p>
                <p className="text-2xl font-bold text-white">{stats.avgSession}h</p>
              </div>
            </div>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-4">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>

          <PostSessionGtoFlywheelCard session={sessions[0] || null} />

          {/* Certified Win/Loss & W-2G Tax Center Link */}
          <button
            type="button"
            data-testid="open-tax-center-btn"
            onClick={() => router.push('/hub/commander/tax-center')}
            className="w-full cmd-panel p-4 flex items-center justify-between gap-3 text-left hover:border-[#22D3EE] transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#0A1525] border border-[#22D3EE]/40 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5 text-[#86DAFF]" aria-hidden="true" />
              </div>
              <div>
                <p className="font-bold text-[#F2F7FF] text-sm">Certified Tax &amp; Voucher Center</p>
                <p className="text-xs text-[#9FB3C8]">
                  Annual Win/Loss Statements, W-2G Records, &amp; SAT-ARENA Vouchers
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[#86DAFF] shrink-0" aria-hidden="true" />
          </button>

          {/* Filter */}
          <div className="flex gap-2 overflow-x-auto pb-2">
            {[
              { value: 'all', label: 'All Time' },
              { value: 'week', label: 'This Week' },
              { value: 'month', label: 'This Month' },
              { value: 'year', label: 'This Year' }
            ].map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => setSelectedPeriod(value)}
                className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${selectedPeriod === value
                  ? 'cmd-tab cmd-tab--active'
                  : 'cmd-tab'
                  }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Sessions List */}
          {loading ? (<div style={{ padding: 24 }}><SkeletonLoader variant="table" rows={8} /></div>) : sessions.length === 0 ? (
            <div className="cmd-panel p-8 text-center">
              <div className="cmd-icon-box mx-auto mb-3">
                <History className="w-6 h-6" />
              </div>
              <p className="text-[#9FB3C8]">No Sessions Found</p>
              <p className="text-sm text-[#9FB3C8] mt-1">
                Check In At A Venue To Start Tracking
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {sessions.map((session) => (
                <SessionCard key={session.id} session={session} />
              ))}
            </div>
          )}
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

PlayerHistoryPage.getLayout = commanderPageLayout;
