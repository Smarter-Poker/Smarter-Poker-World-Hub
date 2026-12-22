// Shared, ref-counted, self-healing profiles:{userId} Realtime channel.
import { useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { readOwnProfile } from '../lib/ownProfile';

const PROACTIVE_JWT_MARGIN_MS = 30_000;
const BACKOFF_BASE_MS = 1_000;
const BACKOFF_MAX_MS = 30_000;
const sharedChannels = new Map();
let nextSubscriberId = 0;

function decodeJwtExpMsLocal(token) {
  if (typeof token !== 'string' || !token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.padEnd(Math.ceil(b64.length / 4) * 4, '=');
    const json = typeof atob === 'function' ? atob(pad) : typeof Buffer !== 'undefined' ? Buffer.from(pad, 'base64').toString('utf8') : null;
    const exp = json ? JSON.parse(json)?.exp : null;
    return typeof exp === 'number' && Number.isFinite(exp) && exp > 0 ? exp * 1000 : null;
  } catch { return null; }
}

function readStoredJwtStatus() {
  try {
    const store = (typeof window !== 'undefined' && window?.localStorage) || (typeof localStorage !== 'undefined' ? localStorage : null);
    const raw = store && typeof store.getItem === 'function' ? store.getItem('smarter-poker-auth') : null;
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const token = typeof parsed?.access_token === 'string' && parsed.access_token.trim() ? parsed.access_token.trim() : null;
    if (!token) return null;
    const ea = parsed?.expires_at;
    const expMs = typeof ea === 'number' && Number.isFinite(ea) && ea > 0 ? (ea > 1e12 ? ea : ea * 1000) : decodeJwtExpMsLocal(token);
    return Number.isFinite(expMs) && expMs > 0 ? { token, expMs } : null;
  } catch { return null; }
}

async function ensureFreshProfileRealtimeAuth() {
  if (!supabase || typeof supabase !== 'object') return;
  const stored = readStoredJwtStatus();
  if (stored && stored.expMs - Date.now() >= PROACTIVE_JWT_MARGIN_MS) {
    if (typeof supabase.realtime?.setAuth === 'function' && supabase.realtime.accessToken !== stored.token) {
      try { await Promise.resolve(supabase.realtime.setAuth(stored.token)); } catch { /* noop */ }
    }
    return;
  }
  try {
    const mod = await import('../lib/walletRealtimeResilience.mjs');
    await mod.ensureFreshRealtimeAuth(supabase, { thresholdMs: PROACTIVE_JWT_MARGIN_MS });
  } catch { /* noop */ }
}

const computeBackoffDelayMs = (attempt) => {
  const raw = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** Math.min(Math.max(0, attempt), 10));
  return Math.max(150, Math.min(BACKOFF_MAX_MS, Math.round(raw + (Math.random() * 0.4 - 0.2) * raw)));
};
const isTabHidden = () => typeof document !== 'undefined' && document?.visibilityState === 'hidden';
const isBrowserOffline = () => typeof navigator !== 'undefined' && navigator?.onLine === false;

