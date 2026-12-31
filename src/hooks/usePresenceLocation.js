/**
 * Says where the signed-in person is, beside the presence heartbeat, mounted
 * ONCE from pages/_app.js. The rules live in src/lib/presenceLocation.mjs.
 */
import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../lib/supabase';
import { activeStatusEnabled } from '../lib/presenceHeartbeat.mjs';
import { LOCATION_RESEND_MS, createLocationReporter } from '../lib/presenceLocation.mjs';

const report =
  typeof window === 'undefined'
    ? null
    : createLocationReporter({
        send: (area, page) =>
          Promise.resolve(supabase.rpc('fn_report_presence_location', { p_area: area, p_page: page })),
        activeStatus: () => activeStatusEnabled(window.localStorage),
      });

export function usePresenceLocation(userId) {
  const router = useRouter();
  const pathname = router?.asPath || '';
  useEffect(() => {
    if (!userId || !report || typeof document === 'undefined') return undefined;
    const say = () => {
      if (document.visibilityState === 'hidden') return;
      void report(userId, pathname);
    };
    const settle = setTimeout(say, 2_000);
    const resend = setInterval(say, LOCATION_RESEND_MS);
    document.addEventListener('visibilitychange', say);
    return () => {
      clearTimeout(settle);
      clearInterval(resend);
      document.removeEventListener('visibilitychange', say);
    };
  }, [userId, pathname]);
}

export default usePresenceLocation;
