/**
 * Player Notifications Page
 * View announcements and notifications from venues
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { Bell, MapPin, Clock, Users, Gift, Trophy, AlertCircle, Check, Trash2 } from 'lucide-react';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { supabase } from '../../../../src/lib/supabase';
import { useRequireAuth, getAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import { normalizePlayerNotificationRow } from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';

const NOTIFICATION_ICONS = {
  seat_available: Users,
  seat_called: Users,
  waitlist_called: Users,
  promotion: Gift,
  tournament: Trophy,
  tournament_starting: Trophy,
  announcement: Bell,
  waitlist: Clock,
  alert: AlertCircle
};

const NOTIFICATION_COLORS = {
  seat_available: '#10B981',
  seat_called: '#10B981',
  waitlist_called: '#10B981',
  promotion: '#22D3EE',
  tournament: '#5AA9FF',
  tournament_starting: '#5AA9FF',
  announcement: '#22D3EE',
  waitlist: '#9FB3C8',
  alert: '#EF4444'
};

function NotificationCard({ notification, onMarkRead, onDelete }) {
  const normalized = normalizePlayerNotificationRow(notification) || notification;
  const Icon = NOTIFICATION_ICONS[normalized.type] || Bell;
  const color = NOTIFICATION_COLORS[normalized.type] || '#22D3EE';
  const date = new Date(normalized.created_at);
  const isUnread = !normalized.read_at;

  return (
    <div className={`cmd-panel p-4 ${isUnread ? 'shadow-[0_0_20px_rgba(34,211,238,0.2)]' : ''}`}>
      <div className="flex items-start gap-3">
        <div
          className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 border-2"
          style={{ backgroundColor: `${color}15`, borderColor: `${color}40` }}
        >
          <Icon className="w-5 h-5" style={{ color }} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div>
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

          <div className="flex items-center justify-between mt-3">
            <span className="text-xs text-[#9FB3C8]">
              {date.toLocaleDateString()} At {date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            </span>

            <div className="flex items-center gap-2">
              {isUnread && (
                <button
                  type="button"
                  onClick={() => onMarkRead?.(normalized)}
                  className="p-1.5 text-[#9FB3C8] hover:text-[#10B981] hover:bg-[#10B981]/10 rounded transition-colors"
                  title="Mark As Read"
                >
                  <Check className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onDelete?.(normalized)}
                className="p-1.5 text-[#9FB3C8] hover:text-[#EF4444] hover:bg-[#EF4444]/10 rounded transition-colors"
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

  const [filter, setFilter] = useState('all'); // 'all', 'unread'
  const [notifications, setNotifications] = useState([]);

  const { user, checking: authChecking } = useRequireAuth('/hub/commander/notifications');
  useTrainingBus('notifications');

  const getToken = () => getAccessToken();
  const { isLoading: loading, mutate: refreshNotifications } = useSWR(
    authChecking ? null : '/api/commander/notifications/my',
    async (url) => {
      const token = getToken();
      if (!token) return null;
      return fetch(url, { headers: { Authorization: `Bearer ${token}` } })
        .then(r => r.json()).then(d => {
          if (d.success) {
            setNotifications((d.data?.notifications || []).map(normalizePlayerNotificationRow).filter(Boolean));
          }
          return d;
        });
    }
  );

  // Realtime listener - live updates for notifications/index.js
  useEffect(() => {
    if (!user?.id) return;
    let ch = null;
    let cancelled = false;
    const start = async () => {
      try {
        const token = getAccessToken();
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
        .subscribe();
    };
    void start();
    return () => {
      cancelled = true;
      if (ch) supabase.removeChannel(ch);
    };
  }, [user?.id, refreshNotifications]);

  async function handleMarkRead(notification) {
    // Optimistic update
    setNotifications(prev =>
      prev.map(n => n.id === notification.id ? { ...n, read_at: new Date().toISOString() } : n)
    );

    try {
      const _authToken = getAccessToken();
      const token = _authToken;

      // 2026-07-25 audit fix: check res.ok - a 4xx/5xx previously left the
      // optimistic "read" state in place even though the server rejected it.
      const res = await fetch(`/api/commander/notifications/${notification.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ read_at: new Date().toISOString() })
      });
      if (!res.ok) throw new Error(`Mark read failed (${res.status})`);
      busEmit.dataMutated('notifications');
    } catch (err) {
      console.warn('Mark read failed:', err);
      // Revert on error
      setNotifications(prev =>
        prev.map(n => n.id === notification.id ? { ...n, read_at: null } : n)
      );
      refreshNotifications();
    }
  }

  async function handleDelete(notification) {
    // Optimistic update
    const prevNotifications = [...notifications];
    setNotifications(prev => prev.filter(n => n.id !== notification.id));

    try {
      const _authToken = getAccessToken();
      const token = _authToken;

      // 2026-07-25 audit fix: check res.ok - a failed DELETE previously left
      // the notification hidden locally while it still existed server-side.
      const res = await fetch(`/api/commander/notifications/${notification.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error(`Delete failed (${res.status})`);
      busEmit.dataMutated('notifications');
    } catch (err) {
      console.warn('Delete failed:', err);
      // Revert on error
      setNotifications(prevNotifications);
      refreshNotifications();
    }
  }

  async function handleMarkAllRead(signal) {
    // Optimistic update
    const prevNotifications = [...notifications];
    setNotifications(prev =>
      prev.map(n => ({ ...n, read_at: n.read_at || new Date().toISOString() }))
    );

    try {
      const _authToken = getAccessToken();
      const token = _authToken;

      // 2026-07-25 audit fix: check res.ok so a rejected mark-all-read reverts.
      const res = await fetch('/api/commander/notifications/mark-all-read', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error(`Mark all read failed (${res.status})`);
      busEmit.dataMutated('notifications');
    } catch (err) {
      console.warn('Mark all read failed:', err);
      // Revert on error
      setNotifications(prevNotifications);
      refreshNotifications();
    }
  }

  const filteredNotifications = notifications.filter(n => {
    if (filter === 'unread') return !n.read_at;
    return true;
  });

  const unreadCount = notifications.filter(n => !n.read_at).length;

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
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="cmd-icon-box w-12 h-12">
                  <Bell className="w-6 h-6" />
                </div>
                <div>
                  <h1 className="text-xl font-extrabold text-white tracking-wider">Notifications</h1>
                  {unreadCount > 0 && (
                    <span className="cmd-badge cmd-badge-live text-xs mt-1">
                      {unreadCount} UNREAD
                    </span>
                  )}
                </div>
              </div>
              {unreadCount > 0 && (
                <button
                  onClick={handleMarkAllRead}
                  className="text-sm font-bold text-[#22D3EE] hover:text-white uppercase tracking-wide transition-colors"
                >
                  Mark All Read
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-4 space-y-4">
          {/* Filter */}
          <div className="flex gap-2">
            {[
              { value: 'all', label: 'All' },
              { value: 'unread', label: `Unread (${unreadCount})` }
            ].map(({ value, label }) => (
              <button
                key={value}
                onClick={() => setFilter(value)}
                className={`px-4 py-2 rounded-lg text-sm font-bold uppercase tracking-wide transition-colors border-2 ${filter === value
                  ? 'cmd-tab cmd-tab--active'
                  : 'cmd-tab'
                  }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Notifications List */}
          {(loading) ? (<div style={{ padding: 24 }}><SkeletonLoader variant="rows" rows={6} /></div>) : filteredNotifications.length === 0 ? (
            <div className="cmd-panel p-8 text-center">
              <div className="cmd-icon-box mx-auto mb-3">
                <Bell className="w-7 h-7" />
              </div>
              <p className="text-[#9FB3C8] font-medium">
                {filter === 'unread' ? 'No Unread Notifications' : 'No Notifications Yet'}
              </p>
              <p className="text-sm text-[#9FB3C8] mt-1">
                Join A Waitlist To Receive Updates
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredNotifications.map((notification) => (
                <NotificationCard
                  key={notification.id}
                  notification={notification}
                  onMarkRead={handleMarkRead}
                  onDelete={handleDelete}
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
