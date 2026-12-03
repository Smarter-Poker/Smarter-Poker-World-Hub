/* ═══════════════════════════════════════════════════════════════════════════
   WORLD THEME PROVIDER — Applies per-world theming based on route
   ═══════════════════════════════════════════════════════════════════════════ */

import { useRouter } from 'next/router';
import { useEffect } from 'react';

// Route to world ID mapping
const ROUTE_TO_WORLD = {
    '/hub/social-media': 'social-hub',
    '/hub/trivia': 'trivia',
    '/hub/training': 'training',
    '/hub/poker-academy': 'training',
    '/hub/news': 'news',
    '/hub/personal-assistant': 'personal-assistant',
    '/hub/preflop-charts': 'preflop-charts',
    '/hub/memory-games': 'preflop-charts', // Legacy redirect
    '/hub/bankroll-manager': 'bankroll-manager',
    '/hub/poker-near-me-lobby': 'poker-near-me', // legacy — now redirects
    '/hub/poker-near-me': 'poker-near-me',         // root → redirects to /lobby
    '/hub/poker-near-me/lobby': 'poker-near-me',   // canonical lobby
    '/hub/poker-near-me/live-games': 'poker-near-me',
    '/hub/poker-near-me/venues': 'poker-near-me',
    '/hub/poker-near-me/map': 'poker-near-me',
    '/hub/poker-near-me/saved': 'poker-near-me',
    '/hub/poker-near-me/events': 'poker-near-me',
    '/hub/poker-near-me/roadtrip': 'poker-near-me',
    '/hub/poker-near-me/alerts': 'poker-near-me',
    '/hub/poker-near-me/more': 'poker-near-me',
    // Poker Near Me secondary and tertiary discovery families. These pages
    // keep independent data lifecycles but inherit one visual system.
    '/home-game': 'poker-near-me',
    '/hub/commander/home-games': 'poker-near-me',
    '/hub/venues': 'poker-near-me',
    '/hub/home-games': 'poker-near-me',
    '/hub/poker-tours': 'poker-near-me',
    '/hub/poker-series': 'poker-near-me',
    '/hub/tours': 'poker-near-me',
    '/hub/series': 'poker-near-me',
    '/hub/events-calendar': 'poker-near-me',
    '/hub/daily-tournaments': 'poker-near-me',
    '/hub/diamond-store': 'marketplace',
    '/hub/club-arena': 'club-arena',
    '/hub/video-library': 'video-library',
    '/hub/reels': 'social-hub',
    '/hub/lives': 'social-hub',
    '/hub/messenger': 'social-hub',
    '/hub/profile': 'social-hub',
    '/hub/user': 'social-hub',
};

// Get world ID from pathname (handles dynamic routes). Exported so the
// server document can put the same world class on <body> in the HTML: a class
// that only arrives after hydration restyles every world page late (fonts,
// sizes, artwork), which moved Largest Contentful Paint to hydration time.
export function getWorldFromPath(pathname) {
    // Check exact matches first
    if (ROUTE_TO_WORLD[pathname]) {
        return ROUTE_TO_WORLD[pathname];
    }

    // Check prefix matches for dynamic routes
    for (const [route, world] of Object.entries(ROUTE_TO_WORLD || {})) {
        if (pathname.startsWith(route)) {
            return world;
        }
    }

    // Default to club-arena style for hub pages without specific theme
    if (pathname.startsWith('/hub')) {
        return 'club-arena';
    }

    // No theme for non-hub pages
    return null;
}

export function WorldThemeProvider({ children }) {
    const router = useRouter();

    useEffect(() => {
        const worldId = getWorldFromPath(router.pathname);

        // Remove all world classes
        const body = document.body;
        const existingClasses = Array.from(body.classList).filter(c => c.startsWith('world-'));
        existingClasses.forEach(c => body.classList.remove(c));

        // Add new world class
        if (worldId) {
            body.classList.add(`world-${worldId}`);
        }

        return () => {
            // Cleanup on unmount
            if (worldId) {
                body.classList.remove(`world-${worldId}`);
            }
        };
    }, [router.pathname]);

    return children;
}

export default WorldThemeProvider;
