/**
 * Player Commander Profile Page
 * View personal stats, achievements, and preferences
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { User, Clock, DollarSign, MapPin, Calendar, TrendingUp, Award, Star, ChevronRight, Settings, Bell, History, Gift, Edit2, Globe, FileText } from 'lucide-react';
import { supabase } from '../../../../src/lib/supabase';
import { getAuthUser, getAccessToken, getFreshAccessToken, useRequireAuth } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import PlayerSeatPreferencesCard from '../../../../src/components/commander/player/PlayerSeatPreferencesCard';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import LeagueTrophyCase from '../../../../src/components/profile/LeagueTrophyCase';
import { openPageOverlay } from '../../../../src/stores/pageOverlayStore';

const LinkedClubAccountsAndPrefsCard = dynamic(
  () => import('../../../../src/components/commander/player/LinkedClubAccountsAndPrefsCard'),
  { ssr: false }
);

const resolveToken = async () =>
  typeof getFreshAccessToken === 'function'
    ? (await getFreshAccessToken().catch(() => null)) || getAccessToken()
    : getAccessToken();

function StatCard({ icon: Icon, label, value, subtext, color = '#22D3EE' }) {
  return (
    <div className="cmd-panel p-4">
      <div className="flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-full flex items-center justify-center border-2"
          style={{ backgroundColor: `${color}15`, borderColor: `${color}40` }}
        >
          <Icon className="w-5 h-5" style={{ color }} />
        </div>
        <div>
          <p className="text-2xl font-bold text-white">{value}</p>
          <p className="text-sm text-[#9FB3C8]">{label}</p>
          {subtext && <p className="text-xs text-[#9FB3C8]">{subtext}</p>}
        </div>
      </div>
    </div>
  );
}

function AchievementBadge({ achievement }) {
  const isUnlocked = achievement.unlocked;

  return (
    <div className={`flex items-center gap-3 p-3 rounded-lg ${isUnlocked ? 'bg-[#22D3EE]/10 border border-[#22D3EE]/30' : 'bg-[#0F1C32] border border-[#445E77]'}`}>
      <div className={`w-12 h-12 rounded-full flex items-center justify-center border-2 ${isUnlocked ? 'bg-[#22D3EE] border-[#22D3EE]' : 'bg-[#132240] border-[#445E77]'}`}>
        <Award className={`w-6 h-6 ${isUnlocked ? 'text-white' : 'text-[#9FB3C8]'}`} />
      </div>
      <div className="flex-1">
        <p className={`font-medium ${isUnlocked ? 'text-white' : 'text-[#9FB3C8]'}`}>
          {achievement.name}
        </p>
        <p className="text-sm text-[#9FB3C8]">{achievement.description}</p>
      </div>
      {isUnlocked && (
        <Star className="w-5 h-5 text-[#22D3EE] fill-[#22D3EE]" />
      )}
    </div>
  );
}

function FavoriteVenue({ venue, rank }) {
  return (
    <div className="flex items-center gap-3 p-3 cmd-panel">
      <div className="w-8 h-8 rounded-full bg-[#22D3EE]/10 border border-[#22D3EE]/30 flex items-center justify-center">
        <span className="text-sm font-bold text-[#22D3EE]">{rank}</span>
      </div>
      <div className="flex-1">
        <p className="font-medium text-white">{venue.name}</p>
        {/* 2026-07-25 audit fix: favorite_venues rows carry id/name/city/state
            only - show location instead of undefined session counts. */}
        <p className="text-sm text-[#9FB3C8]">
          {venue.sessions != null
            ? `${venue.sessions} Sessions`
            : [venue.city, venue.state].filter(Boolean).join(', ') || 'Recent Venue'}
        </p>
      </div>
      {venue.hours != null && <p className="text-sm text-[#9FB3C8]">{venue.hours}h</p>}
    </div>
  );
}

