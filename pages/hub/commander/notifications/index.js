/**
 * Player Notifications Page
 * Unified Club Commander + Canonical World Hub Notification Feed (P2-32)
 * UI: Dark industrial sci-fi gaming theme, zero emojis, zero em/en-dashes, Title Case
 */
import { useState, useEffect, useRef } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import {
  Bell,
  MapPin,
  Clock,
  Users,
  Gift,
  Trophy,
  AlertCircle,
  Check,
  Trash2,
  ExternalLink,
} from 'lucide-react';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { supabase } from '../../../../src/lib/supabase';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import GameStartAlertsPanel from '../../../../src/components/commander/player/GameStartAlertsPanel';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import { normalizePlayerNotificationRow } from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';
import {
  mergeUnifiedCommanderNotifications,
  resolveNotificationMutationTarget,
} from '../../../../src/lib/commander/ecosystemHelpers.mjs';
import {
  acknowledgeWaitlistSeatCall,
  extractSeatCallAckTargetFromNotification,
} from '../../../../src/lib/commander/seatCallAck.mjs';

const NOTIFICATION_ICONS = {
  seat_available: Users,
  seat_called: Users,
  waitlist_called: Users,
  promotion: Gift,
  tournament: Trophy,
  tournament_starting: Trophy,
  announcement: Bell,
  waitlist: Clock,
  alert: AlertCircle,
};

const NOTIFICATION_COLORS = {
  seat_available: '#F4F8FF',
  seat_called: '#F4F8FF',
  waitlist_called: '#F4F8FF',
  promotion: '#22D3EE',
  tournament: '#5AA9FF',
  tournament_starting: '#5AA9FF',
  announcement: '#22D3EE',
  waitlist: '#9FB3C8',
  alert: '#EF4444',
};

