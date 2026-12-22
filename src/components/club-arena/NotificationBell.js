/**
 * NotificationBell — In-app notification center
 * Bell icon with unread badge + dropdown panel
 * 
 * Usage: <NotificationBell userId={user.id} />
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { getAccessToken } from '../../lib/authUtils';
import { openPageOverlay } from '../../stores/pageOverlayStore';
import { broadcastSync, listenBroadcast, BROADCAST_TAB_ID } from '../../lib/broadcastSync';
import { persistMarkAllNotificationsRead, persistNotificationReads } from '../../lib/notificationReads.mjs';
import { resolveNotificationRoute } from '../../lib/notificationRoute';
import { safeDestination } from '../../lib/notifications/center.mjs';
import { formatNotificationDisplayText } from '../../lib/notifications/operationalCopy.mjs';
import {
  LONG_PRESS_MS,
  LONG_PRESS_MOVE_PX,
  listTurnedOffNotificationTargets,
  resolveNotificationMuteTarget,
  isNotificationTypeTurnedOff,
  fetchTurnedOffNotificationTypes,
  setNotificationTypeEnabled,
} from '../../lib/notificationTypeMute.mjs';
import Link from 'next/link';

const FB = {
  bg: '#242526', card: '#18191A', text: '#E4E6EB', dim: '#B0B3B8',
  border: '#3E4042', primary: '#1877F2', success: '#31A24C', danger: '#FA383E',
  gold: '#FFD700',
};

const ICON_MAP = {
  chip_distribution: '💰', cashout_approved: '✅', cashout_cancelled: '↩️',
  cashout_requested: '📤', cashout_overdue: '⏰', cashout_prebreach_warning: '⏳', invoice_reminder: '🧾', notice_board_mention: '📢', notice_board_reply: '💬', tournament_start: '🏆', tournament_created: '🎯',
  join_request: '🙋', member_approved: '✅', member_removed: '🚫',
  rakeback_claimed: '🎁', settlement_complete: '📊', promo_distributed: '🎁',
  table_opened: '🃏', bbj_won: '🎰', agent_credit: '💳',
  default: '🔔',
};

function timeAgo(date) {
  const s = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export default function NotificationBell({ userId }) {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [menuNotifId, setMenuNotifId] = useState(null);
  const [mutedTypeKeys, setMutedTypeKeys] = useState(() => new Set());
  // A type the player turned off is not received (Dan, 2026-12-17): its rows
  // are left out of this list and its badge, never painted "Muted".
  const shownNotifications = notifications.filter(n => !isNotificationTypeTurnedOff(n, mutedTypeKeys));
  const shownUnreadCount = Math.min(unreadCount, shownNotifications.filter(n => !(n.read === true || n.is_read === true)).length);
  const [mutingKey, setMutingKey] = useState(null);
  const [muteNotice, setMuteNotice] = useState(null);
  const [muteError, setMuteError] = useState(null);
  const [showMutedPanel, setShowMutedPanel] = useState(false);
  const panelRef = useRef(null);
  const mountedRef = useRef(true);
  const longPressRef = useRef(null);
  const suppressNextClickRef = useRef(false);
  const requestSeqRef = useRef(0);
  const activeUserIdRef = useRef(userId);
  activeUserIdRef.current = userId;
  const touchOriginRef = useRef({ x: 0, y: 0 });

  const clearLongPress = useCallback(() => {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearLongPress();
    };
  }, [clearLongPress]);

  // Auto-dismiss Undo notice after 8s
  useEffect(() => {
    if (!muteNotice) return;
    const timer = setTimeout(() => setMuteNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [muteNotice]);

  // Reset notification + mute UI state when switching accounts or signing out
  useEffect(() => {
    requestSeqRef.current += 1;
    clearLongPress();
    suppressNextClickRef.current = false;
    setNotifications([]);
    setUnreadCount(0);
    setLoading(false);
    setMenuNotifId(null);
    setMutedTypeKeys(new Set());
    setMutingKey(null);
    setMuteNotice(null);
    setMuteError(null);
    setShowMutedPanel(false);
  }, [userId, clearLongPress]);

  // Sync cross-surface / cross-tab per-type mute changes (scoped to current userId)
  useEffect(() => {
    return listenBroadcast('smarter_poker_notif_prefs_sync', (msg) => {
      if (!mountedRef.current || !msg?.key || msg.tabId === BROADCAST_TAB_ID) return;
      if (msg.userId && (!activeUserIdRef.current || msg.userId !== activeUserIdRef.current)) return;
      setMutedTypeKeys((prev) => {
        const next = new Set(prev);
        if (msg.enabled) next.delete(msg.key);
        else next.add(msg.key);
        return next;
      });
    });
  }, []);

  const hydrateMutedTypes = useCallback(async () => {
    const targetUser = userId;
    if (!targetUser) return;
    try {
      const token = getAccessToken();
      if (!token) return;
      const muted = await fetchTurnedOffNotificationTypes(token);
      if (mountedRef.current && activeUserIdRef.current === targetUser) {
        setMutedTypeKeys(muted);
      }
    } catch (_) { /* best-effort pref sync */ }
  }, [userId]);

  // Hydrate turned-off types whenever the dropdown opens so their rows are left out immediately
  useEffect(() => {
    if (open && userId) void hydrateMutedTypes();
  }, [open, userId, hydrateMutedTypes]);

  const openItemMenu = useCallback(async (notifId) => {
    clearLongPress();
    setMuteError(null);
    const willOpen = menuNotifId !== notifId;
    setMenuNotifId(willOpen ? notifId : null);
    if (!willOpen) return;
    await hydrateMutedTypes();
  }, [clearLongPress, menuNotifId, hydrateMutedTypes]);

  const handleToggleTypeMute = useCallback(async (target, nextEnabled) => {
    if (!target?.key || mutingKey) return;
    setMutingKey(target.key);
    setMuteError(null);
    try {
      const token = getAccessToken();
      await setNotificationTypeEnabled(target.key, nextEnabled, token);
      if (!mountedRef.current) return;
      setMutedTypeKeys(prev => {
        const next = new Set(prev);
        if (nextEnabled) next.delete(target.key);
        else next.add(target.key);
        return next;
      });
      broadcastSync('smarter_poker_notif_prefs_sync', {
        key: target.key,
        enabled: Boolean(nextEnabled),
        userId,
        tabId: BROADCAST_TAB_ID,
      });
      setMenuNotifId(null);
      setMuteNotice(nextEnabled ? null : target);
    } catch (_) {
      console.warn('[NotificationBell] type mute failed');
      if (mountedRef.current) setMuteError('Could Not Update Notification Preference.');
    } finally {
      if (mountedRef.current) setMutingKey(null);
    }
  }, [mutingKey, userId]);

  const loadNotifications = useCallback(async () => {
    if (!userId) return;
    const seq = ++requestSeqRef.current;
    const targetUser = userId;
    try {
      const token = getAccessToken();
      if (!token) return;
      const res = await fetch('/api/notifications/list?limit=20&bust=1&blocked=like,comment,share,mention,tag,hand_reaction', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const d = await res.json();
        const notifs = (d.notifications || []).map((n) => ({
          ...n,
          read: n.read === true || n.is_read === true,
        }));
        if (mountedRef.current && seq === requestSeqRef.current && activeUserIdRef.current === targetUser) {
          setNotifications(notifs);
          setUnreadCount(notifs.filter(n => !n.read).length);
        }
      }
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
  }, [userId]);

  // Sync cross-tab / cross-surface read & delete events for the active account
  useEffect(() => {
    if (!userId) return undefined;
    return listenBroadcast('smarter_poker_notif_sync', (msg) => {
      if (!mountedRef.current || !msg || msg.tabId === BROADCAST_TAB_ID) return;
      if (msg.userId && msg.userId !== activeUserIdRef.current) return;
      if (msg.action === 'mark_all_read') {
        setNotifications((prev) => prev.map((n) => ({ ...n, read: true, is_read: true })));
        setUnreadCount(0);
      } else if (msg.action === 'mark_read' && Array.isArray(msg.ids)) {
        const idSet = new Set(msg.ids);
        setNotifications((prev) => {
          const next = prev.map((n) => (idSet.has(n.id) ? { ...n, read: true, is_read: true } : n));
          setUnreadCount(next.filter((n) => !(n.read === true || n.is_read === true)).length);
          return next;
        });
      } else if (msg.action === 'delete' && msg.id) {
        setNotifications((prev) => {
          const next = prev.filter((n) => n.id !== msg.id);
          setUnreadCount(next.filter((n) => !(n.read === true || n.is_read === true)).length);
          return next;
        });
      } else {
        void loadNotifications();
      }
    });
  }, [userId, loadNotifications]);

  useEffect(() => {
    loadNotifications();
    const iv = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      loadNotifications();
    }, 30000); // Poll every 30s
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) loadNotifications();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    return () => {
      clearInterval(iv);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [loadNotifications]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setMenuNotifId(null);
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (menuNotifId) {
        setMenuNotifId(null);
      } else {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, menuNotifId]);

  const markAllRead = async () => {
    setMuteError(null);
    try {
      const token = getAccessToken();
      if (!token) {
        setMuteError('Sign In Again To Mark Notifications Read.');
        return;
      }
      await persistMarkAllNotificationsRead(token);
      if (!mountedRef.current) return;
      setNotifications(prev => prev.map(n => ({ ...n, read: true, is_read: true })));
      // Fire global broadcasts so UniversalHeader and other tabs sync the badge drop
      try {
        const { eventBus, EventType } = require('../../engine/EventBus');
        broadcastSync('smarter_poker_notif_sync', { action: 'mark_all_read', userId, tabId: BROADCAST_TAB_ID });
        eventBus.emit(EventType.NOTIFICATIONS_READ, { count: unreadCount, allRead: true }, 'NotificationBell');
        // Clear local storage count assumption since we wiped unread rows
        localStorage.setItem('sp-notif-count', '0');
      } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
      setUnreadCount(0);
    } catch (err) {
      console.warn('[NotificationBell] markAllRead failed:', err?.message || err);
      if (mountedRef.current) setMuteError('Could Not Mark Notifications Read. Please Try Again.');
    }
  };

  const markItemRead = async (notif) => {
    if (!notif?.id || notif.read || notif.is_read) return;
    setMuteError(null);
    try {
      const token = getAccessToken();
      if (!token) {
        setMuteError('Sign In Again To Mark Notifications Read.');
        return;
      }
      await persistNotificationReads([notif.id], token);
      if (!mountedRef.current) return;
      setNotifications(prev => prev.map(item => (item.id === notif.id ? { ...item, read: true, is_read: true } : item)));
      setUnreadCount(prev => Math.max(0, prev - 1));
      try {
        const { eventBus, EventType } = require('../../engine/EventBus');
        broadcastSync('smarter_poker_notif_sync', { action: 'refresh_notifications', userId, tabId: BROADCAST_TAB_ID });
        eventBus.emit(EventType.NOTIFICATIONS_READ, { count: 1, allRead: false }, 'NotificationBell');
      } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
    } catch (err) {
      console.warn('[NotificationBell] markItemRead failed:', err?.message || err);
      if (mountedRef.current) setMuteError('Could Not Mark Notification Read. Please Try Again.');
    }
  };

  return (
    <div ref={panelRef} style={{ position: 'relative' }}>
      {/* Bell button */}
      <button
        type="button"
        aria-label={shownUnreadCount > 0 ? `Notifications (${shownUnreadCount} unread)` : 'Notifications'}
        onClick={() => { setOpen(p => !p); if (!open) loadNotifications(); }}
        style={{
          background: 'none', border: 'none', cursor: 'pointer',
          position: 'relative', padding: 6,
        }}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#B0B3B8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {shownUnreadCount > 0 && (
          <span style={{
            position: 'absolute', top: 2, right: 2,
            background: FB.danger, color: '#fff', fontSize: 9, fontWeight: 800,
            minWidth: 16, height: 16, borderRadius: 8,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '0 4px',
          }}>
            {shownUnreadCount > 99 ? '99+' : shownUnreadCount}
          </span>
        )}
      </button>

      {/* Dropdown panel */}
      {open && (
        <div style={{
          position: 'absolute', top: '100%', right: 0,
          width: 320, maxHeight: 400, overflowY: 'auto',
          background: FB.bg, border: `1px solid ${FB.border}`,
          borderRadius: 12, boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
          zIndex: 1000,
        }}>
          {/* Header */}
          <div style={{
            padding: '12px 16px', borderBottom: `1px solid ${FB.border}`,
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8,
          }}>
            <span style={{ color: FB.text, fontSize: 15, fontWeight: 700 }}>Notifications</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {(() => {
                const turnedOffCount = listTurnedOffNotificationTargets(mutedTypeKeys).length;
                if (turnedOffCount === 0) return null;
                return (
                  <button
                    type="button"
                    data-testid="bell-turned-off-manager-trigger"
                    onClick={() => setShowMutedPanel(p => !p)}
                    style={{
                      background: '#3A3B3C', border: 'none', borderRadius: 12,
                      color: FB.text, fontSize: 11, fontWeight: 600, cursor: 'pointer', padding: '3px 8px',
                    }}
                  >
                    {`Turned Off (${turnedOffCount})`}
                  </button>
                );
              })()}
              {shownUnreadCount > 0 && (
                <button
                  onClick={markAllRead}
                  style={{ background: 'none', border: 'none', color: FB.primary, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                >
                  Mark All Read
                </button>
              )}
            </div>
          </div>

          {showMutedPanel && (() => {
            const mutedTargets = listTurnedOffNotificationTargets(mutedTypeKeys);
            if (mutedTargets.length === 0) return null;
            return (
              <div data-testid="bell-turned-off-manager-panel" style={{ padding: '8px 14px', background: '#18191A', borderBottom: `1px solid ${FB.border}` }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: FB.dim, marginBottom: 6 }}>Turned Off Notifications</div>
                {mutedTargets.map(target => (
                  <div key={target.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '4px 0' }}>
                    <span style={{ fontSize: 12, color: FB.text }}>{target.label}</span>
                    <button
                      type="button"
                      disabled={mutingKey === target.key}
                      onClick={() => void handleToggleTypeMute(target, true)}
                      style={{ background: FB.primary, border: 'none', borderRadius: 6, color: '#fff', fontSize: 11, fontWeight: 600, padding: '3px 8px', cursor: 'pointer' }}
                    >
                      Turn On
                    </button>
                  </div>
                ))}
              </div>
            );
          })()}

          {/* Error feedback for per-type mute */}
          {muteError && (
            <div role="alert" style={{
              padding: '8px 14px',
              background: 'rgba(250, 56, 62, 0.16)',
              borderBottom: `1px solid ${FB.border}`,
              color: '#FFB4B7',
              fontSize: 12,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}>
              <span>{muteError}</span>
              <button
                type="button"
                onClick={() => setMuteError(null)}
                style={{ background: 'none', border: 'none', color: FB.text, fontSize: 12, cursor: 'pointer' }}
              >
                Close
              </button>
            </div>
          )}

          {/* Undo bar for per-type mute */}
          {muteNotice && (
            <div style={{
              padding: '8px 14px',
              background: '#18191A',
              borderBottom: `1px solid ${FB.border}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              fontSize: 12,
              color: FB.text,
            }}>
              <span>{`Turned Off ${muteNotice.label} Notifications`}</span>
              <button
                type="button"
                disabled={mutingKey === muteNotice.key}
                onClick={() => void handleToggleTypeMute(muteNotice, true)}
                style={{ background: 'none', border: 'none', color: '#4599FF', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
              >
                Undo
              </button>
            </div>
          )}

          {/* Notification list */}
          {shownNotifications.length === 0 ? (
            <div style={{ padding: '30px 16px', textAlign: 'center', color: FB.dim, fontSize: 13 }}>
              No Notifications Yet
            </div>
          ) : (
            shownNotifications.map(n => {
              const isRead = n.read === true || n.is_read === true;
              const targetUrl = resolveNotificationRoute(n);
              const muteTarget = resolveNotificationMuteTarget(n);
              const isMuted = muteTarget ? mutedTypeKeys.has(muteTarget.key) : false;
              const menuOpen = menuNotifId === n.id;
              return (
              <div
                key={n.id}
                onClick={() => {
                  if (suppressNextClickRef.current) {
                    suppressNextClickRef.current = false;
                    return;
                  }
                  if (!isRead) void markItemRead(n);
                  if (targetUrl && typeof window !== 'undefined') {
                    const dest = safeDestination(targetUrl, window.location.origin);
                    if (dest) {
                      setOpen(false);
                      window.location.assign(
                        dest.origin === window.location.origin
                          ? `${dest.pathname}${dest.search}${dest.hash}`
                          : dest.href
                      );
                    }
                  }
                }}
                onContextMenu={(e) => {
                  if (!muteTarget) return;
                  e.preventDefault();
                  void openItemMenu(n.id);
                }}
                onTouchStart={(e) => {
                  if (!muteTarget) return;
                  clearLongPress();
                  suppressNextClickRef.current = false;
                  const touch = e.touches?.[0];
                  if (!touch) return;
                  touchOriginRef.current = { x: touch.clientX, y: touch.clientY };
                  longPressRef.current = setTimeout(() => {
                    longPressRef.current = null;
                    suppressNextClickRef.current = true;
                    void openItemMenu(n.id);
                  }, LONG_PRESS_MS);
                }}
                onTouchMove={(e) => {
                  if (!longPressRef.current) return;
                  const touch = e.touches?.[0];
                  if (!touch) return;
                  if (
                    Math.abs(touch.clientX - touchOriginRef.current.x) > LONG_PRESS_MOVE_PX ||
                    Math.abs(touch.clientY - touchOriginRef.current.y) > LONG_PRESS_MOVE_PX
                  ) {
                    clearLongPress();
                  }
                }}
                onTouchEnd={clearLongPress}
                onTouchCancel={clearLongPress}
                style={{
                  padding: '10px 16px',
                  borderBottom: `1px solid ${FB.border}20`,
                  background: isRead ? 'transparent' : 'rgba(35,116,225,0.06)',
                  cursor: (!isRead || targetUrl) ? 'pointer' : 'default',
                }}
              >
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <span style={{ fontSize: 18, flexShrink: 0, marginTop: 2 }}>
                    {ICON_MAP[n.type] || ICON_MAP.default}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ color: FB.text, fontSize: 13, fontWeight: isRead ? 400 : 600, lineHeight: 1.4 }}>
                      {formatNotificationDisplayText(n.title || n.message || 'Notification', n.type, n.data)}
                    </div>
                    {n.message && n.title && (
                      <div style={{ color: FB.dim, fontSize: 11, marginTop: 2, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {formatNotificationDisplayText(n.message, n.type, n.data)}
                      </div>
                    )}
                    <div style={{ color: FB.dim, fontSize: 10, marginTop: 3, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span>{timeAgo(n.created_at)}</span>
                      {n.operationalResolution && n.operationalResolution.status !== 'resolved' && (
                        <span>· {n.operationalResolution.status === 'open' ? 'Open' : 'Status Unavailable'}</span>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {muteTarget && (
                      <button
                        type="button"
                        aria-label="Notification Options"
                        title="Notification Options"
                        onClick={(e) => {
                          e.stopPropagation();
                          void openItemMenu(n.id);
                        }}
                        style={{
                          background: 'none', border: 'none', color: FB.dim, cursor: 'pointer',
                          padding: '2px 4px', fontSize: 14, lineHeight: 1,
                        }}
                      >
                        ⋯
                      </button>
                    )}
                    {!isRead && (
                      <div style={{ width: 8, height: 8, borderRadius: '50%', background: FB.primary, flexShrink: 0 }} />
                    )}
                  </div>
                </div>
                {menuOpen && muteTarget && (
                  <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${FB.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      disabled={mutingKey === muteTarget.key}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleTypeMute(muteTarget, isMuted);
                      }}
                      style={{
                        flex: 1,
                        background: '#3A3B3C',
                        border: 'none',
                        borderRadius: 8,
                        color: FB.text,
                        fontSize: 12,
                        fontWeight: 600,
                        padding: '7px 10px',
                        textAlign: 'left',
                        cursor: mutingKey === muteTarget.key ? 'wait' : 'pointer',
                      }}
                    >
                      {isMuted
                        ? `Turn On ${muteTarget.label} Notifications`
                        : `Don't Receive ${muteTarget.label} Notifications`}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuNotifId(null);
                      }}
                      style={{
                        background: 'none', border: 'none', color: FB.dim, fontSize: 12, cursor: 'pointer', padding: '4px 6px',
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
              );
            })
          )}

          {/* Footer */}
          <div style={{ padding: '8px 16px', borderTop: `1px solid ${FB.border}`, textAlign: 'center' }}>
            {/* Opens the full-screen popup rather than navigating (Dan,
                2026-09-02: "SO YOU STAY ON THE PAGE YOU WERE ON"). Kept as a
                link so a modified click still opens the route in a new tab.
                The dropdown closes first — leaving a 320px panel floating over
                a full-screen popup is not a state anybody asked for. */}
            <Link
              href="/hub/notifications"
              style={{ color: FB.primary, fontSize: 12, fontWeight: 600, textDecoration: 'none' }}
              onClick={(e) => {
                if (
                  e.defaultPrevented ||
                  e.button !== 0 ||
                  e.metaKey ||
                  e.ctrlKey ||
                  e.shiftKey ||
                  e.altKey
                ) {
                  return;
                }
                e.preventDefault();
                setOpen(false);
                openPageOverlay('notifications');
              }}
            >
              View All Notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
