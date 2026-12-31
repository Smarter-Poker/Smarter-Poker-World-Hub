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
 * demand so the first paint of every page does not carry them.
 */
export function usePresenceLocation(userId) {
  useEffect(() => {
    if (!userId || typeof window === 'undefined' || typeof document === 'undefined') return undefined;
    let stopped = false;
    let report = null;
    let resendMs = 110_000;
    let settle;
    let resend;
    const say = () => {
      if (stopped || !report || document.visibilityState === 'hidden') return;
      void report(userId, window.location.pathname);
    };
    const onRoute = () => {
      clearTimeout(settle);
      settle = setTimeout(say, 2_000);
    };
    import('../lib/presenceLocation.mjs').then(
      (rules) => {
        if (stopped) return;
        resendMs = rules.LOCATION_RESEND_MS;
        report = rules.createLocationReporter({
          send: (area, page) =>
            Promise.resolve(supabase.rpc('fn_report_presence_location', { p_area: area, p_page: page })),
          activeStatus: () => activeStatusEnabled(window.localStorage),
        });
        onRoute();
        resend = setInterval(say, resendMs);
      },
      () => undefined
    );
    Router.events.on('routeChangeComplete', onRoute);
    document.addEventListener('visibilitychange', say);
    return () => {
      stopped = true;
      clearTimeout(settle);
      clearInterval(resend);
      Router.events.off('routeChangeComplete', onRoute);
      document.removeEventListener('visibilitychange', say);
    };
  }, [userId]);
}

export default usePresenceHeartbeat;
