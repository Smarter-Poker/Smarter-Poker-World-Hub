/**
 * Player Profile Settings Page
 * Notification preferences, privacy, display settings
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useRef, useEffect, useCallback } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { ArrowLeft, Bell, Eye, Shield, Save, Loader2, RefreshCw, Building2, CheckCircle, AlertCircle } from 'lucide-react';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import PlayerSeatPreferencesCard from '../../../../src/components/commander/player/PlayerSeatPreferencesCard';
import VerifiedCommanderSeal from '../../../../src/components/bankroll/VerifiedCommanderSeal';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';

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

function ToggleSetting({ label, description, value, onChange }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div>
        <p className="font-medium text-white text-sm">{label}</p>
        {description && <p className="text-xs text-[#9FB3C8] mt-0.5">{description}</p>}
      </div>
      <button
        role="switch"
        aria-checked={Boolean(value)}
        aria-label={label}
        onClick={() => onChange(!value)}
        className="w-11 h-11 shrink-0 grid place-items-center"
      >
        <span className={`block w-11 h-6 rounded-full transition-colors relative ${value ? 'bg-[#22D3EE]' : 'bg-[#445E77]'}`}>
          <span className={`w-5 h-5 rounded-full bg-white absolute left-0 top-0.5 transition-transform ${value ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
        </span>
      </button>
    </div>
  );
}

export default function ProfileSettingsPage() {
  const { checking, user } = useRequireAuth('/hub/commander/profile/settings');
  useTrainingBus('profile-settings');
  return checking || !user?.id ? <Loader2 aria-label="Loading Settings" /> : <Settings key={user.id} playerId={user.id} />;
}

function Settings({ playerId }) {
  const router = useRouter();
  const { t } = usePlayerLocale();
  const [failure, setFailure] = useState(false);
  const busy = useRef(false);
  const autoSyncSubmittingRef = useRef(false);
  const [changes, setChanges] = useState({});
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [autoSyncBusy, setAutoSyncBusy] = useState(false);
  const [autoSyncNotice, setAutoSyncNotice] = useState(null);
  const defaults = {
    notifications_waitlist: true, notifications_promotions: true,
    notifications_tournaments: true, notifications_push: true,
    notifications_sms: false, privacy_show_stats: true,
    privacy_show_activity: true, privacy_show_venues: false,
    display_compact_mode: false
  };

  const { data, error, isLoading: loading, mutate } = useSWR(playerId ? ['commander:profile:settings', playerId] : null, async () => {
    const token = await resolveToken();
    if (!token) throw new Error('Sign In Required');
    const res = await fetch('/api/commander/profile', { headers: { Authorization: `Bearer ${token}` } });
    const body = await res.json();
    const profile = body?.data?.profile;
    if (!res.ok || body?.success !== true || !profile || profile.id !== playerId) throw new Error('Profile Unavailable');
    return profile.settings || {};
  });
  const settings = { ...defaults, ...data, ...changes };

  async function handleSave() {
    if (busy.current || !data || error) return;
    busy.current = true;
    setFailure(false);
    setSuccess(false);
    setSaving(true);
    try {
      const token = await resolveToken();
      const res = await fetch('/api/commander/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ settings })
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data?.success !== true || data.error || data.data?.updated !== true) throw new Error('Save Unconfirmed');
      await mutate(settings, { revalidate: false });
      setChanges({});
      setSuccess(true);
      busEmit.dataMutated('profile');
    } catch {
      setFailure(true);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const { data: autoSyncData, mutate: mutateAutoSync } = useSWR(
    playerId ? ['commander:bankroll:auto-sync', playerId] : null,
    async () => {
      const token = await resolveToken();
      if (!token) return null;
      const res = await fetch('/api/bankroll/auto-sync-commander', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => null);
      return res.ok && body?.success ? body.data : null;
    }
  );

  async function handleToggleBankrollAutoSync(nextEnabled) {
    if (autoSyncSubmittingRef.current || autoSyncBusy) return;
    autoSyncSubmittingRef.current = true;
    setAutoSyncBusy(true);
    setAutoSyncNotice(null);
    try {
      const token = await resolveToken();
      if (!token) throw new Error('Sign In Required');
      const res = await fetch('/api/bankroll/auto-sync-commander', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'toggle', enabled: Boolean(nextEnabled) }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || body?.success !== true) throw new Error(body?.error || 'Could Not Update Auto-Sync');
      await mutateAutoSync(body.data, { revalidate: false });
      setAutoSyncNotice(nextEnabled ? 'Verified Bankroll Auto-Sync Enabled' : 'Verified Bankroll Auto-Sync Paused');
    } catch (err) {
      setAutoSyncNotice(err?.message || 'Could Not Update Auto-Sync');
    } finally {
      autoSyncSubmittingRef.current = false;
      setAutoSyncBusy(false);
    }
  }

  async function handleSyncCommanderSessionsNow() {
    if (autoSyncSubmittingRef.current || autoSyncBusy) return;
    autoSyncSubmittingRef.current = true;
    setAutoSyncBusy(true);
    setAutoSyncNotice(null);
    try {
      const token = await resolveToken();
      if (!token) throw new Error('Sign In Required');
      const res = await fetch('/api/bankroll/auto-sync-commander', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'sync' }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || body?.success !== true) throw new Error(body?.error || 'Could Not Sync Sessions');
      await mutateAutoSync(body.data, { revalidate: false });
      const synced = Number(body.data?.synced_count || 0);
      setAutoSyncNotice(
        synced > 0
          ? `Synced ${synced} Verified Session${synced === 1 ? '' : 's'} To Bankroll`
          : 'All Completed Sessions Already Synced'
      );
    } catch (err) {
      setAutoSyncNotice(err?.message || 'Could Not Sync Sessions');
    } finally {
      autoSyncSubmittingRef.current = false;
      setAutoSyncBusy(false);
    }
  }

  const updateSetting = (key, value) => {
    if (busy.current) return;
    setSuccess(false);
    setFailure(false);
    setChanges(prev => ({ ...prev, [key]: value }));
  };

  if (loading) {
    return (
      <div className="cmd-page flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#22D3EE]" />
      </div>
    );
  }

  return (
    <CommanderPageShell>
    <>
      <SEOHead
                title="Profile Settings"
                description="Smarter.Poker - The Future Of The Game."
                noindex={true}
            />
      <div className="cmd-page" style={{ fontFamily: 'Inter, sans-serif' }}>
        <div className="cmd-back-row">
          <button type="button" className="cmd-back-link" onClick={() => router.push('/hub/commander/profile')}>
            <ArrowLeft size={20} className="text-[#9FB3C8]" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-bar">
          <div className="max-w-lg mx-auto px-4 py-3 flex items-center gap-4">
            <h1 className="text-lg font-bold text-white">{t('profile_settings_title')}</h1>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>

          <PlayerSeatPreferencesCard />

          <LinkedClubsAndPromoPrefsSection />

          {/* Verified Bankroll Auto-Sync (P5-24) */}
          <section className="cmd-panel p-4 space-y-3" data-testid="bankroll-auto-sync-card">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="font-bold text-white text-sm uppercase tracking-wide">Bankroll Auto-Sync</h2>
              <VerifiedCommanderSeal compact />
            </div>
            <ToggleSetting
              label="Auto-Sync Completed Commander Sessions"
              description="Automatically Stamp And Sync Completed Floor Sessions Into Your World Hub Bankroll"
              value={Boolean(autoSyncData?.commander_bankroll_auto_sync)}
              onChange={handleToggleBankrollAutoSync}
            />
            <div className="flex items-center justify-between gap-2 text-xs text-[#9FB3C8]">
              <span>
                Verified Synced Sessions: <strong className="text-white">{Number(autoSyncData?.verified_synced_count || 0)}</strong>
              </span>
              <button
                type="button"
                data-testid="bankroll-auto-sync-now-btn"
                disabled={autoSyncBusy}
                onClick={handleSyncCommanderSessionsNow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#22D3EE]/50 text-[#86DAFF] hover:text-white font-bold disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${autoSyncBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Sync Completed Sessions Now</span>
              </button>
            </div>
            {autoSyncNotice && (
              <p role="status" className="text-xs text-[#10B981] font-medium">{autoSyncNotice}</p>
            )}
          </section>

          {error || !data ? (
            <section className="cmd-panel p-4">
              <p role="alert">Settings Unavailable</p>
              <button className="cmd-btn min-h-11" onClick={() => mutate()}>Try Again</button>
            </section>
          ) : <fieldset className="min-w-0 space-y-6" disabled={saving}>
          {/* Notifications */}
          <section className="cmd-panel p-4">
            <div className="flex items-center gap-2 mb-3">
              <Bell size={18} className="text-[#22D3EE]" />
              <h2 className="font-bold text-white text-sm uppercase tracking-wide">Notifications</h2>
            </div>
            <div className="divide-y divide-[#445E77]/50">
              <ToggleSetting
                label="Waitlist Updates"
                description="Get Notified When Your Position Changes"
                value={settings.notifications_waitlist}
                onChange={(v) => updateSetting('notifications_waitlist', v)}
              />
              <ToggleSetting
                label="Promotions"
                description="High Hand Alerts, Bonus Notifications"
                value={settings.notifications_promotions}
                onChange={(v) => updateSetting('notifications_promotions', v)}
              />
              <ToggleSetting
                label="Tournaments"
                description="Registration Reminders, Results"
                value={settings.notifications_tournaments}
                onChange={(v) => updateSetting('notifications_tournaments', v)}
              />
              <ToggleSetting
                label="Push Notifications"
                description="Receive Push Notifications On This Device"
                value={settings.notifications_push}
                onChange={(v) => updateSetting('notifications_push', v)}
              />
              <ToggleSetting
                label="SMS Notifications"
                description="Receive Text Messages For Important Updates"
                value={settings.notifications_sms}
                onChange={(v) => updateSetting('notifications_sms', v)}
              />
            </div>
          </section>

          {/* Privacy */}
          <section className="cmd-panel p-4">
            <div className="flex items-center gap-2 mb-3">
              <Shield size={18} className="text-[#10B981]" />
              <h2 className="font-bold text-white text-sm uppercase tracking-wide">Privacy</h2>
            </div>
            <div className="divide-y divide-[#445E77]/50">
              <ToggleSetting
                label="Show Stats On Profile"
                description="Let Others See Your Session Stats"
                value={settings.privacy_show_stats}
                onChange={(v) => updateSetting('privacy_show_stats', v)}
              />
              <ToggleSetting
                label="Show Recent Activity"
                description="Show Your Recent Check-Ins To Friends"
                value={settings.privacy_show_activity}
                onChange={(v) => updateSetting('privacy_show_activity', v)}
              />
              <ToggleSetting
                label="Show Favorite Venues"
                description="Let Others See Where You Play"
                value={settings.privacy_show_venues}
                onChange={(v) => updateSetting('privacy_show_venues', v)}
              />
            </div>
          </section>

          {/* Display */}
          <section className="cmd-panel p-4">
            <div className="flex items-center gap-2 mb-3">
              <Eye size={18} className="text-[#5AA9FF]" />
              <h2 className="font-bold text-white text-sm uppercase tracking-wide">Display</h2>
            </div>
            <div className="divide-y divide-[#445E77]/50">
              <ToggleSetting
                label="Compact Mode"
                description="Use Smaller Cards And Tighter Spacing"
                value={settings.display_compact_mode}
                onChange={(v) => updateSetting('display_compact_mode', v)}
              />
            </div>
          </section>

          {failure && <p role="alert">Save Unconfirmed. Your Edits Are Still Here.</p>}
          {success && (
            <div className="p-3 rounded-lg bg-[#10B981]/10 border border-[#10B981]/30 text-[#10B981] text-sm text-center">
              Settings Saved
            </div>
          )}

          <button
            onClick={handleSave}
            disabled={saving}
            className="cmd-btn cmd-btn-primary w-full h-12 justify-center font-medium disabled:opacity-50 flex items-center gap-2"
          >
            <Save size={18} />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
          </fieldset>}
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

ProfileSettingsPage.getLayout = commanderPageLayout;
