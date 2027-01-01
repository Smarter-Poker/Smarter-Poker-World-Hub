/**
 * The signed-in person's presence heartbeat on the World Hub, mounted ONCE
 * from pages/_app.js (<PresenceHeartbeat />). The rules live in
 * src/lib/presenceHeartbeat.mjs; this only wires them to the browser and to
 * fn_update_presence, the same door Club Arena's heartbeat uses (it stamps
 * is_online and last_seen together, for the caller's own row).
 */
import { useEffect } from 'react';
import Router from 'next/router';
import { supabase } from '../lib/supabase';
import { activeStatusEnabled, startPresenceHeartbeat } from '../lib/presenceHeartbeat.mjs';

export function sendPresence(userId, online) {
  // Promise.resolve sends the request exactly once.
  return Promise.resolve(
    supabase.rpc('fn_update_presence', { p_user_id: userId, p_is_online: online })
  );
}

export function usePresenceHeartbeat(userId) {
  useEffect(() => {
    if (!userId || typeof window === 'undefined' || typeof document === 'undefined') return undefined;
    return startPresenceHeartbeat(userId, {
      send: sendPresence,
      doc: document,
      win: window,
      storage: window.localStorage,
      onError: (err) => console.warn('[Presence] Heartbeat failed:', err?.message || err),
    });
  }, [userId]);
}

/**
 * Says where the signed-in person is, for their club's Player Management
 * (2026-12-31). The rules live in src/lib/presenceLocation.mjs, loaded on
 * demand so the first paint of every page does not carry them. This only
 * wires them to the browser: the route, the last input (for idle) and which
 * window the person is looking at (only that one reports).
 */
export function usePresenceLocation(userId) {
  useEffect(() => {
    if (!userId || typeof window === 'undefined' || typeof document === 'undefined') return undefined;
    let stopped = false;
    let rules = null;
    let report = null;
    let settle;
    let tick;
    let lastInput = Date.now();
    const windowId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    const storage = () => {
      try {
        return window.localStorage;
      } catch {
        return null;
      }
    };
    const visible = () => document.visibilityState !== 'hidden';
    const claim = () => {
      if (rules && visible()) rules.writeFocus(storage(), windowId, Date.now());
    };
    const say = () => {
      if (stopped || !report || !visible()) return;
      void report(userId, window.location.pathname, { idle: rules.isIdle(lastInput, Date.now()) }).then((said) => {
        // The window that reports keeps its claim fresh while it is looked at.
        if (said && !stopped && rules.readFocus(storage())?.id === windowId) claim();
      });
    };
    const onRoute = () => {
      clearTimeout(settle);
      settle = setTimeout(say, 2_000);
    };
    const onInput = (event) => {
      const at = Date.now();
      if (at - lastInput < 1_000) return;
      const wasIdle = rules ? rules.isIdle(lastInput, at) : false;
      lastInput = at;
      if (!rules) return;
      // A page can scroll by itself (a feed that advances, a chat that
      // follows), so a scroll keeps the person from reading idle but never
      // takes the claim from the window they are really using.
      if (event?.type === 'scroll') {
        if (wasIdle) say();
        return;
      }
      const record = rules.readFocus(storage());
      const taken = !record || record.id !== windowId;
      if (taken || at - record.at > 60_000) claim();
      if (wasIdle || taken) say();
    };
    const onFocus = () => {
      claim();
      say();
    };
    const onVisibility = () => {
      if (visible()) return onFocus();
      // Hidden: give the claim up so another window does not wait it out.
      if (rules && rules.readFocus(storage())?.id === windowId) rules.writeFocus(storage(), windowId, 0);
      return undefined;
    };
    const INPUTS = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel', 'scroll'];
    const LISTEN = { passive: true, capture: true };
    import('../lib/presenceLocation.mjs').then(
      (loaded) => {
        if (stopped) return;
        rules = loaded;
        const send = rules.createLocationSender((args) =>
          Promise.resolve(supabase.rpc('fn_report_presence_location', args))
        );
        report = rules.createLocationReporter({
          send,
          activeStatus: () => activeStatusEnabled(storage()),
          mayReport: () => rules.windowMayReport(rules.readFocus(storage()), windowId, Date.now()),
        });
        if (visible() && document.hasFocus?.()) claim();
        onRoute();
        // Short tick: the reporter itself decides whether anything changed
        // (idle began, the resend window passed); an unchanged tick sends nothing.
        tick = setInterval(say, 15_000);
      },
      () => undefined
    );
    Router.events.on('routeChangeComplete', onRoute);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    INPUTS.forEach((type) => window.addEventListener(type, onInput, LISTEN));
    return () => {
      stopped = true;
      clearTimeout(settle);
      clearInterval(tick);
      Router.events.off('routeChangeComplete', onRoute);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      INPUTS.forEach((type) => window.removeEventListener(type, onInput, LISTEN));
    };
  }, [userId]);
}

export default usePresenceHeartbeat;