function NotificationCard({ notification, onMarkRead, onDelete, onNavigate }) {
  const normalized = notification?.source
    ? notification
    : (normalizePlayerNotificationRow(notification) || notification);
  const Icon = NOTIFICATION_ICONS[normalized.type] || Bell;
  const color = NOTIFICATION_COLORS[normalized.type] || '#22D3EE';
  const date = new Date(normalized.created_at);
  const isUnread = !normalized.read_at;
  const isWorldHub = normalized.source === 'world_hub';
  const sourceLabel = normalized.source_label || (isWorldHub ? 'World Hub' : 'Club Room');

  return (
    <div
      data-testid={`notification-card-${normalized.id}`}
      className={`cmd-panel p-4 ${isUnread ? 'shadow-[0_0_20px_rgba(34,211,238,0.2)]' : ''}`}
    >
      <div className="flex items-start gap-3">
        <div
          className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 border-2"
          style={{ backgroundColor: `${color}15`, borderColor: `${color}40` }}
        >
          <Icon className="w-5 h-5" style={{ color }} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  data-testid={`notification-source-badge-${normalized.source || 'commander'}`}
                  className={
                    isWorldHub
                      ? 'text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#0C55C0]/30 border border-[#86DAFF]/50 text-[#86DAFF]'
                      : 'text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#F4F8FF]/15 border border-[#F4F8FF]/40 text-[#F4F8FF]'
                  }
                >
                  {sourceLabel}
                </span>
              </div>
              <p className={`font-medium ${isUnread ? 'text-white' : 'text-[#9FB3C8]'}`}>
                {normalized.title}
              </p>
              {normalized.venue_name && (
                <p className="text-sm text-[#9FB3C8] flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  {normalized.venue_name}
                </p>
              )}
            </div>
            {isUnread && (
              <span className="w-2.5 h-2.5 bg-[#22D3EE] rounded-full flex-shrink-0 mt-2 shadow-[0_0_8px_rgba(34,211,238,0.6)]" />
            )}
          </div>

          {normalized.message && (
            <p className="text-sm text-[#9FB3C8] mt-2">{normalized.message}</p>
          )}

          <div className="flex items-center justify-between mt-3 gap-2">
            <span className="text-xs text-[#9FB3C8]">
              {date.toLocaleDateString()} At {date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            </span>

            <div className="flex items-center gap-2">
              {normalized.link && (
                <button
                  type="button"
                  onClick={() => onNavigate?.(normalized)}
                  aria-label="Open Linked Notification"
                  className="min-h-[44px] min-w-[44px] px-3 py-2 text-xs font-bold text-[#86DAFF] hover:text-white rounded-lg border border-[#2A4560] hover:border-[#86DAFF] inline-flex items-center justify-center transition-colors"
                  title="Open Linked Item"
                >
                  Open
                </button>
              )}
              {isUnread && (
                <button
                  type="button"
                  onClick={() => onMarkRead?.(normalized)}
                  aria-label="Mark Notification As Read"
                  className="min-h-[44px] min-w-[44px] p-2 text-[#9FB3C8] hover:text-[#F4F8FF] hover:bg-[#F4F8FF]/10 rounded-lg inline-flex items-center justify-center transition-colors"
                  title="Mark As Read"
                >
                  <Check className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onDelete?.(normalized)}
                aria-label="Delete Notification"
                className="min-h-[44px] min-w-[44px] p-2 text-[#9FB3C8] hover:text-[#EF4444] hover:bg-[#EF4444]/10 rounded-lg inline-flex items-center justify-center transition-colors"
                title="Delete"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PlayerNotificationsPage() {
  const router = useRouter();
  const { t } = usePlayerLocale();

  const [filter, setFilter] = useState('all'); // 'all' | 'unread' | 'commander' | 'world_hub'
  const [notifications, setNotifications] = useState([]);
  const markReadSubmittingRef = useRef(false);
  const deleteSubmittingRef = useRef(false);
  const submittingRef = useRef(false);

  const { user, checking: authChecking } = useRequireAuth('/hub/commander/notifications');
  useTrainingBus('notifications');

  const resolveToken = async () =>
    typeof getFreshAccessToken === 'function'
      ? (await getFreshAccessToken().catch(() => null)) || getAccessToken()
      : getAccessToken();
  const { isLoading: loading, mutate: refreshNotifications } = useSWR(
    authChecking ? null : 'commander:unified-notifications',
    async () => {
      const token = await resolveToken();
      if (!token) return null;
      const authHeaders = { Authorization: `Bearer ${token}` };

      const [cmdRes, hubRes] = await Promise.all([
        fetch('/api/commander/notifications/my', { headers: authHeaders }).catch(() => null),
        fetch('/api/notifications/feed?limit=50', { headers: authHeaders }).catch(() => null),
      ]);

      const [cmdJson, hubJson] = await Promise.all([
        cmdRes?.ok ? cmdRes.json().catch(() => ({})) : Promise.resolve({}),
        hubRes?.ok ? hubRes.json().catch(() => ({})) : Promise.resolve({}),
      ]);

      const commanderRows = cmdJson?.success ? (cmdJson.data?.notifications || []) : [];
      const hubRows = hubJson?.success && Array.isArray(hubJson.notifications)
        ? hubJson.notifications
        : [];

      const unified = mergeUnifiedCommanderNotifications({
        commanderRows,
        hubRows,
        normalizeCommanderRow: normalizePlayerNotificationRow,
      });

      setNotifications(unified);
      return { notifications: unified };
    }
  );

  // Realtime listener - live updates for both commander_notifications and World Hub notifications
  useEffect(() => {
    if (!user?.id) return;
    let ch = null;
    let cancelled = false;
    const start = async () => {
      try {
        const token = await resolveToken();
        if (token && typeof supabase.realtime?.setAuth === 'function') {
          await supabase.realtime.setAuth(token);
        }
      } catch (_) { /* continue best-effort */ }
      if (cancelled) return;
      const suffix = Math.random().toString(36).slice(2, 8);
      ch = supabase
        .channel(`commander-notifications:${user.id}:${suffix}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'commander_notifications',
            filter: `player_id=eq.${user.id}`,
          },
          () => {
            refreshNotifications();
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`,
          },
          () => {
            refreshNotifications();
          }
        )
        .subscribe();
    };
    void start();
    return () => {
      cancelled = true;
      if (ch) supabase.removeChannel(ch);
    };
  }, [user?.id, refreshNotifications]);

  async function handleMarkRead(notification) {
    if (markReadSubmittingRef.current) return;
    markReadSubmittingRef.current = true;
    const prevReadAt = notification.read_at || null;
    const nowIso = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((n) => (n.id === notification.id ? { ...n, read_at: nowIso } : n))
    );

    try {
      const token = await resolveToken();
      const target = resolveNotificationMutationTarget(notification, 'mark_read');
      const res = await fetch(target.url, {
        method: target.method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: target.body ? JSON.stringify(target.body) : undefined,
      });
      if (!res.ok) throw new Error(`Mark Read Failed (${res.status})`);
      const json = await res.json().catch(() => null);
      if (json && json.success === false) {
        throw new Error(json.error || 'Mark Read Rejected');
      }
      busEmit.dataMutated('notifications');
    } catch (err) {
      console.warn('Mark read failed:', err);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notification.id ? { ...n, read_at: prevReadAt } : n))
      );
      refreshNotifications();
    } finally {
      markReadSubmittingRef.current = false;
    }
  }

  async function handleDelete(notification) {
    if (deleteSubmittingRef.current) return;
    deleteSubmittingRef.current = true;
    const prevNotifications = [...notifications];
    setNotifications((prev) => prev.filter((n) => n.id !== notification.id));

    try {
      const token = await resolveToken();
      const target = resolveNotificationMutationTarget(notification, 'delete');
      const headers = { Authorization: `Bearer ${token}` };
      if (target.body) headers['Content-Type'] = 'application/json';

      const res = await fetch(target.url, {
        method: target.method,
        headers,
        body: target.body ? JSON.stringify(target.body) : undefined,
      });
      if (!res.ok) throw new Error(`Delete Failed (${res.status})`);
      const json = await res.json().catch(() => null);
      if (json && json.success === false) {
        throw new Error(json.error || 'Delete Rejected');
      }
      busEmit.dataMutated('notifications');
    } catch (err) {
      console.warn('Delete failed:', err);
      setNotifications(prevNotifications);
      refreshNotifications();
    } finally {
      deleteSubmittingRef.current = false;
    }
  }

  async function handleMarkAllRead() {
    if (submittingRef.current) return;
    const prevNotifications = [...notifications];
    const unreadCommander = notifications.filter((n) => !n.read_at && n.source !== 'world_hub');
    const unreadHubIds = notifications
      .filter((n) => !n.read_at && n.source === 'world_hub')
      .map((n) => n.raw_id)
      .filter(Boolean);

    if (unreadCommander.length === 0 && unreadHubIds.length === 0) return;
    submittingRef.current = true;

    const nowIso = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((n) => ({ ...n, read_at: n.read_at || nowIso }))
    );

    try {
      const token = await resolveToken();
      const requests = [];

      if (unreadCommander.length > 0) {
        requests.push(
          fetch('/api/commander/notifications/mark-all-read', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          })
        );
      }

      if (unreadHubIds.length > 0) {
        requests.push(
          fetch('/api/notifications/mark-read', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ ids: unreadHubIds }),
          })
        );
      }

      const responses = await Promise.all(requests);
      for (const res of responses) {
        if (!res.ok) throw new Error(`Mark All Read Failed (${res.status})`);
      }
      busEmit.dataMutated('notifications');
    } catch (err) {
      console.warn('Mark all read failed:', err);
      setNotifications(prevNotifications);
      refreshNotifications();
    } finally {
      submittingRef.current = false;
    }
  }

  function handleNavigateItem(notification) {
    if (!notification?.link) return;
    if (!notification.read_at) {
      void handleMarkRead(notification);
    }
    const seatAckTarget = extractSeatCallAckTargetFromNotification(notification);
    if (seatAckTarget) {
      void (async () => {
        const token = await resolveToken();
        if (token) {
          await acknowledgeWaitlistSeatCall({
            waitlistId: seatAckTarget.waitlistId,
            venueId: seatAckTarget.venueId,
            token,
          });
        }
      })();
    }
    router.push(notification.link);
  }

  const filteredNotifications = notifications.filter((n) => {
    if (filter === 'unread') return !n.read_at;
    if (filter === 'commander') return n.source !== 'world_hub';
    if (filter === 'world_hub') return n.source === 'world_hub';
    return true;
  });

  const unreadCount = notifications.filter((n) => !n.read_at).length;

  return (
    <CommanderPageShell>
      <>
        <SEOHead
          title="Commander Notifications"
          description="Smarter.Poker - The Future Of The Game."
          noindex={true}
        />

        <div className="cmd-page">
          {/* Header */}
          <header className="cmd-header-full sticky top-0 z-40">
            <div className="max-w-lg mx-auto px-4 py-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="cmd-icon-box w-12 h-12">
                    <Bell className="w-6 h-6" />
                  </div>
                  <div>
                    <h1 className="text-xl font-extrabold text-white tracking-wider">{t('notifications_title')}</h1>
                    {unreadCount > 0 && (
                      <span className="cmd-badge cmd-badge-live text-xs mt-1">
                        {unreadCount} UNREAD
                      </span>
                    )}
                  </div>
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="min-h-[44px] px-3 py-2 text-sm font-bold text-[#22D3EE] hover:text-white uppercase tracking-wide inline-flex items-center transition-colors"
                  >
                    Mark All Read
                  </button>
                )}
              </div>
            </div>
          </header>

          <main className="max-w-lg mx-auto px-4 py-4 space-y-4">
            <div className="flex justify-end">
              <PlayerLocaleSwitcher />
            </div>

            {/* P5-25: Game-Start & Friend Alerts (With Strict RG Suppression) */}
            <GameStartAlertsPanel />

            {/* Cross-Hub Navigation Link */}
            <button
              type="button"
              data-testid="open-all-world-hub-notifications-btn"
              onClick={() => router.push('/hub/notifications')}
              className="w-full cmd-panel px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-[#22D3EE] transition-colors"
            >
              <div>
                <p className="text-sm font-bold text-[#F2F7FF]">
                  Open All World Hub Notifications
                </p>
                <p className="text-xs text-[#9FB3C8]">
                  View Full Social, Training, Club Arena, And Platform Activity Feed
                </p>
              </div>
              <ExternalLink className="w-4 h-4 text-[#86DAFF] shrink-0" aria-hidden="true" />
            </button>

            {/* Filter */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {[
                { value: 'all', label: 'All' },
                { value: 'unread', label: `Unread (${unreadCount})` },
                { value: 'commander', label: 'Club Room' },
                { value: 'world_hub', label: 'World Hub' },
              ].map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold uppercase tracking-wide whitespace-nowrap transition-colors border-2 ${
                    filter === value ? 'cmd-tab cmd-tab--active' : 'cmd-tab'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Notifications List */}
            {loading ? (
              <div style={{ padding: 24 }}><SkeletonLoader variant="rows" rows={6} /></div>
            ) : filteredNotifications.length === 0 ? (
              <div className="cmd-panel p-8 text-center space-y-3">
                <div className="cmd-icon-box mx-auto">
                  <Bell className="w-7 h-7" />
                </div>
                <p className="text-[#9FB3C8] font-medium">
                  {filter === 'unread' ? 'No Unread Notifications' : 'No Notifications Yet'}
                </p>
                <p className="text-sm text-[#9FB3C8]">
                  Join A Waitlist Or Register For A Tournament To Receive Floor Alerts
                </p>
                <button
                  type="button"
                  onClick={() => router.push('/hub/notifications')}
                  className="cmd-btn cmd-btn-secondary px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#86DAFF]" aria-hidden="true" />
                  <span>Open All World Hub Notifications</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredNotifications.map((notification) => (
                  <NotificationCard
                    key={notification.id}
                    notification={notification}
                    onMarkRead={handleMarkRead}
                    onDelete={handleDelete}
                    onNavigate={handleNavigateItem}
                  />
                ))}
              </div>
            )}
          </main>
        </div>
      </>
    </CommanderPageShell>
  );
}

PlayerNotificationsPage.getLayout = commanderPageLayout;
