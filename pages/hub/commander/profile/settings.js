/**
 * Player Profile Settings Page
 * Notification preferences, privacy, display settings
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useRef } from 'react';
import dynamic from 'next/dynamic';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { ArrowLeft, Bell, Eye, Shield, Save, Loader2, RefreshCw } from 'lucide-react';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import PlayerSeatPreferencesCard from '../../../../src/components/commander/player/PlayerSeatPreferencesCard';
import VerifiedCommanderSeal from '../../../../src/components/bankroll/VerifiedCommanderSeal';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';

const LinkedClubAccountsAndPrefsCard = dynamic(
  () => import('../../../../src/components/commander/player/LinkedClubAccountsAndPrefsCard'),
  { ssr: false }
);

const resolveToken = async () =>
  typeof getFreshAccessToken === 'function'
    ? (await getFreshAccessToken().catch(() => null)) || getAccessToken()
    : getAccessToken();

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

          <LinkedClubAccountsAndPrefsCard />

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
