/**
 * TOKE TRACKER — Analytics Page
 * Dealer earnings analytics dashboard
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import HamburgerMenu from '../../../src/components/ui/HamburgerMenu';
import { getMenuConfig } from '../../../src/config/hamburgerMenus';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import { useTokePrefs } from '../../../src/components/bankroll/toke/useTokePrefs';
import PageTransition from '../../../src/components/transitions/PageTransition';
import { TokeWorkspace } from '../../../src/components/bankroll/toke/TokeWorkspace';
import TokeDashboard from '../../../src/components/bankroll/TokeDashboard';
import { HubErrorBoundary } from '../../../src/components/ui/HubErrorBoundary';
import { supabase } from '../../../src/lib/supabase';

export default function TokeAnalyticsPage() {
    const { user } = useAvatar();
    const userId = user?.id;
    const [mounted, setMounted] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [refreshTrigger, setRefreshTrigger] = useState(0);

    const refreshData = useCallback(() => setRefreshTrigger(t => t + 1), []);

    // SSR-safe: mount flag on client only (preferences: useTokePrefs)
    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        window.addEventListener('toke-gig-completed', refreshData);
        window.addEventListener('toke-data-updated', refreshData);
        return () => {
            window.removeEventListener('toke-gig-completed', refreshData);
            window.removeEventListener('toke-data-updated', refreshData);
        };
    }, [refreshData]);

    // Debounced refresh for realtime — prevents flooding during multi-row ops
    const rtTimerRef = useRef(null);
    const debouncedRefresh = useCallback(() => {
        if (rtTimerRef.current) clearTimeout(rtTimerRef.current);
        rtTimerRef.current = setTimeout(refreshData, 500);
    }, [refreshData]);
    useEffect(() => () => { if (rtTimerRef.current) clearTimeout(rtTimerRef.current); }, []);

    // Supabase Real-time Sync for Cross-Device Support (self-healing reconnect)
    useEffect(() => {
        if (!userId) return;
        let disposed = false;
        let sub = null;
        import('../../../src/lib/walletRealtimeResilience.mjs')
            .then(({ subscribeResilientRealtimeChannel }) => {
                if (disposed) return;
                sub = subscribeResilientRealtimeChannel({
                    supabase,
                    isPrivate: true,
                    onReconnect: debouncedRefresh,
                    createChannel: (instanceSuffix) =>
                        supabase
                            .channel(`toke-analytics-sync-${userId}-${instanceSuffix}`)
                            .on('postgres_changes', { event: '*', schema: 'public', table: 'toke_gigs', filter: `user_id=eq.${userId}` }, debouncedRefresh),
                });
            })
            .catch(() => {});
        return () => {
            disposed = true;
            if (sub) sub.dispose();
        };
    }, [userId, debouncedRefresh]);

    const { prefs: tokePrefs, handlers: prefHandlers } = useTokePrefs(userId);
    const menuConfig = getMenuConfig('toke-tracker', user, tokePrefs, prefHandlers);

    // AEO phase 3 (2026-09-18): the head used to sit below this guard.
    // The guard is true on the server, so the branch a crawler always
    // takes returned nothing and the page served a 200 with no title and
    // zero words. The head is hoisted above it and returned from it, so
    // the page says what it is before it says it is still loading.
    // Toke Tracker is a dealer's own income record, kept behind an account.
    // There is no public half of it: with the head hoisted it still serves
    // eight words to a crawler. A named page that asks not to be indexed is
    // the honest description of that; an indexable eight word page is not.
    // A public Toke Tracker page, if there is ever a reason for one, is a
    // page with content on it, not this one.
    const pageHead = (
      <SEOHead
          title="Toke Analytics - Earnings Dashboard"
          description="Analyze your dealing earnings with detailed breakdowns, hourly rates, and trend analysis."
          canonical="/hub/toke-tracker/analytics"
          noindex
      />
    );

    if (!mounted) return pageHead;

    return (
        <PageTransition>
            {pageHead}
            <div>
                <UniversalHeader pageDepth={2} onMenuClick={() => setMenuOpen(true)} />

                <HamburgerMenu
                    isOpen={menuOpen}
                    onClose={() => setMenuOpen(false)}
                    direction="left"
                    theme="dark"
                    user={user}
                    showProfile={true}
                    menuItems={menuConfig.menuItems}
                    bottomLinks={menuConfig.bottomLinks}
                />

                <TokeWorkspace section="analytics">

                    <HubErrorBoundary name="Toke Analytics">
                        <TokeDashboard initiallyExpanded userId={userId} refreshTrigger={refreshTrigger} />
                    </HubErrorBoundary>
                </TokeWorkspace>
            </div>
    </PageTransition>
    );
}