function getOrCreateChannel(userId) {
  if (!sharedChannels.has(userId)) {
    const entry = {
      channel: null, subscribers: new Set(), callbacks: new Map(), disposed: false,
      status: 'connecting', attempt: 0, retryTimer: null, generation: 0,
      hasSubscribedOnce: false, wasDisconnected: false, deferred: false,
      retiring: new WeakSet(), detachListeners: null,
    };
    const fanOutProfile = (profile) => {
      if (entry.disposed || !profile || typeof profile !== 'object') return;
      entry.callbacks.forEach((cbs) => {
        if (profile.diamonds !== undefined) cbs.onDiamondsUpdate?.(profile.diamonds);
        if (profile.is_vip !== undefined) cbs.onVipUpdate?.(!!profile.is_vip);
        cbs.onProfileUpdate?.(profile);
      });
    };
    const reconcileMissedProfile = async () => {
      if (entry.disposed) return;
      try {
        const { data } = await readOwnProfile(supabase, 'diamonds, is_vip', { expectId: userId });
        if (!entry.disposed && data && typeof data === 'object') fanOutProfile(data);
      } catch (e) { console.warn('[ProfileRealtime] Reconnect balance read failed:', e?.message || e); }
    };
    const clearRetryTimer = () => {
      if (entry.retryTimer !== null) { clearTimeout(entry.retryTimer); entry.retryTimer = null; }
    };
    const retireChannel = (ch) => {
      if (!ch || typeof ch !== 'object') return;
      entry.retiring.add(ch);
      if (entry.channel === ch) entry.channel = null;
      try { supabase.removeChannel?.(ch); } catch (e) { console.warn('[ProfileRealtime] Cleanup warning:', e); }
    };
    const scheduleReconnect = (reason) => {
      if (entry.disposed) return;
      entry.wasDisconnected = true;
      clearRetryTimer();
      if (isTabHidden() || isBrowserOffline()) { entry.deferred = true; entry.status = 'deferred'; return; }
      const delay = computeBackoffDelayMs(entry.attempt++);
      entry.status = 'reconnecting';
      entry.retryTimer = setTimeout(() => {
        entry.retryTimer = null;
        if (entry.disposed) return;
        if (isTabHidden() || isBrowserOffline()) { entry.deferred = true; entry.status = 'deferred'; return; }
        void reconnectWithFreshAuth(reason || 'backoff');
      }, delay);
    };
    const subscribeChannelInstance = (reason = 'initial') => {
      if (entry.disposed) return;
      clearRetryTimer();
      if (entry.channel) retireChannel(entry.channel);
      const channelName = `profiles:${userId}${reason === 'initial' ? '' : `:${Math.random().toString(36).slice(2, 8)}`}`;
      let ch = null;
      try {
        ch = supabase.channel(channelName).on('postgres_changes', {
          event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${userId}`,
        }, async (payload) => {
          if (entry.disposed) return;
          const profile = { ...(payload.new || {}) };
          if (profile.diamonds === undefined) {
            try {
              const { data } = await readOwnProfile(supabase, 'diamonds', { expectId: userId });
              if (data && data.diamonds !== undefined) profile.diamonds = data.diamonds;
            } catch (e) { console.warn('[ProfileRealtime] Own balance read failed:', e?.message || e); }
          }
          fanOutProfile(profile);
        });
        entry.channel = ch;
        entry.status = 'connecting';
        ch.subscribe((status) => {
          if (entry.disposed || entry.retiring.has(ch) || entry.channel !== ch) return;
          console.debug(`[ProfileRealtime] ${status}: ${channelName}`);
          if (status === 'SUBSCRIBED') {
            const shouldReconcile = entry.wasDisconnected || (entry.hasSubscribedOnce && reason !== 'initial');
            entry.hasSubscribedOnce = true; entry.wasDisconnected = false; entry.deferred = false;
            entry.attempt = 0; entry.status = 'SUBSCRIBED';
            if (shouldReconcile) void reconcileMissedProfile();
            return;
          }
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            entry.status = status; retireChannel(ch); scheduleReconnect(status.toLowerCase());
          }
        });
      } catch (err) {
        if (ch) retireChannel(ch);
        console.warn('[ProfileRealtime] Channel subscribe error:', err?.message || err);
        scheduleReconnect('subscribe_throw');
      }
    };
    const reconnectWithFreshAuth = async (reason) => {
      if (entry.disposed) return;
      const myGen = ++entry.generation;
      await ensureFreshProfileRealtimeAuth();
      if (!entry.disposed && entry.generation === myGen) subscribeChannelInstance(reason);
    };
    const handleWakeOrNetworkHandoff = async (reason) => {
      if (entry.disposed) return;
      if (isTabHidden() || isBrowserOffline()) { entry.deferred = true; clearRetryTimer(); return; }
      const myGen = ++entry.generation;
      await ensureFreshProfileRealtimeAuth();
      if (entry.disposed || entry.generation !== myGen) return;
      const unhealthy = !entry.channel || entry.status !== 'SUBSCRIBED' || entry.wasDisconnected || entry.deferred || entry.channel.state === 'closed' || entry.channel.state === 'errored';
      if (unhealthy || reason === 'connection_change' || reason === 'online') {
        entry.attempt = 0; entry.wasDisconnected = true; entry.deferred = false;
        subscribeChannelInstance(reason);
        return;
      }
      if (reason === 'visibilitychange' || reason === 'pageshow_persisted') void reconcileMissedProfile();
    };
    const onVisibilityChange = () => {
      if (entry.disposed) return;
      if (isTabHidden()) { if (entry.retryTimer !== null) { clearRetryTimer(); entry.deferred = true; } return; }
      void handleWakeOrNetworkHandoff('visibilitychange');
    };
    const onOnline = () => { void handleWakeOrNetworkHandoff('online'); };
    const onPageShow = (event) => {
      if (event?.persisted || entry.wasDisconnected || entry.deferred || entry.status !== 'SUBSCRIBED') {
        void handleWakeOrNetworkHandoff(event?.persisted ? 'pageshow_persisted' : 'pageshow');
      }
    };
    const onConnectionChange = () => { void handleWakeOrNetworkHandoff('connection_change'); };
    const doc = typeof document !== 'undefined' ? document : null;
    const win = typeof window !== 'undefined' ? window : null;
    const conn = typeof navigator !== 'undefined' ? (navigator.connection || navigator.mozConnection || navigator.webkitConnection || null) : null;
    doc?.addEventListener?.('visibilitychange', onVisibilityChange);
    win?.addEventListener?.('online', onOnline);
    win?.addEventListener?.('pageshow', onPageShow);
    conn?.addEventListener?.('change', onConnectionChange);
    entry.detachListeners = () => {
      clearRetryTimer();
      doc?.removeEventListener?.('visibilitychange', onVisibilityChange);
      win?.removeEventListener?.('online', onOnline);
      win?.removeEventListener?.('pageshow', onPageShow);
      conn?.removeEventListener?.('change', onConnectionChange);
    };
    const storedJwt = readStoredJwtStatus();
    if (storedJwt && storedJwt.expMs - Date.now() < PROACTIVE_JWT_MARGIN_MS) void reconnectWithFreshAuth('initial_auth_refresh');
    else subscribeChannelInstance('initial');
    sharedChannels.set(userId, entry);
  }
  return sharedChannels.get(userId);
}

function releaseChannel(userId, subscriberId) {
  const entry = sharedChannels.get(userId);
  if (!entry) return;
  entry.subscribers.delete(subscriberId);
  entry.callbacks.delete(subscriberId);
  if (entry.subscribers.size === 0) {
    entry.disposed = true; entry.generation += 1; entry.detachListeners?.();
    if (entry.channel) {
      entry.retiring.add(entry.channel);
      try { supabase.removeChannel(entry.channel); } catch (e) { console.warn('[ProfileRealtime] Cleanup warning:', e); }
      entry.channel = null;
    }
    sharedChannels.delete(userId);
    console.debug(`[ProfileRealtime] Channel closed: profiles:${userId}`);
  }
}

export function useProfileRealtime(userId, { onDiamondsUpdate, onVipUpdate, onProfileUpdate } = {}) {
  const onDiamondsRef = useRef(onDiamondsUpdate);
  const onVipRef = useRef(onVipUpdate);
  const onProfileRef = useRef(onProfileUpdate);
  onDiamondsRef.current = onDiamondsUpdate;
  onVipRef.current = onVipUpdate;
  onProfileRef.current = onProfileUpdate;
  useEffect(() => {
    if (!userId || typeof window === 'undefined') return;
    const id = nextSubscriberId++;
    const entry = getOrCreateChannel(userId);
    entry.subscribers.add(id);
    entry.callbacks.set(id, {
      onDiamondsUpdate: (v) => onDiamondsRef.current?.(v),
      onVipUpdate: (v) => onVipRef.current?.(v, userId),
      onProfileUpdate: (v) => onProfileRef.current?.(v),
    });
    return () => releaseChannel(userId, id);
  }, [userId]);
}

export default useProfileRealtime;
