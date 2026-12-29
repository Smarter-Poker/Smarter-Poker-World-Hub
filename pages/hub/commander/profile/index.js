/**
 * Player Commander Profile Page
 * View personal stats, achievements, and preferences
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { User, Clock, DollarSign, MapPin, Calendar, TrendingUp, Award, Star, ChevronRight, Settings, Bell, History, Gift, Edit2, Globe, FileText, Building2, Save, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import { supabase } from '../../../../src/lib/supabase';
import { getAuthUser, getAccessToken, getFreshAccessToken, useRequireAuth } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import PlayerSeatPreferencesCard from '../../../../src/components/commander/player/PlayerSeatPreferencesCard';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import LeagueTrophyCase from '../../../../src/components/profile/LeagueTrophyCase';
import { openPageOverlay } from '../../../../src/stores/pageOverlayStore';

const resolveToken = async () =>
  typeof getFreshAccessToken === 'function'
    ? (await getFreshAccessToken().catch(() => null)) || getAccessToken()
    : getAccessToken();

const PROMO_PREF_TOGGLES = [
  { key: 'promotions', label: 'Promotional Offers & Splash Pots' },
  { key: 'high_hands', label: 'High Hand Jackpot Alerts' },
  { key: 'big_wins', label: 'Big Wins & Tournament Milestones' },
  { key: 'push', label: 'Web Push Alerts' },
  { key: 'sms', label: 'SMS Text Alerts' },
  { key: 'email', label: 'Email Digests' },
];

const DEFAULT_PROMO_PREFS = {
  promotions: true,
  big_wins: true,
  high_hands: true,
  sms: true,
  email: true,
  push: true,
};

function sanitizeLinkedAscii(value) {
  return String(value ?? '').replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-').trim();
}

export function normalizeLinkedCommanderAccounts(raw) {
  const root = raw?.data && typeof raw.data === 'object' ? raw.data : (raw || {});
  const entries = [];
  const seen = new Set();
  const pushEntry = (id, name, location, badge) => {
    const key = `${badge}:${id}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push({
      key,
      id: String(id),
      name: sanitizeLinkedAscii(name || 'Club Commander Room'),
      location: sanitizeLinkedAscii(location || ''),
      badge: sanitizeLinkedAscii(badge || 'Member'),
    });
  };
  for (const club of Array.isArray(root.clubs) ? root.clubs : []) {
    const venue = club?.venue || {};
    const id = club?.venue_id ?? venue?.id ?? club?.id;
    if (id == null) continue;
    const loc = [venue.city || club.city, venue.state || club.state].filter(Boolean).join(', ');
    pushEntry(id, venue.name || club.name || `Venue ${id}`, loc, club.tier ? `Owner · ${String(club.tier).toUpperCase()}` : 'Club Owner');
  }
  for (const staff of Array.isArray(root.staff_venues) ? root.staff_venues : []) {
    const venue = staff?.venue || {};
    const id = staff?.venue_id ?? venue?.id;
    if (id == null) continue;
    const loc = [venue.city, venue.state].filter(Boolean).join(', ');
    const roleLabel = staff?.role
      ? String(staff.role).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
      : 'Staff';
    pushEntry(id, venue.name || `Venue ${id}`, loc, roleLabel);
  }
  for (const group of Array.isArray(root.home_groups) ? root.home_groups : []) {
    if (!group?.id) continue;
    const loc = [group.city, group.state].filter(Boolean).join(', ');
    pushEntry(group.id, group.name || 'Home Game Club', loc, 'Home Game');
  }
  for (const mem of Array.isArray(root.memberships || root.accounts) ? (root.memberships || root.accounts) : []) {
    const id = mem?.venue_id ?? mem?.id;
    if (id == null) continue;
    const loc = [mem?.city, mem?.state].filter(Boolean).join(', ');
    pushEntry(id, mem?.venue_name || mem?.name || `Venue ${id}`, loc, mem?.tier || 'Linked Card');
  }
  return entries;
}

export function normalizePromoPreferences(raw) {
  const root = raw?.data && typeof raw.data === 'object' ? raw.data : (raw || {});
  const src =
    root.notification_preferences && typeof root.notification_preferences === 'object'
      ? root.notification_preferences
      : root;
  const out = {};
  for (const { key } of PROMO_PREF_TOGGLES) {
    if (typeof src[key] === 'boolean') out[key] = src[key];
    else if (typeof src[`${key}_enabled`] === 'boolean') out[key] = src[`${key}_enabled`];
    else out[key] = DEFAULT_PROMO_PREFS[key];
  }
  return out;
}

export function LinkedClubsAndPromoPrefsSection() {
  const { t } = usePlayerLocale();
  const tr = useCallback(
    (key, fallback) => {
      const val = typeof t === 'function' ? t(key) : '';
      return val && val !== key ? val : fallback;
    },
    [t]
  );

  const [linkedAccounts, setLinkedAccounts] = useState([]);
  const [prefs, setPrefs] = useState(() => ({ ...DEFAULT_PROMO_PREFS }));
  const [activePushCount, setActivePushCount] = useState(0);
  const [loadingLinked, setLoadingLinked] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);

  const submittingRef = useRef(false);
  const saveAbortRef = useRef(null);

  useEffect(() => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let active = true;
    (async () => {
      setLoadingLinked(true);
      try {
        const token = await resolveToken();
        if (!token || controller?.signal?.aborted || !active) return;
        const headers = { Authorization: `Bearer ${token}` };
        const [accountsRes, prefsRes] = await Promise.all([
          fetch('/api/commander/my-commander-accounts', {
            headers,
            cache: 'no-store',
            ...(controller ? { signal: controller.signal } : {}),
          }).catch(() => null),
          fetch('/api/commander/player/my-preferences', {
            headers,
            cache: 'no-store',
            ...(controller ? { signal: controller.signal } : {}),
          }).catch(() => null),
        ]);
        if (controller?.signal?.aborted || !active) return;
        if (accountsRes && accountsRes.ok) {
          const accJson = await accountsRes.json().catch(() => ({}));
          if (active) setLinkedAccounts(normalizeLinkedCommanderAccounts(accJson));
        }
        if (prefsRes && prefsRes.ok) {
          const prefJson = await prefsRes.json().catch(() => ({}));
          if (active) {
            setPrefs(normalizePromoPreferences(prefJson));
            setActivePushCount(Number(prefJson?.data?.active_push_subscriptions || 0) || 0);
          }
        }
      } catch (err) {
        if (err?.name !== 'AbortError' && active) {
          setStatusBanner({ kind: 'error', text: 'Could Not Load Linked Club Preferences' });
        }
      } finally {
        if (active && !controller?.signal?.aborted) setLoadingLinked(false);
      }
    })();
    return () => {
      active = false;
      controller?.abort();
      saveAbortRef.current?.abort();
    };
  }, []);

  const handleToggle = (key) => {
    if (submittingRef.current) return;
    setStatusBanner(null);
    setPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSavePreferences = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;

    saveAbortRef.current?.abort();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    saveAbortRef.current = controller;

    setSaving(true);
    setStatusBanner(null);

    try {
      const token = await resolveToken();
      if (controller?.signal?.aborted) return;
      if (!token) {
        setStatusBanner({ kind: 'error', text: 'Sign In Required To Save Preferences' });
        return;
      }

      const notificationPreferences = {
        promotions: Boolean(prefs.promotions),
        big_wins: Boolean(prefs.big_wins),
        high_hands: Boolean(prefs.high_hands),
        sms: Boolean(prefs.sms),
        email: Boolean(prefs.email),
        push: Boolean(prefs.push),
      };

      const res = await fetch('/api/commander/player/my-preferences', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ notification_preferences: notificationPreferences }),
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (controller?.signal?.aborted) return;
      const json = await res.json().catch(() => ({}));

      if (!res.ok || json?.success === false) {
        const msg =
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || `Failed To Save Alert Preferences (${res.status})`;
        setStatusBanner({ kind: 'error', text: sanitizeLinkedAscii(msg) });
        return;
      }

      setPrefs(normalizePromoPreferences(json));
      setStatusBanner({
        kind: 'success',
        text: sanitizeLinkedAscii(json?.message || 'Alert Preferences Saved'),
      });
    } catch (err) {
      if (err?.name !== 'AbortError' && !controller?.signal?.aborted) {
        setStatusBanner({ kind: 'error', text: 'Failed To Save Alert Preferences' });
      }
    } finally {
      submittingRef.current = false;
      if (!controller?.signal?.aborted) setSaving(false);
    }
  };

  return (
    <section
      data-testid="linked-club-accounts-prefs-card"
      aria-labelledby="linked-clubs-card-heading"
      className="rounded-2xl bg-[#0B1426] border border-[#1054AE]/60 p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#132240] border border-[#1054AE] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5 text-[#F2F7FF]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 id="linked-clubs-card-heading" className="text-base font-extrabold text-[#F2F7FF]">
              {tr('linked_clubs_title', 'Linked Club Memberships')}
            </h2>
            <p className="text-xs text-[#BDD0E2] mt-0.5">
              {tr('linked_clubs_subtitle', 'Your Active Club Commander Cards Across Venues')}
            </p>
          </div>
        </div>

        {activePushCount > 0 && (
          <span className="px-2.5 py-1 rounded-full bg-[#1054AE]/30 border border-[#1054AE] text-[11px] font-bold text-[#F2F7FF]">
            {`${activePushCount} Active Push ${activePushCount === 1 ? 'Device' : 'Devices'}`}
          </span>
        )}
      </div>

      {loadingLinked ? (
        <div className="py-4 flex items-center justify-center gap-2 text-xs font-semibold text-[#BDD0E2]">
          <Loader2 className="w-4 h-4 animate-spin text-[#F2F7FF]" aria-hidden="true" />
          <span>Loading Linked Club Memberships...</span>
        </div>
      ) : linkedAccounts.length === 0 ? (
        <div
          role="status"
          data-testid="linked-clubs-empty"
          className="rounded-xl bg-[#132240]/70 border border-[#445E77]/70 p-3.5 text-center text-xs font-semibold text-[#BDD0E2]"
        >
          {tr('linked_clubs_empty', 'No Linked Club Memberships Found Yet')}
        </div>
      ) : (
        <div
          data-testid="linked-clubs-list"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
            gap: '0.625rem',
          }}
        >
          {linkedAccounts.map((acc) => (
            <div
              key={acc.key}
              data-testid={`linked-club-row-${acc.id}`}
              className="rounded-xl bg-[#132240] border border-[#445E77] p-3 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#F2F7FF] truncate">{acc.name}</p>
                {acc.location && <p className="text-[11px] text-[#9FB3C8] truncate">{acc.location}</p>}
              </div>
              <span className="px-2 py-0.5 rounded bg-[#1054AE]/35 border border-[#1054AE] text-[10px] font-extrabold text-[#F2F7FF] shrink-0">
                {acc.badge}
              </span>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSavePreferences} data-testid="promo-preferences-form" className="space-y-3 pt-1">
        <div className="flex items-center gap-2 text-xs font-extrabold text-[#F2F7FF]">
          <Bell className="w-4 h-4 text-[#F2F7FF]" aria-hidden="true" />
          <span>Promotional &amp; Jackpot Alert Channels</span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))',
            gap: '0.5rem',
          }}
        >
          {PROMO_PREF_TOGGLES.map((item) => {
            const enabled = Boolean(prefs[item.key]);
            return (
              <button
                key={item.key}
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label={item.label}
                data-testid={`promo-pref-toggle-${item.key}`}
                onClick={() => handleToggle(item.key)}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                  enabled
                    ? 'bg-[#132240] border-[#1054AE] text-[#F2F7FF]'
                    : 'bg-[#0B1426] border-[#445E77] text-[#9FB3C8]'
                }`}
              >
                <span className="text-xs font-bold">{item.label}</span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                    enabled ? 'bg-[#1054AE] text-[#F2F7FF]' : 'bg-[#132240] text-[#9FB3C8]'
                  }`}
                >
                  {enabled ? 'On' : 'Off'}
                </span>
              </button>
            );
          })}
        </div>

        {statusBanner && (
          <div
            role={statusBanner.kind === 'success' ? 'status' : 'alert'}
            data-testid="promo-prefs-status"
            className={`rounded-xl p-3 border text-xs font-bold flex items-center gap-2 ${
              statusBanner.kind === 'success'
                ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                : 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#EF4444]'
            }`}
          >
            {statusBanner.kind === 'success' ? (
              <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{statusBanner.text}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          data-testid="promo-prefs-save-btn"
          className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-[#1054AE] hover:bg-[#0C55C0] border border-[#1054AE] text-xs font-extrabold text-[#F2F7FF] inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{tr('promo_prefs_save_btn', 'Save Alert Preferences')}</span>
        </button>
      </form>
    </section>
  );
}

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

          <LinkedClubsAndPromoPrefsSection />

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