export default function PlayerProfilePage() {
  const router = useRouter();
  const { t } = usePlayerLocale();

  const [recommendations, setRecommendations] = useState([]);
  const [hasClubPage, setHasClubPage] = useState(null);

  const { checking: authChecking } = useRequireAuth('/hub/commander/profile');
  useTrainingBus('profile');

  // Distinct SWR key (profile/achievements/edit/settings used to collide on
  // '/api/commander/profile' with different shapes) and null until auth ready
  // so swrLocalStorageProvider never mismatches SSR on repeat visits.
  const { data: swrData, isLoading: loading, mutate: refreshProfile } = useSWR(authChecking ? null : 'commander:profile:overview', async () => {
    const token = await resolveToken();
    if (!token) return null;
    const h = { Authorization: `Bearer ${token}` };
    const [profileRes, statsRes, sessionsRes] = await Promise.all([
      fetch('/api/commander/profile', { headers: h }).catch(() => ({ ok: false })),
      fetch('/api/commander/profile/stats', { headers: h }).catch(() => ({ ok: false })),
      fetch('/api/commander/sessions?status=all&limit=100', { headers: h }).catch(() => ({ ok: false })),
    ]);
    if (!profileRes.ok) throw new Error(`Request failed (${profileRes.status})`);
    const [profileData, statsData, sessionsData] = await Promise.all([
      profileRes.json(),
      statsRes.ok ? statsRes.json().catch(() => ({})) : {},
      sessionsRes.ok ? sessionsRes.json().catch(() => ({})) : {},
    ]);
    // Load live games at the player's favorite or nearby Commander rooms via the
    // public live-games endpoint (the AI recommendations endpoint is staff-only).
    if (profileData.success && profileData.data?.profile?.id) {
      fetch('/api/commander/games/live')
        .then((r) => (r.ok ? r.json() : null))
        .then((live) => {
          const games = Array.isArray(live?.data?.games) ? live.data.games : [];
          const favIds = new Set((profileData.data?.profile?.favorite_venues || []).map((v) => String(v.id)));
          const sorted = [...games].sort((a, b) => Number(favIds.has(String(b.venue_id))) - Number(favIds.has(String(a.venue_id))));
          const recs = sorted.slice(0, 3).map((g) => ({
            id: g.id,
            venue_id: g.venue_id,
            title: `${g.stakes || ''} ${(g.game_type || 'NLHE').toUpperCase()}`.trim(),
            reason: g.poker_venues?.name
              ? `Live Now At ${g.poker_venues.name}`
              : 'Live Game Running Now',
          }));
          setRecommendations(recs);
        })
        .catch((e) => console.warn('[App] Handled promise rejection:', e?.message || e));
    }
    const rawStats = statsData?.success ? (statsData.data?.stats || null) : null;
    const rawSessions = sessionsData?.success
      ? (sessionsData.data?.sessions || sessionsData.sessions || [])
      : [];
    const sessionsBuyinSum = Array.isArray(rawSessions)
      ? rawSessions.reduce((acc, s) => acc + (Number(s?.total_buyin ?? s?.buyin_amount ?? 0) || 0), 0)
      : 0;
    const resolvedTotalSessions = rawStats?.total_sessions ?? (Array.isArray(rawSessions) ? rawSessions.length : 0);
    const resolvedTotalHours = rawStats?.total_hours ?? (
      Array.isArray(rawSessions)
        ? Math.round(rawSessions.reduce((acc, s) => acc + (Number(s?.total_time_minutes ?? 0) || 0), 0) / 60)
        : 0
    );
    const statsBuyins = Number(rawStats?.total_buyins ?? rawStats?.total_buyin);
    const resolvedTotalBuyins = Number.isFinite(statsBuyins) && statsBuyins > 0
      ? statsBuyins
      : sessionsBuyinSum;
    const mappedStats = (rawStats || Array.isArray(rawSessions)) ? {
      totalSessions: resolvedTotalSessions,
      totalHours: resolvedTotalHours,
      totalBuyins: resolvedTotalBuyins,
      avgSession: (resolvedTotalSessions > 0 && resolvedTotalHours != null)
        ? Math.round((resolvedTotalHours / resolvedTotalSessions) * 10) / 10
        : 0,
      compBalance: rawStats?.total_comps_earned ?? 0,
      memberLevel: rawStats?.member_level || null,
      currentStreak: rawStats?.current_streak ?? 0,
    } : null;
    const rawAchievements = profileData.success
      ? (profileData.data?.profile?.achievements || profileData.data?.achievements || [])
      : [];
    return {
      profile: profileData.success ? profileData.data?.profile : null,
      // API only returns earned achievements - mark them unlocked for the UI.
      achievements: rawAchievements.map(a => ({ ...a, unlocked: a.unlocked ?? true })),
      stats: mappedStats,
      favoriteVenues: profileData.success ? (profileData.data?.profile?.favorite_venues || []) : []
    };
  });
  const profile = swrData?.profile || null;
  const achievements = swrData?.achievements || [];
  const stats = swrData?.stats || null;
  const favoriteVenues = swrData?.favoriteVenues || [];

  // Check if user has a club page
  useEffect(() => {
    const _c = new AbortController();

    (async () => {
      try {
        const user = getAuthUser();
        if (user) {
          const token = await resolveToken();
          const res = await fetch(`/api/social/pages?owner_id=${user.id}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: _c.signal });
          if (!res.ok) throw new Error(`Request failed (${res.status})`);
          const json = await res.json();
          setHasClubPage(json.success && json.data && json.data.length > 0 ? json.data[0].id : false);
        }
      } catch (e) { if (!_c.signal.aborted) setHasClubPage(false); }
    })();
    return () => _c.abort();
  }, []);
  // Realtime subscription - live updates
  useEffect(() => {
    if (!profile?.id) return;
    const _ch = supabase
      .channel(`cmd-profile:${profile.id}`)
      // commander_members has no user_id column (venue-scoped membership cards
      // joined by email/phone, not by auth.uid). Subscription removed -
      // refreshProfile is also triggered by other events.
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'commander_player_stats', filter: `player_id=eq.${profile.id}` }, () => { refreshProfile(); })
      .subscribe();
    return () => { supabase.removeChannel(_ch); };
  }, [profile?.id, refreshProfile]);

  const menuItems = [
    { href: hasClubPage ? `/hub/social-media?viewPage=${hasClubPage}` : '/hub/social-media?createPage=true', label: hasClubPage ? 'Club Page' : 'Create Club Page', icon: Globe },
    { href: '/hub/commander/history', label: 'Session History', icon: History },
    { href: '/hub/commander/tax-center', label: 'Certified Tax & Vouchers', icon: FileText },
    { href: '/hub/commander/rewards', label: 'Rewards & Comps', icon: Gift },
    /**
     * NOTIFICATIONS OPENS A POPUP, NOT A PAGE (Dan, 2026-09-02): "IT SHOULD
     * CREATE A 'FULL SCREEN POP UP' SO YOU STAY ON THE PAGE YOU WERE ON...
     * THIS SHOULD WORK LIKE THIS INSIDE THE WORLD HUB, CLUB ARENA AND CLUB
     * COMMANDER PAGES."
     *
     * It opens the CANONICAL feed (/hub/notifications), not the Commander-only
     * page this entry used to push to. Two reasons, and the second is not a
     * preference:
     *
     *   1. Dan, 2026-08-25: "we need ONE DISPLAY." Commander notifications are
     *      the same player's notifications.
     *   2. pages/hub/commander/notifications/index.js reads
     *      /api/commander/notifications/my, /[id] and /mark-all-read - and
     *      pages/api/commander/ in this repo contains only home-games/ and
     *      tournaments/. Those three endpoints do not exist here, so that page
     *      has been rendering a permanent empty state. Pointing this entry at
     *      a working feed fixes a dead surface as well as the popup.
     *
     * The Commander page and its missing API are left in place and raised as
     * follow-up work rather than deleted here - see the changelog entry.
     */
    { href: '/hub/notifications', overlay: 'notifications', label: 'Notifications', icon: Bell },
    { href: '/hub/commander/profile/settings', label: 'Settings', icon: Settings }
  ];

  if (loading) return <div style={{ padding: 40 }}><SkeletonLoader variant="profile" count={1} /></div>;

  const memberSince = profile?.member_since ? new Date(profile.member_since) : null;
  const unlockedCount = achievements.filter(a => a.unlocked).length;

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="Player Profile"
        description="Smarter.Poker - The Future Of The Game."
        noindex={true}
      />

      <div className="cmd-page">
        {/* Header */}
        <header className="cmd-header-full">
          <div className="max-w-lg mx-auto px-4 py-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-4">
                <div className="cmd-icon-box cmd-icon-box-glow w-16 h-16">
                  <User className="w-8 h-8" />
                </div>
                <div>
                  <h1 className="text-xl font-extrabold text-white tracking-wider">{profile?.display_name || t('profile_title')}</h1>
                  <p className="text-[#9FB3C8] text-sm font-medium">
                    {stats?.memberLevel || 'Member'} Since {memberSince?.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) || 'N/A'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => router.push('/hub/commander/profile/edit')}
                className="p-2 bg-[#132240] border-2 border-[#445E77] rounded-lg hover:border-[#22D3EE] transition-colors"
              >
                <Edit2 className="w-5 h-5 text-[#22D3EE]" />
              </button>
            </div>

            {/* Member Level Badge */}
            {stats?.memberLevel && (
              <div className="flex items-center gap-2 cmd-badge cmd-badge-warning w-fit">
                <Star className="w-5 h-5 text-[#22D3EE] fill-[#22D3EE]" />
                <span>{stats.memberLevel} Member</span>
                {stats.compBalance > 0 && (
                  <span className="ml-2 px-2 py-0.5 bg-[#10B981] text-white text-xs rounded font-bold">
                    ${stats.compBalance} Comps
                  </span>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-bold text-[#86DAFF]">{t('profile_title')}</span>
            <PlayerLocaleSwitcher />
          </div>

          <PlayerSeatPreferencesCard />

          <LinkedClubAccountsAndPrefsCard />

          {/* Stats Grid */}
          <section>
            <h2 className="font-bold text-white mb-3 uppercase tracking-wide text-sm">Your Stats</h2>
            <div className="grid grid-cols-2 gap-3">
              <StatCard
                icon={Calendar}
                label="Sessions"
                value={stats?.totalSessions || 0}
                color="#22D3EE"
              />
              <StatCard
                icon={Clock}
                label="Hours Played"
                value={`${stats?.totalHours || 0}h`}
                color="#10B981"
              />
              <StatCard
                icon={DollarSign}
                label="Total Buy-Ins"
                value={`$${(stats?.totalBuyins || 0).toLocaleString()}`}
                color="#22D3EE"
              />
              <StatCard
                icon={TrendingUp}
                label="Avg Session"
                value={`${stats?.avgSession || 0}h`}
                color="#5AA9FF"
              />
            </div>
          </section>

          {/* Streak */}
          {stats?.currentStreak > 0 && (
            <div className="cmd-panel p-4" style={{ borderColor: '#22D3EE', boxShadow: '0 0 20px rgba(34, 211, 238,0.2)' }}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[#22D3EE] text-sm font-bold uppercase tracking-wide">Current Streak</p>
                  <p className="text-2xl font-bold text-white">{stats.currentStreak} Days</p>
                </div>
                <TrendingUp className="w-10 h-10 text-[#22D3EE] opacity-50" />
              </div>
            </div>
          )}

          {/* Favorite Venues */}
          {favoriteVenues.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-bold text-white uppercase tracking-wide text-sm">Favorite Venues</h2>
                <button
                  onClick={() => router.push('/hub/commander/venues')}
                  className="text-sm text-[#22D3EE] font-bold uppercase tracking-wide"
                >
                  Find More
                </button>
              </div>
              <div className="space-y-2">
                {favoriteVenues.slice(0, 3).map((venue, index) => (
                  <FavoriteVenue key={venue.id} venue={venue} rank={index + 1} />
                ))}
              </div>
            </section>
          )}

          {/* AI Recommendations */}
          {recommendations.length > 0 && (
            <section>
              <h2 className="font-bold text-white mb-3 uppercase tracking-wide text-sm">Recommended For You</h2>
              <div className="space-y-2">
                {recommendations.slice(0, 3).map((rec, index) => (
                  <button
                    key={rec.id || index}
                    onClick={() => rec.venue_id && router.push(`/hub/commander/venues/${rec.venue_id}`)}
                    className="w-full text-left cmd-panel p-4 hover:border-[#22D3EE] transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-white">{rec.title || rec.game_type}</p>
                        <p className="text-sm text-[#9FB3C8]">{rec.reason || rec.description}</p>
                      </div>
                      <ChevronRight className="w-5 h-5 text-[#9FB3C8]" />
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Club Commander League Trophies */}
          {profile?.id && <LeagueTrophyCase userId={profile.id} isOwnProfile={true} />}

          {/* Achievements */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-white uppercase tracking-wide text-sm">Achievements</h2>
              <span className="text-sm text-[#9FB3C8] font-bold">
                {unlockedCount}/{achievements.length} Unlocked
              </span>
            </div>
            <div className="space-y-2">
              {achievements.slice(0, 4).map((achievement) => (
                <AchievementBadge key={achievement.id} achievement={achievement} />
              ))}
            </div>
            {achievements.length > 4 && (
              <button
                onClick={() => router.push('/hub/commander/profile/achievements')}
                className="w-full mt-3 py-3 text-[#22D3EE] font-bold text-sm hover:bg-[#22D3EE]/5 rounded-lg transition-colors uppercase tracking-wide"
              >
                View All Achievements
              </button>
            )}
          </section>

          {/* Quick Links */}
          <section>
            <h2 className="font-bold text-white mb-3 uppercase tracking-wide text-sm">Quick Links</h2>
            <div className="cmd-panel overflow-hidden p-0">
              {menuItems.map(({ href, label, overlay, icon: Icon }, index) => (
                <button
                  key={href}
                  onClick={() => (overlay ? openPageOverlay(overlay) : router.push(href))}
                  className={`w-full flex items-center justify-between p-4 hover:bg-[#0F1C32] transition-colors ${index < menuItems.length - 1 ? 'border-b border-[#445E77]' : ''
                    }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className="w-5 h-5 text-[#9FB3C8]" />
                    <span className="font-medium text-white">{label}</span>
                  </div>
                  <ChevronRight className="w-5 h-5 text-[#9FB3C8]" />
                </button>
              ))}
            </div>
          </section>

          {/* Find Games CTA */}
          <button
            onClick={() => router.push('/hub/commander/venues')}
            className="cmd-btn cmd-btn-primary w-full justify-center text-lg"
          >
            <MapPin className="w-6 h-6" />
            FIND POKER GAMES
          </button>
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

PlayerProfilePage.getLayout = commanderPageLayout;
