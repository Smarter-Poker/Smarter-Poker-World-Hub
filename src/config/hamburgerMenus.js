/**
 * Hamburger Menu Configurations
 * ═══════════════════════════════════════════════════════════════════════════
 * Centralized menu configurations for all World Hub pages
 * Each world has its own menu items, toggles, and navigation
 * ═══════════════════════════════════════════════════════════════════════════
 */

import {
    Spade, CalendarDays, Target, BarChart3, Calculator, Palette, Download,
    Brain, Flame, Wallet, MapPin, Clock, Lock, FileText, ClipboardList,
    Undo2, RotateCcw, Clapperboard, Share2, Zap, Thermometer, Volume2,
    UploadCloud, SlidersHorizontal, FolderOpen, Save, Bookmark, Flag,
    LayoutGrid, RefreshCw, ListChecks, Gauge, Home as HomeIcon, UserPlus,
    Newspaper, Timer, Trophy as TrophyIcon, MessageSquare, Sparkles, Bell,
    BookOpen, Club, Coins, Crown, Film, FlaskConical, Gamepad2, Gem, Globe2,
    GraduationCap, Grid3X3, Heart, History, MapPinned, Medal, Package, Pencil,
    Percent, Play, Radar, ReceiptText, Route, Rss, ShieldCheck, Shirt,
    ShoppingCart, Sigma, Swords, Vault, WalletCards,
} from 'lucide-react';
import { getWorldMenuByKey, resolveWorldMenu } from './worldMenuNavigation';
import { WEEKLY_GAMES_EMAIL_ON } from '../lib/retention/weeklyGamesSwitch.mjs';

// NOTE: sign-out lives in exactly ONE place — HamburgerMenu.handleLogout,
// which clears the full cache list (sp-social-user, sp-vip-status,
// smarter-poker-auth, sp-cached-header-user, sp-cached-settings-profile,
// sp-notif-count). The menu auto-appends a "Log Out" row whenever a config
// does not already supply one, so configs must NOT define their own.

// Helper to copy / share the current user's referral link.
export const copyReferralLink = async (user) => {
    const notify = async (kind, message) => {
        try {
            const { default: toast } = await import('react-hot-toast');
            if (kind === 'error') toast.error(message);
            else toast.success(message);
        } catch (_) {
            try { window.alert(message); } catch (__) { /* non-browser */ }
        }
    };

    if (!user?.id) {
        await notify('error', 'Please log in to use referral links.');
        return;
    }
    try {
        // Shared singleton — it is the only client configured with the
        // `smarter-poker-auth` storage key, so the profiles read runs
        // authenticated instead of anonymously failing RLS.
        const { supabase } = await import('../lib/supabase');
        const { data, error } = await supabase
            .from('profiles')
            .select('player_number')
            .eq('id', user.id)
            .maybeSingle();
        if (error || !data?.player_number) {
            await notify('error', 'Could not find your player number. Please try again.');
            return;
        }
        const link = `https://smarter.poker/join/${data.player_number}`;
        // Safari revokes the user-gesture clipboard grant across an await, so
        // prefer the native share sheet on mobile.
        if (typeof navigator !== 'undefined' && navigator.share) {
            try {
                await navigator.share({ title: 'Smarter Poker', text: 'Join me on Smarter Poker', url: link });
                return;
            } catch (shareErr) {
                if (shareErr?.name === 'AbortError') return; // user dismissed
            }
        }
        await navigator.clipboard.writeText(link);
        await notify('success', 'Referral link copied - you earn 500 diamonds for each friend once they verify phone and email and join the KINGS CLUB.');
    } catch (err) {
        console.warn('Copy referral link error:', err);
        await notify('error', 'Failed to copy referral link. Please try again.');
    }
};

// Helper function to create menu items.
// `opts` carries the structural flags the renderer understands:
//   id       — stable identity used for de-duplication (never match on copy)
//   hardNav  — force a full document load (getServerSideProps SPAs)
//   danger   — destructive styling + separation
//   variant  — 'flat' removes the border/padding chrome
export const createMenuItem = {
    navigation: (label, href, icon = null, badge = null, onClick = null, opts = {}) => ({
        type: 'navigation',
        label,
        href,
        icon,
        badge,
        onClick,
        ...opts
    }),
    toggle: (label, checked, onChange, hint = null, icon = null, opts = {}) => ({
        type: 'toggle',
        label,
        checked,
        onChange,
        hint,
        icon,
        ...opts
    }),
    action: (label, onClick, icon = null, primary = false, closeOnClick = true, opts = {}) => ({
        type: 'action',
        label,
        onClick,
        icon,
        primary,
        closeOnClick,
        ...opts
    }),
    divider: () => ({
        type: 'divider'
    }),
    section: (label) => ({
        type: 'section',
        label
    }),
    grid: (items, columns = 2, opts = {}) => ({
        type: 'grid',
        items,
        columns,
        ...opts
    })
};

// Common icons (SVG components)
export const MenuIcons = {
    help: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="12" cy="12" r="10" />
            <path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3" />
            <path d="M12 17h.01" />
        </svg>
    ),
    settings: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z" />
        </svg>
    ),
    home: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
            <polyline points="9 22 9 12 15 12 15 22" />
        </svg>
    ),
    training: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
            <path d="M6 12v5c3 3 9 3 12 0v-5" />
        </svg>
    ),
    trophy: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M6 9H4.5a2.5 2.5 0 010-5H6" />
            <path d="M18 9h1.5a2.5 2.5 0 000-5H18" />
            <path d="M4 22h16" />
            <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
            <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
            <path d="M18 2H6v7a6 6 0 0012 0V2z" />
        </svg>
    ),
    message: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z" />
        </svg>
    ),
    users: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M23 21v-2a4 4 0 00-3-3.87" />
            <path d="M16 3.13a4 4 0 010 7.75" />
        </svg>
    ),
    video: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <polygon points="23 7 16 12 23 17 23 7" />
            <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
        </svg>
    ),
    store: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="9" cy="21" r="1" />
            <circle cx="20" cy="21" r="1" />
            <path d="M1 1h4l2.68 13.39a2 2 0 002 1.61h9.72a2 2 0 002-1.61L23 6H6" />
        </svg>
    ),

    // ── lucide-react set (repo rule: icons, never bare emoji in labels) ─────
    spade: <Spade size={24} strokeWidth={2} />,
    schedule: <CalendarDays size={24} strokeWidth={2} />,
    target: <Target size={24} strokeWidth={2} />,
    chart: <BarChart3 size={24} strokeWidth={2} />,
    calculator: <Calculator size={24} strokeWidth={2} />,
    palette: <Palette size={24} strokeWidth={2} />,
    install: <Download size={24} strokeWidth={2} />,
    brain: <Brain size={24} strokeWidth={2} />,
    flame: <Flame size={24} strokeWidth={2} />,
    wallet: <Wallet size={24} strokeWidth={2} />,
    mapPin: <MapPin size={24} strokeWidth={2} />,
    clock: <Clock size={24} strokeWidth={2} />,
    lock: <Lock size={24} strokeWidth={2} />,
    fileText: <FileText size={24} strokeWidth={2} />,
    clipboard: <ClipboardList size={24} strokeWidth={2} />,
    undo: <Undo2 size={24} strokeWidth={2} />,
    reset: <RotateCcw size={24} strokeWidth={2} />,
    replay: <Clapperboard size={24} strokeWidth={2} />,
    share: <Share2 size={24} strokeWidth={2} />,
    zap: <Zap size={24} strokeWidth={2} />,
    heatmap: <Thermometer size={24} strokeWidth={2} />,
    sound: <Volume2 size={24} strokeWidth={2} />,
    upload: <UploadCloud size={24} strokeWidth={2} />,
    sliders: <SlidersHorizontal size={24} strokeWidth={2} />,
    folder: <FolderOpen size={24} strokeWidth={2} />,
    save: <Save size={24} strokeWidth={2} />,
    bookmark: <Bookmark size={24} strokeWidth={2} />,
    flag: <Flag size={24} strokeWidth={2} />,
    grid: <LayoutGrid size={24} strokeWidth={2} />,
    refresh: <RefreshCw size={24} strokeWidth={2} />,
    checklist: <ListChecks size={24} strokeWidth={2} />,
    gauge: <Gauge size={24} strokeWidth={2} />,
    hub: <HomeIcon size={24} strokeWidth={2} />,
    userPlus: <UserPlus size={24} strokeWidth={2} />,
    news: <Newspaper size={24} strokeWidth={2} />,
    timer: <Timer size={24} strokeWidth={2} />,
    award: <TrophyIcon size={24} strokeWidth={2} />,
    chat: <MessageSquare size={24} strokeWidth={2} />,
    sparkles: <Sparkles size={24} strokeWidth={2} />,
    bell: <Bell size={24} strokeWidth={2} />,
    book: <BookOpen size={24} strokeWidth={2} />,
    club: <Club size={24} strokeWidth={2} />,
    coins: <Coins size={24} strokeWidth={2} />,
    crown: <Crown size={24} strokeWidth={2} />,
    film: <Film size={24} strokeWidth={2} />,
    flask: <FlaskConical size={24} strokeWidth={2} />,
    gamepad: <Gamepad2 size={24} strokeWidth={2} />,
    gem: <Gem size={24} strokeWidth={2} />,
    globe: <Globe2 size={24} strokeWidth={2} />,
    graduation: <GraduationCap size={24} strokeWidth={2} />,
    heart: <Heart size={24} strokeWidth={2} />,
    history: <History size={24} strokeWidth={2} />,
    map: <MapPin size={24} strokeWidth={2} />,
    mapPinned: <MapPinned size={24} strokeWidth={2} />,
    medal: <Medal size={24} strokeWidth={2} />,
    package: <Package size={24} strokeWidth={2} />,
    pencil: <Pencil size={24} strokeWidth={2} />,
    percent: <Percent size={24} strokeWidth={2} />,
    play: <Play size={24} strokeWidth={2} />,
    radar: <Radar size={24} strokeWidth={2} />,
    receipt: <ReceiptText size={24} strokeWidth={2} />,
    route: <Route size={24} strokeWidth={2} />,
    rss: <Rss size={24} strokeWidth={2} />,
    shield: <ShieldCheck size={24} strokeWidth={2} />,
    shirt: <Shirt size={24} strokeWidth={2} />,
    shopping: <ShoppingCart size={24} strokeWidth={2} />,
    sigma: <Sigma size={24} strokeWidth={2} />,
    swords: <Swords size={24} strokeWidth={2} />,
    vault: <Vault size={24} strokeWidth={2} />,
    walletCards: <WalletCards size={24} strokeWidth={2} />,
    grid3: <Grid3X3 size={24} strokeWidth={2} />,
    carousel: (
        <svg width="24" height="20" viewBox="0 0 24 20" fill="currentColor" aria-hidden="true">
            <rect x="7" y="1" width="10" height="18" rx="2" /><rect y="4" width="5" height="12" rx="1.5" opacity=".6" /><rect x="19" y="4" width="5" height="12" rx="1.5" opacity=".6" />
        </svg>
    )
};

// Menu configurations for each world
export const MENU_CONFIGS = {
    'hub-home': (user, state, handlers) => ({
        menuItems: [
            // Shown to every player who has not verified a phone number
            // (2026-10-07, Dan). VIP SIGNUP PROMO (Dan, 2026-12-14): "allow them
            // to verify there phone number and not get the free 25 chips by not
            // signing up and only taking the free vip (no diamonds)". Since
            // 2026-12-17 (Dan) the phone pays 500 Diamonds and no VIP: "make that
            // the promo and thing to do to get more phone number validations".
            // The item opens the phone-only path.
            ...(state?.phoneUnverified
                ? [
                    createMenuItem.navigation(
                        'Verify Phone Number',
                        '/hub/verify-phone?choice=phone',
                        MenuIcons.shield,
                        null,
                        null,
                        { id: 'verify-phone', description: 'Get 500 Free Diamonds' }
                    ),
                    createMenuItem.divider(),
                ]
                : []),
            createMenuItem.navigation('New Player Rewards', '/hub/new-player-rewards', MenuIcons.gem),
            createMenuItem.section('Quick Navigation'),
            createMenuItem.grid([
                // Poker Arena is ALWAYS the first tile in the World Hub (Dan, 2026-10-11).
                {
                    label: 'Poker Arena',
                    href: '/hub/club-arena',
                    hardNav: true,
                    icon: (
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <rect x="2" y="6" width="6" height="14" rx="1" fill="#8b5cf6" />
                            <rect x="9" y="3" width="6" height="17" rx="1" fill="#a78bfa" />
                            <rect x="16" y="6" width="6" height="14" rx="1" fill="#A78BFA" />
                        </svg>
                    )
                },
                {
                    label: 'Personal Assistant',
                    href: '/hub/personal-assistant',
                    icon: MenuIcons.brain
                },
                {
                    // Renamed from misleading "GTO Sandbox" to "Scenario Archive" (retired unverified sandbox -> Scenario Analysis Archive)
                    label: 'Scenario Archive',
                    href: '/hub/personal-assistant/sandbox',
                    icon: MenuIcons.target
                },
                {
                    label: 'Leak Finder',
                    href: '/hub/personal-assistant/leaks',
                    icon: MenuIcons.flame
                },
                {
                    label: 'Training',
                    href: '/hub/training',
                    icon: MenuIcons.training
                },
                {
                    label: 'Diamond Store',
                    href: '/hub/diamond-store',
                    icon: MenuIcons.store
                },
                // Friends has a permanent BottomNavBar tab, so the grid spends
                // its 8 slots on destinations the tab bar cannot reach.
                {
                    label: 'Messenger',
                    href: '/hub/messenger',
                    icon: MenuIcons.message
                }
            ]),
            createMenuItem.divider(),
            createMenuItem.section('Dealer Tools'),
            createMenuItem.navigation('♠ Toke Tracker', '/hub/toke-tracker'),
            createMenuItem.navigation('Work Schedule & Dealer Downs', '/hub/toke-tracker'),
            createMenuItem.navigation('◆ Set Monthly Goal', '/hub/toke-tracker/shift'),
            createMenuItem.divider(),
            createMenuItem.navigation('Reels', '/hub/reels?category=for-you', MenuIcons.video),
            createMenuItem.navigation('News', '/hub/news'),
            createMenuItem.navigation('Poker Near Me', '/hub/poker-near-me/lobby'),
            ...(WEEKLY_GAMES_EMAIL_ON ? [createMenuItem.navigation('Weekly Games', '/hub/weekly-games')] : []),
            createMenuItem.navigation('Home Games', '/hub/home-games'),
            createMenuItem.navigation('Session History', '/hub/session-history'),
            createMenuItem.navigation('Odds Calculator', '/hub/poker-tools'),
            createMenuItem.navigation('World Hub Passport', '/hub/daily-rewards', MenuIcons.award),
            createMenuItem.navigation('Daily Freerolls', '/freerolls'),
            createMenuItem.navigation('Software Comparisons', '/compare'),
            createMenuItem.divider(),
            // The lobby's view choice (owner, 2026-12-22: "the two separate
            // views should exist in the hamburger menu, not on the main page").
            // Only the lobby passes hubView, so other pages that reuse this
            // menu never show a switch that does nothing there.
            ...(state?.hubView && typeof handlers?.setHubView === 'function'
                ? [
                    createMenuItem.section('Hub View'),
                    createMenuItem.action('Carousel View', () => handlers.setHubView('carousel'), MenuIcons.carousel, state.hubView === 'carousel', true, { id: 'hub-view-carousel' }),
                    createMenuItem.action('Grid View', () => handlers.setHubView('grid'), MenuIcons.grid, state.hubView !== 'carousel', true, { id: 'hub-view-grid' }),
                ]
                : []),
            // Each part has its own off switch, so neither row depends on the other.
            ...(typeof handlers?.explainHub === 'function'
                ? [createMenuItem.action("What's This?", () => handlers.explainHub(), MenuIcons.help, false, true, { id: 'hub-whats-this' })]
                : []),
            ...(state?.hubView || handlers?.explainHub ? [createMenuItem.divider()] : []),
            createMenuItem.action('Customize My Hub', () => {
                // Preferred path: the page passes an openCardCustomizer handler
                // (pages/hub/index.js does).
                if (typeof handlers?.openCardCustomizer === 'function') {
                    handlers.openCardCustomizer();
                    return;
                }
                // Fallback so the item is never a silent no-op on other pages that
                // reuse the 'hub-home' menu: dispatch the app-wide bus event that
                // pages/hub/index.js already listens for ('hub-open-customizer').
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new Event('hub-open-customizer'));
                }
            }),
            createMenuItem.navigation('Install App', '/hub/install')
        ],
        bottomLinks: [
            { label: 'Help and Support', href: '/hub/help', icon: MenuIcons.help },
            { label: 'Settings', href: '/hub/settings?section=account', icon: MenuIcons.settings }
        ]
    }),

    // NOTE (menu audit): no page in the known codebase requests the 'training'
    // worldKey via getMenuConfig(). Left in place — unreferenced-by-the-known-pages,
    // needs a human to confirm before removal.
    'training': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Training Preferences'),
            createMenuItem.toggle(
                'View Mode',
                state.viewMode === 'pro',
                (checked) => handlers.setViewMode(checked ? 'pro' : 'standard'),
                state.viewMode === 'pro' ? 'Advanced terminology' : 'Beginner-friendly'
            ),
            createMenuItem.toggle(
                'Sound Effects',
                state.soundEnabled || false,
                handlers.setSoundEnabled
            ),
            createMenuItem.toggle(
                'Timer',
                state.timerEnabled !== false,
                handlers.setTimerEnabled
            ),
            createMenuItem.toggle(
                'Auto-Advance',
                state.autoAdvance || false,
                handlers.setAutoAdvance,
                'Automatically move to next question'
            ),
            createMenuItem.toggle(
                'Show Hints',
                state.showHints !== false,
                handlers.setShowHints,
                'Display helpful hints during training'
            ),
            createMenuItem.divider(),
            createMenuItem.section('Navigation'),
            createMenuItem.navigation('Poker Academy', '/hub/poker-academy', MenuIcons.training),
            createMenuItem.navigation('Training Library', '/hub/training', MenuIcons.training),
            createMenuItem.navigation('My Progress', '/hub/training/progress', MenuIcons.chart),
            createMenuItem.navigation('Leaderboard', '/hub/training/leaderboard', MenuIcons.trophy),
            createMenuItem.navigation('Scenario Archive', '/hub/personal-assistant/sandbox', MenuIcons.target),
            createMenuItem.navigation('Leak Finder', '/hub/personal-assistant/leaks', MenuIcons.flame)
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help },
            { label: 'Settings', href: '/hub/settings?section=account', icon: MenuIcons.settings }
        ]
    }),

    'messenger': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Conversations'),
            // ITEM 13 (2026-09-08): these were ?filter=all / unread / archived.
            // messenger.js reads no `filter` param and the word "archived"
            // appears nowhere in it, so all three landed on the same default
            // inbox. `unread` is now a real handler there; `all` is just the
            // inbox; `archived` described a feature that does not exist.
            createMenuItem.navigation('All Messages', '/hub/messenger'),
            createMenuItem.navigation('Unread', '/hub/messenger?filter=unread', null, state.unreadCount || null),
            createMenuItem.navigation('Message Requests', '/hub/messenger/requests', null, state.requestCount || null),
            createMenuItem.divider(),
            createMenuItem.section('Preferences'),
            createMenuItem.toggle(
                'Notifications',
                state.notifications !== false,
                handlers.setNotifications
            ),
            createMenuItem.toggle(
                'Read Receipts',
                state.readReceipts !== false,
                handlers.setReadReceipts
            ),
            createMenuItem.toggle(
                'Active Status',
                state.activeStatus !== false,
                handlers.setActiveStatus
            ),
            createMenuItem.toggle(
                'Message Sounds',
                state.messageSounds !== false,
                handlers.setMessageSounds
            ),
            createMenuItem.divider(),
            createMenuItem.navigation('Blocked Users', '/hub/messenger/blocked')
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'reels': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Feed'),
            createMenuItem.navigation('For You', '/hub/reels?category=for-you'),
            createMenuItem.navigation('Poker', '/hub/reels?category=poker'),
            createMenuItem.navigation('Casino And Slots', '/hub/reels?category=casino-slots'),
            createMenuItem.navigation('Sports', '/hub/reels?category=sports'),
            createMenuItem.navigation('Following', '/hub/reels?category=following'),
            createMenuItem.navigation('Trending', '/hub/reels?category=for-you&feed=trending'),
            createMenuItem.divider(),
            createMenuItem.action('Upload Reel', handlers.onUploadReel, null, true),
            createMenuItem.navigation('My Reels', '/hub/reels/my-reels'),
            createMenuItem.navigation('Saved Reels', '/hub/reels/saved'),
            createMenuItem.divider(),
            createMenuItem.section('Preferences'),
            createMenuItem.toggle(
                'Autoplay',
                state.autoplay !== false,
                handlers.setAutoplay
            ),
            createMenuItem.toggle(
                'Sound on Scroll',
                state.soundOnScroll !== false,
                handlers.setSoundOnScroll
            ),
            createMenuItem.toggle(
                'Data Saver',
                state.dataSaver || false,
                handlers.setDataSaver,
                'Reduce video quality to save data'
            ),
            createMenuItem.toggle(
                'Show Captions',
                state.showCaptions !== false,
                handlers.setShowCaptions
            ),
            createMenuItem.divider(),
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'friends': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.navigation('Friend Requests', '/hub/friends?tab=requests', null, state.requestCount || null),
            createMenuItem.navigation('Suggestions', '/hub/friends?tab=discover'),
            createMenuItem.navigation('All Friends', '/hub/friends?tab=friends'),
            createMenuItem.divider(),
            createMenuItem.section('Preferences'),
            // Label is 'Allow Friend Requests' (not 'Friend Requests') so it does not
            // collide with the 'Friend Requests' navigation item above it.
            createMenuItem.toggle(
                'Allow Friend Requests',
                state.allowRequests !== false,
                handlers.setAllowRequests,
                'Who can send you friend requests'
            ),
            createMenuItem.toggle(
                'Show Online Status',
                state.showOnlineStatus !== false,
                handlers.setShowOnlineStatus
            ),
            createMenuItem.toggle(
                'Friend Suggestions',
                state.friendSuggestions !== false,
                handlers.setFriendSuggestions
            ),
            createMenuItem.divider(),
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    // NOTE (menu audit): no page in the known codebase requests the 'diamond-store'
    // worldKey via getMenuConfig(). Left in place — unreferenced-by-the-known-pages,
    // needs a human to confirm before removal.
    'diamond-store': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Categories'),
            createMenuItem.navigation('All Products', '/hub/diamond-store'),
            createMenuItem.navigation('Diamonds', '/hub/diamond-store'),
            createMenuItem.navigation('VIP Membership', '/hub/vip-membership'),
            createMenuItem.navigation('Merchandise', '/hub/merch-store'),
            createMenuItem.divider(),
            createMenuItem.navigation('Shopping Cart', '/hub/diamond-store/cart', MenuIcons.store, state.cartCount || null),
            createMenuItem.navigation('Order History', '/hub/diamond-store/orders'),
            createMenuItem.navigation('Wishlist', '/hub/diamond-store/wishlist'),
            createMenuItem.divider(),
            createMenuItem.section('Preferences'),
            createMenuItem.toggle(
                'Email Receipts',
                state.emailReceipts !== false,
                handlers.setEmailReceipts
            ),
            createMenuItem.toggle(
                'Promotional Emails',
                state.promoEmails || false,
                handlers.setPromoEmails
            )
        ],
        bottomLinks: [
            { label: 'Help & Support', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'my-clubs': () => ({
        menuItems: [
            createMenuItem.section('Club Workspace'),
            createMenuItem.navigation('My Clubs', '/hub/social-pages?tab=managed', MenuIcons.club),
            createMenuItem.navigation('My Venues', '/hub/my-venues', MenuIcons.mapPin),
            createMenuItem.navigation('Home Games', '/hub/home-games', MenuIcons.spade),
            createMenuItem.navigation('Club Social Pages', '/hub/social-pages', MenuIcons.grid),
            createMenuItem.navigation('Poker Arena', '/hub/club-arena', MenuIcons.trophy, null, null, { hardNav: true }),
        ],
        bottomLinks: [
            { label: 'Help And Support', href: '/hub/help', icon: MenuIcons.help },
            { label: 'Settings', href: '/hub/settings?section=account', icon: MenuIcons.settings },
        ],
    }),

    'odds-calculator': () => ({
        menuItems: [
            createMenuItem.section('Analysis Workspace'),
            createMenuItem.navigation('Poker Odds Calculator', '/hub/poker-tools', MenuIcons.calculator),
            createMenuItem.navigation('Equity Calculator', '/hub/training/equity-calculator', MenuIcons.percent),
            createMenuItem.navigation('ICM Calculator', '/hub/training/icm-calculator', MenuIcons.sigma),
            createMenuItem.navigation('Preflop Range Lab', '/hub/preflop-charts', MenuIcons.grid),
            createMenuItem.navigation('Hand Lab', '/hub/training/hand-lab', MenuIcons.flask),
        ],
        bottomLinks: [
            { label: 'Help And Support', href: '/hub/help', icon: MenuIcons.help },
        ],
    }),

    'marketplace': () => ({
        menuItems: [
            createMenuItem.section('Marketplace'),
            createMenuItem.navigation('Marketplace Home', '/hub/marketplace', MenuIcons.shopping),
            createMenuItem.navigation('Diamond Store', '/hub/diamond-store', MenuIcons.gem),
            createMenuItem.navigation('Merchandise Store', '/hub/merch-store', MenuIcons.shirt),
            createMenuItem.navigation('Club Marketplace', '/hub/club-shop', MenuIcons.club),
            createMenuItem.navigation('VIP Membership', '/hub/vip-membership', MenuIcons.crown),
            createMenuItem.navigation('My Orders', '/hub/diamond-store/orders', MenuIcons.package),
            createMenuItem.navigation('Smarter Rewards', '/hub/smarter-rewards', MenuIcons.award),
        ],
        bottomLinks: [
            { label: 'Help And Support', href: '/hub/help', icon: MenuIcons.help },
            { label: 'Settings', href: '/hub/settings?section=account', icon: MenuIcons.settings },
        ],
    }),

    'bankroll-manager': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.action('Adjust Bankroll', handlers.onAdjustBankroll),
            createMenuItem.divider(),
            createMenuItem.section('Views'),
            createMenuItem.navigation('Dashboard', '/hub/bankroll-manager?view=dashboard'),
            createMenuItem.navigation('Log Session', '/hub/bankroll-manager?view=log-session'),
            createMenuItem.navigation('Trip Tracker', '/hub/bankroll-manager?view=trips'),
            createMenuItem.navigation('Reports', '/hub/bankroll-manager?view=reports'),
            createMenuItem.navigation('Saved Receipts', '/hub/bankroll-manager?view=receipts'),
            createMenuItem.navigation('Leak Analysis', '/hub/bankroll-manager?view=leaks'),
            createMenuItem.divider(),
            createMenuItem.section('Game Types'),
            createMenuItem.navigation('Cash Games', '/hub/bankroll-manager?type=cash'),
            createMenuItem.navigation('Tournaments', '/hub/bankroll-manager?type=tournament'),
            createMenuItem.navigation('Table Games', '/hub/bankroll-manager?type=casino'),
            createMenuItem.navigation('Slots', '/hub/bankroll-manager?type=slots'),
            createMenuItem.navigation('Sports Betting', '/hub/bankroll-manager?type=sports'),
            createMenuItem.divider(),
            createMenuItem.section('Preferences'),
            createMenuItem.toggle('Display EUR', state.currencyEUR || false, handlers.setCurrencyEUR, 'Show amounts in Euros'),
            createMenuItem.toggle('Venue Alerts', state.notifications !== false, handlers.setNotifications, 'Remind me to log when I arrive at a saved venue'),
            createMenuItem.navigation('Bankroll Rules', '/hub/bankroll-manager?view=rules'),
            createMenuItem.navigation('Goals', '/hub/bankroll-manager?view=goals'),
            createMenuItem.navigation('Manage Venues & Settings', '/hub/bankroll-manager?view=settings'),
            createMenuItem.navigation('Export Data', '/hub/bankroll-manager/export')
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'poker-near-me': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.action('Search Poker Near Me', () => handlers?.openGlobalSearch?.(), null, true, true),
            createMenuItem.divider(),
            createMenuItem.section('Browse'),
            createMenuItem.navigation('Venues', '/hub/poker-near-me/venues'),
            createMenuItem.navigation('Events', '/hub/poker-near-me/series'),
            createMenuItem.navigation('Live Games', '/hub/poker-near-me/live-games'),
            createMenuItem.navigation('Map View', '/hub/poker-near-me/map'),
            createMenuItem.navigation('Saved', '/hub/poker-near-me/saved'),
            createMenuItem.divider(),
            createMenuItem.section('More Tools'),
            // Game Trends / Peak Activity / Compare Venues are lobby pods — the only
            // place GameTrendsDashboard, PeakActivityHeatmap and VenueCompare are
            // mounted. They are NOT More-tab sub-tabs (MORE_SUB_TABS in
            // pages/hub/poker-near-me/[pnmTab].js is overview/roadtrip/social/alerts/
            // nearmenow/tripcost), so the old '/more?feature=' links landed on the
            // More overview with the param silently stripped by that page's deep-link
            // writer. The lobby reads ?pod= on mount (POD_FEATURES) and preserves it
            // in its own URL write-back.
            // hardNav: true is required, not cosmetic. This menu is rendered BY the
            // lobby (lobby.js builds getMenuConfig('poker-near-me')), and the lobby's
            // ?pod= reader is a mount-only effect with a [] dep list that reads
            // window.location.search — nothing there watches router.query. A <Link>
            // click from the lobby to the lobby with a different query string is a
            // same-route client transition: the page component never unmounts, the
            // reader never re-runs, and the item is a dead click. A real document
            // load remounts the page so the pod panel actually opens. Same reason the
            // club-arena deep links below opt in.
            createMenuItem.navigation('Game Trends', '/hub/poker-near-me/lobby?pod=gametrends', null, null, null, { hardNav: true }),
            createMenuItem.navigation('Peak Activity', '/hub/poker-near-me/lobby?pod=peakheatmap', null, null, null, { hardNav: true }),
            createMenuItem.navigation('Compare Venues', '/hub/poker-near-me/lobby?pod=compare', null, null, null, { hardNav: true }),
            createMenuItem.navigation('Trip Cost Calculator', '/hub/poker-near-me/roadtrip'),
            createMenuItem.navigation('Game Alerts', '/hub/poker-near-me/alerts'),
            createMenuItem.divider(),
            // "Replay Tutorial" used to live here and open the old per-tab
            // InteractiveTutorial. Mobile phase 3 retired that walkthrough: the
            // page tour is registered in src/tutorials/poker-near-me.js and
            // HamburgerMenu adds its own "Page Tutorial" row for every registered
            // route, so a second row here would be a duplicate.
            createMenuItem.section('Preferences'),
            ...(state.manualOnly ? [] : [
            createMenuItem.toggle('Geofence Alerts', state.geofenceAlerts !== false, handlers.setGeofenceAlerts, 'Get Notified When Near Poker Venues'),
            createMenuItem.toggle('Location Services', state.locationEnabled !== false, handlers.setLocationEnabled),
            ]),
            createMenuItem.toggle('Show Newcomer-Friendly', state.showNewcomerFriendly !== false, handlers.setShowNewcomerFriendly)
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'video-library': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Browse'),
            createMenuItem.navigation('All Videos', '/hub/video-library'),
            createMenuItem.navigation('Cash Games', '/hub/video-library?type=cash'),
            createMenuItem.navigation('Tournaments', '/hub/video-library?type=tournament'),
            createMenuItem.navigation('Slots', '/hub/video-library?type=slots'),
            createMenuItem.divider(),
            createMenuItem.section('Sources'),
            createMenuItem.navigation('Hustler Casino Live', '/hub/video-library?source=HCL'),
            createMenuItem.navigation('The Lodge', '/hub/video-library?source=LODGE'),
            createMenuItem.navigation('Triton Poker', '/hub/video-library?source=TRITON'),
            createMenuItem.navigation('Bally Poker Live', '/hub/video-library?source=LATB'),
            createMenuItem.navigation('TCH Live', '/hub/video-library?source=TCH'),
            createMenuItem.navigation('PokerGO', '/hub/video-library?source=POKERGO'),
            createMenuItem.navigation('WSOP', '/hub/video-library?source=WSOP'),
            createMenuItem.navigation('WPT', '/hub/video-library?source=WPT'),
            createMenuItem.navigation('EPT', '/hub/video-library?source=EPT'),
            createMenuItem.navigation('Brad Owen', '/hub/video-library?source=BRAD_OWEN'),
            createMenuItem.navigation('Andrew Neeme', '/hub/video-library?source=NEEME'),
            createMenuItem.navigation('Rampage Poker', '/hub/video-library?source=RAMPAGE'),
            createMenuItem.navigation('Mariano', '/hub/video-library?source=MARIANO'),
            createMenuItem.navigation('Wolfgang Poker', '/hub/video-library?source=WOLFGANG'),
            createMenuItem.navigation('Johnnie Vibes', '/hub/video-library?source=JOHNNIE'),
            createMenuItem.navigation('Jonathan Little', '/hub/video-library?source=JLITTLE'),
            createMenuItem.navigation('Doug Polk', '/hub/video-library?source=POLK'),
            createMenuItem.navigation('Bart Hanson', '/hub/video-library?source=BART'),
            createMenuItem.navigation('Upswing Poker', '/hub/video-library?source=UPSWING'),
            createMenuItem.navigation('Daniel Negreanu', '/hub/video-library?source=NEGREANU'),
            createMenuItem.navigation('Phil Hellmuth', '/hub/video-library?source=HELLMUTH'),
            createMenuItem.navigation('Phil Ivey', '/hub/video-library?source=IVEY'),
            createMenuItem.navigation('Tom Dwan', '/hub/video-library?source=DWAN'),
            createMenuItem.navigation('Garrett Adelstein', '/hub/video-library?source=GARRETT'),
            createMenuItem.divider(),
            createMenuItem.section('My Library'),
            createMenuItem.navigation('Favorites', '/hub/video-library?filter=favorites'),
            createMenuItem.navigation('Watch History', '/hub/video-library?filter=history'),
            createMenuItem.navigation('Watch Later', '/hub/video-library?filter=watchlater'),
            createMenuItem.navigation('Playlists', '/hub/video-library?filter=playlists'),
            createMenuItem.divider(),
            createMenuItem.section('Preferences'),
            createMenuItem.toggle('Autoplay', state.autoplay !== false, handlers.setAutoplay),
            createMenuItem.toggle('Captions', state.captions || false, handlers.setCaptions)
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'trivia': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Game Modes'),
            createMenuItem.navigation('Daily Challenge', '/hub/trivia/daily'),
            createMenuItem.navigation('Quick Play', '/hub/trivia/arcade'),
            createMenuItem.navigation('Practice Mode', '/hub/trivia?filter=knowledge'),
            createMenuItem.divider(),
            createMenuItem.section('My Progress'),
            createMenuItem.navigation('Leaderboard', '/hub/trivia/leaderboard'),
            createMenuItem.navigation('My Stats', '/hub/trivia/stats'),
            createMenuItem.navigation('Achievements', '/hub/trivia/achievements'),
            createMenuItem.divider(),
            createMenuItem.section('Preferences'),
            createMenuItem.toggle('Sound Effects', state.soundEffects !== false, handlers.setSoundEffects),
            createMenuItem.toggle('Timer', state.timerEnabled !== false, handlers.setTimerEnabled),
            createMenuItem.navigation('Settings', '/hub/trivia/settings')
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'news': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Browse'),
            createMenuItem.navigation('All News', '/hub/news'),
            createMenuItem.navigation('Monthly Magazine', '/hub/magazine'),
            createMenuItem.navigation('Weekly Wire', '/hub/wire'),
            createMenuItem.navigation('Videos', '/hub/news?tab=videos'),
            createMenuItem.navigation('Reels', '/hub/news?tab=reels'),
            createMenuItem.navigation('Events', '/hub/news?tab=events'),
            createMenuItem.divider(),
            createMenuItem.section('Sources'),
            createMenuItem.navigation('PokerNews', '/hub/news?source=pokernews'),
            createMenuItem.navigation('CardPlayer', '/hub/news?source=cardplayer'),
            createMenuItem.navigation('WSOP', '/hub/news?source=wsop'),
            createMenuItem.navigation('MSPT', '/hub/news?source=mspt'),
            createMenuItem.divider(),
            createMenuItem.section('My Feed'),
            createMenuItem.navigation('Bookmarks', '/hub/news?filter=bookmarks'),
            createMenuItem.navigation('Read Later', '/hub/news?filter=later'),
            createMenuItem.divider(),
            createMenuItem.section('Preferences'),
            createMenuItem.toggle('Push Notifications', state.pushNotifications || false, handlers.setPushNotifications),
            createMenuItem.toggle('Email Digest', state.emailDigest || false, handlers.setEmailDigest),
            createMenuItem.navigation('Manage Sources', '/hub/news/sources')
        ],
        bottomLinks: [
            { label: 'Hub', href: '/hub', icon: MenuIcons.home },
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),




    'sandbox': (user, state, handlers) => {
        const gridItems1 = [
            { label: `Quiz ${state.quizMode ? 'ON' : 'OFF'}`, onClick: handlers.onToggleQuiz, icon: MenuIcons.checklist },
            { label: `Coach ${state.coachMode ? 'ON' : 'OFF'}`, onClick: handlers.onToggleCoach, icon: MenuIcons.brain },
            { label: 'Ranges', onClick: handlers.onRanges, icon: MenuIcons.grid },
            { label: 'Villains', onClick: handlers.onVillains, icon: MenuIcons.users },
        ];

        // 3-across keeps the tile row square-ish at 375px and avoids the
        // orphaned half-width tile the 2-column layout always produced.
        const gridItems2 = [
            { label: 'Undo', onClick: handlers.onUndo, icon: MenuIcons.undo },
            { label: 'Reset', onClick: handlers.onReset, icon: MenuIcons.reset },
            { label: 'Replay', onClick: handlers.onReplay, icon: MenuIcons.replay },
        ];

        if (state.hasResults) {
            gridItems2.push({ label: 'Results', onClick: handlers.onResults, icon: MenuIcons.chart });
            gridItems2.push({ label: 'Share', onClick: handlers.onShare, icon: MenuIcons.share });
            gridItems2.push({ label: 'Report', onClick: handlers.onReport, icon: MenuIcons.fileText });
        }

        return {
            menuItems: [
                createMenuItem.section('Tools'),
                createMenuItem.grid(gridItems1),

                createMenuItem.section('Actions'),
                createMenuItem.grid(gridItems2, 3),

                createMenuItem.section('Study'),
                createMenuItem.action('Import Hand History', handlers.onImportHH, MenuIcons.upload),
                createMenuItem.action('Leak Stats', handlers.onLeakStats, MenuIcons.flame),
                createMenuItem.action('Session Analytics', handlers.onAnalytics, MenuIcons.chart),
                createMenuItem.action('Share Scenario', handlers.onShareScenario, MenuIcons.share),
                createMenuItem.navigation('Leak Finder', '/hub/personal-assistant/leaks', MenuIcons.flame),

                createMenuItem.section('Saves & Lore'),
                createMenuItem.action(
                    state.saveStatus === 'saving' ? 'Saving...' : state.saveStatus === 'saved' ? 'Saved' : 'Save Session',
                    handlers.onSave, MenuIcons.save, false, false
                ),
                createMenuItem.action('Sessions', handlers.onSessions, MenuIcons.clock),
                createMenuItem.action('Folders', handlers.onFolders, MenuIcons.folder),
                createMenuItem.action(`Log (${state.sessionLogCount || 0})`, handlers.onLog, MenuIcons.clipboard),
                createMenuItem.action('Templates', handlers.onTemplates, MenuIcons.bookmark),
                // onSaveTemplate opens the naming prompt in sandbox.js — never
                // call saveAsTemplate() bare, it takes a name argument.
                createMenuItem.action('Save as Template', handlers.onSaveTemplate, MenuIcons.save),
                createMenuItem.action('Save Spot', handlers.onSaveSpot, MenuIcons.bookmark),
                createMenuItem.action('Session Report', handlers.onReport, MenuIcons.fileText),

                createMenuItem.section('Pro Features'),
                // God Mode injects fabricated solver output, so it is dev-only.
                // It used to render unconditionally: every production player saw a
                // 'God Mode' row that GodModePanel then refused — advertising an
                // admin tool and dead-ending on it.
                //
                // This matches what hasGodModeAccess() in GodModePanel.jsx actually
                // does for the callers that exist today: nothing on this surface
                // supplies a server-verified admin flag, so the panel's `isAdmin`
                // prop is always undefined and its decision reduces to
                // NODE_ENV !== 'production'. Gating the row on the same single
                // condition keeps the row and the panel in agreement instead of
                // branching on a `state.isAdmin` key no caller sets.
                //
                // If a server-verified admin flag ever lands, wire it BOTH here
                // (via the getMenuConfig state object in sandbox.js) and into the
                // <GodModePanel isAdmin={...}> prop — changing only one side
                // re-creates the dead-end row this replaced. The panel's own check
                // stays as defence in depth: hiding a menu row is not a security
                // boundary.
                ...(process.env.NODE_ENV !== 'production'
                    ? [
                        createMenuItem.action('God Mode', handlers.onGodMode, MenuIcons.zap),
                    ] : []),
                createMenuItem.action('Pro Import', handlers.onProImport, MenuIcons.upload),
                createMenuItem.action('Custom Spot', handlers.onCustomSpot, MenuIcons.sliders),
                createMenuItem.action('Quick Drill', handlers.onDrill, MenuIcons.timer),
                createMenuItem.toggle('Equity Heatmap', state.showHeatmap, handlers.onToggleHeatmap, 'Overlay board equity on the felt', MenuIcons.heatmap),
                createMenuItem.toggle('Node Locks', state.showNodeLocks, handlers.onToggleNodeLocks, 'Lock villain frequencies to exploit them', MenuIcons.lock),
                createMenuItem.toggle('Sound', state.soundEnabled, handlers.onToggleSound, 'Card, chip and coach audio', MenuIcons.sound),
            ],
            bottomLinks: [
                { id: 'tutorial', label: 'Play Tutorial', icon: MenuIcons.help, onClick: handlers.onPlayTutorial, action: true },
                { label: 'Leak Finder', href: '/hub/personal-assistant/leaks', icon: MenuIcons.flame },
                { label: 'PA Hub', href: '/hub/personal-assistant', icon: MenuIcons.brain },
                { label: 'Settings', href: '/hub/settings?section=account', icon: MenuIcons.settings },
                { label: 'Help', href: '/hub/help', icon: MenuIcons.help },
                { label: 'World Hub', href: '/hub', icon: MenuIcons.home }
            ]
        };
    },

    // ── Personal Assistant hub ────────────────────────────────────────────────
    'personal-assistant': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Coach Tools'),
            createMenuItem.grid([
                { label: 'Scenario Archive', href: '/hub/personal-assistant/sandbox', icon: MenuIcons.target },
                { label: 'Leak Finder', href: '/hub/personal-assistant/leaks', icon: MenuIcons.flame },
                { label: 'Training', href: '/hub/training', icon: MenuIcons.training },
                { label: 'Preflop Charts', href: '/hub/preflop-charts', icon: MenuIcons.grid },
                { label: 'Session History', href: '/hub/session-history', icon: MenuIcons.clock },
                { label: 'Bankroll', href: '/hub/bankroll-manager', icon: MenuIcons.wallet },
            ]),

            createMenuItem.section('Coaching & Tools'),
            createMenuItem.navigation('Coaching Plan', '/hub/personal-assistant/leaks?tab=coaching', MenuIcons.chat),
            createMenuItem.navigation('Odds Calculator', '/hub/poker-tools', MenuIcons.calculator),
            createMenuItem.navigation('Video Library', '/hub/video-library', MenuIcons.video),

            createMenuItem.section('Progress'),
            createMenuItem.navigation('My Progress', '/hub/training/progress', MenuIcons.chart),
            createMenuItem.navigation('Leaderboard', '/hub/training/leaderboard', MenuIcons.trophy),
            createMenuItem.navigation('World Hub', '/hub', MenuIcons.home)
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help },
            { label: 'Settings', href: '/hub/settings?section=account', icon: MenuIcons.settings }
        ]
    }),

    // ── Leak Finder ───────────────────────────────────────────────────────────
    // Single-page surface: the "Views" entries switch tab / scroll to a section
    // rather than navigating, so they are actions driven by handlers the page
    // supplies. EVERY row below has a real producer in leaks.js — rows whose
    // handler is missing are omitted entirely rather than rendered dead.
    'leaks': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Views'),
            ...(handlers?.onViewOverview
                ? [createMenuItem.action('Overview', handlers.onViewOverview, MenuIcons.gauge)]
                : []),
            ...(handlers?.onViewLeaks
                ? [createMenuItem.action(
                    state?.leakCount ? `Detected Leaks (${state.leakCount})` : 'Detected Leaks',
                    handlers.onViewLeaks, MenuIcons.flame,
                )]
                : []),
            ...(handlers?.onViewAnalytics
                ? [createMenuItem.action('Insights & Analytics', handlers.onViewAnalytics, MenuIcons.chart)]
                : []),

            createMenuItem.section('Actions'),
            ...(handlers?.onRescan
                ? [createMenuItem.action(
                    state?.isDetecting ? 'Detection Running…' : 'Re-run Detection',
                    handlers.onRescan, MenuIcons.refresh,
                )]
                : []),
            ...(handlers?.onPracticeWorst
                ? [createMenuItem.action('Practice Worst Leak', handlers.onPracticeWorst, MenuIcons.target)]
                : []),

            ...(handlers?.onToggleResolved
                ? [
                    createMenuItem.section('Filters'),
                    createMenuItem.toggle('Show Resolved', !!state?.showResolved, handlers.onToggleResolved,
                        'Include leaks you have already fixed', MenuIcons.checklist),
                ]
                : []),

            createMenuItem.section('Navigation'),
            createMenuItem.navigation('Scenario Archive', '/hub/personal-assistant/sandbox', MenuIcons.target),
            createMenuItem.navigation('PA Hub', '/hub/personal-assistant', MenuIcons.brain),
            createMenuItem.navigation('Session History', '/hub/session-history', MenuIcons.clock),
            createMenuItem.navigation('World Hub', '/hub', MenuIcons.home)
        ],
        bottomLinks: [
            { label: 'Settings', href: '/hub/settings?section=account', icon: MenuIcons.settings },
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'preflop-charts': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Training Modes'),
            createMenuItem.navigation('Speed Drill', '/hub/preflop-charts?mode=speed-drill'),
            createMenuItem.navigation('Pressure Cooker', '/hub/preflop-charts?mode=pressure-cooker'),
            createMenuItem.navigation('Pattern Recognition', '/hub/preflop-charts?mode=pattern'),
            createMenuItem.navigation('Mixed Strategy', '/hub/preflop-charts?mode=mixed'),
            createMenuItem.divider(),
            createMenuItem.section('Progress'),
            createMenuItem.navigation('Leaderboard', '/hub/preflop-charts/leaderboard'),
            createMenuItem.navigation('My Stats', '/hub/preflop-charts/stats'),
            createMenuItem.navigation('Achievements', '/hub/preflop-charts/achievements'),
            createMenuItem.divider(),
            createMenuItem.section('Preferences'),
            createMenuItem.toggle('Sound Effects', state.soundEffects !== false, handlers.setSoundEffects),
            createMenuItem.toggle('Keyboard Shortcuts', state.keyboardShortcuts !== false, handlers.setKeyboardShortcuts),
            createMenuItem.toggle('Show Timer', state.showTimer !== false, handlers.setShowTimer),
            createMenuItem.toggle('Visual Hints', state.visualHints || false, handlers.setVisualHints),
            createMenuItem.divider(),
            createMenuItem.navigation('How to Play', '/hub/preflop-charts/tutorial'),
            createMenuItem.navigation('GTO Training', '/hub/training')
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'avatars': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Avatar Options'),
            // 'Create New' pointed at the identical href — one row, not two.
            createMenuItem.navigation('My Avatars', '/hub/avatars', MenuIcons.users),
            createMenuItem.divider(),
            createMenuItem.section('Quick Navigation'),
            createMenuItem.navigation('Profile', '/hub/profile', MenuIcons.users),
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'profile': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Profile'),
            createMenuItem.navigation('View Profile', '/hub/profile'),
            createMenuItem.navigation('Edit Profile', '/hub/profile-edit'),
            createMenuItem.navigation('My Avatars', '/hub/avatars'),
            createMenuItem.divider(),
            createMenuItem.section('Activity'),
            createMenuItem.navigation('My Posts', '/hub/social-media'),
            createMenuItem.navigation('My Friends', '/hub/friends'),
            createMenuItem.navigation('Notifications', '/hub/notifications'),
            createMenuItem.navigation('Odds Calculator', '/hub/poker-tools'),
            createMenuItem.navigation('Personal Assistant', '/hub/personal-assistant'),
            createMenuItem.divider(),
            createMenuItem.section('Work'),
            createMenuItem.navigation('Work Schedule & Dealer Downs', '/hub/toke-tracker', MenuIcons.schedule),
            createMenuItem.navigation('Link to a Venue', '/hub/my-venues', MenuIcons.mapPin),
            createMenuItem.divider(),
            { type: 'action', id: 'invite-friends', label: 'Invite Friends', openInviteModal: true, closeOnClick: false, icon: MenuIcons.userPlus },
            createMenuItem.navigation('Install App', '/hub/install', MenuIcons.install)
        ],
        bottomLinks: [
            { label: 'Settings', href: '/hub/settings?section=account', icon: MenuIcons.settings }
        ]
    }),

    // NOTE (menu audit): no page in the known codebase requests the 'social'
    // worldKey via getMenuConfig(). Left in place — unreferenced-by-the-known-pages,
    // needs a human to confirm before removal.
    'social': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Social Hub'),
            createMenuItem.navigation('Feed', '/hub/social-media', MenuIcons.message),
            createMenuItem.navigation('Friends', '/hub/friends', MenuIcons.users),
            createMenuItem.navigation('Messenger', '/hub/messenger', MenuIcons.chat),
            createMenuItem.navigation('Reels', '/hub/reels?category=for-you', MenuIcons.video),
            createMenuItem.divider(),
            createMenuItem.section('Content'),
            createMenuItem.navigation('News', '/hub/news', MenuIcons.news),
            createMenuItem.navigation('Lives', '/hub/lives', MenuIcons.video),
            createMenuItem.navigation('Video Library', '/hub/video-library', MenuIcons.video),
            createMenuItem.navigation('Odds Calculator', '/hub/poker-tools', MenuIcons.calculator),
            createMenuItem.divider(),
            createMenuItem.section('Club Pages'),
            // When a club page exists, 'My Club Page' already resolves to the
            // club-pages view — a second identical row was pure duplication.
            createMenuItem.navigation(
                state.clubPageCreated ? 'My Club Page' : 'Add Club Page',
                state.clubPageCreated ? '/hub/social-media?view=club-pages' : '/hub/social-media?createPage=true',
                MenuIcons.grid
            ),
            ...(state.clubPageCreated
                ? []
                : [createMenuItem.navigation('Browse Club Pages', '/hub/social-media?view=club-pages', MenuIcons.grid)]),
            createMenuItem.divider(),
            { type: 'action', id: 'invite-friends', label: 'Invite Friends', openInviteModal: true, closeOnClick: false, icon: MenuIcons.userPlus },
            createMenuItem.navigation('Install App', '/hub/install', MenuIcons.install)
        ],
        bottomLinks: [
            { label: 'Settings', href: '/hub/settings?section=account', icon: MenuIcons.settings }
        ]
    }),

    'notifications': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Notifications'),
            createMenuItem.navigation('All', '/hub/notifications'),
            createMenuItem.navigation('Mentions', '/hub/notifications?filter=mentions'),
            createMenuItem.navigation('Friend Requests', '/hub/notifications?filter=friends'),
            createMenuItem.divider(),
            createMenuItem.section('Preferences'),
            // Master push switch. The page writes it across every category column in
            // user_notification_preferences, which pages/api/notifications/send.js reads
            // to filter recipients — so turning it off genuinely stops delivery.
            // Per-category control lives in Settings (linked below).
            createMenuItem.toggle(
                'Push Notifications',
                state.pushEnabled !== false,
                handlers.setPushEnabled,
                'Turns off every push category. Fine-tune them in Settings.'
            )
            // 'Email Notifications' removed: nothing in this codebase sends
            // preference-gated email, so the toggle could only ever store a value that
            // no sender consulted. Re-add it together with a real email fan-out that
            // reads user_notification_preferences.
        ],
        bottomLinks: [
            { label: 'Settings', href: '/hub/settings?section=account', icon: MenuIcons.settings }
        ]
    }),

    'tournaments': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Tournaments'),
            createMenuItem.navigation('Daily Freerolls', '/freerolls'),
            createMenuItem.navigation('Daily Tournaments', '/hub/daily-tournaments'),
            createMenuItem.navigation('Events Calendar', '/hub/events-calendar'),
            createMenuItem.navigation('Leaderboards', '/hub/leaderboards'),
            createMenuItem.divider(),
            createMenuItem.section('Quick Links'),
            createMenuItem.navigation('Poker Near Me', '/hub/poker-near-me/lobby'),
            ...(WEEKLY_GAMES_EMAIL_ON ? [createMenuItem.navigation('Weekly Games', '/hub/weekly-games')] : []),
            createMenuItem.navigation('Home Games', '/hub/home-games'),
            createMenuItem.navigation('Promotions', '/hub/promotions')
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'leaderboards': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Leaderboards'),
            createMenuItem.navigation('All Time', '/hub/leaderboards?period=all'),
            createMenuItem.navigation('This Week', '/hub/leaderboards?period=week'),
            createMenuItem.navigation('This Month', '/hub/leaderboards?period=month'),
            createMenuItem.divider(),
            createMenuItem.section('Categories'),
            createMenuItem.navigation('Overall', '/hub/leaderboards?tab=overall'),
            createMenuItem.navigation('Check-Ins', '/hub/leaderboards?tab=checkins'),
            createMenuItem.navigation('Reviews', '/hub/leaderboards?tab=reviews'),
            createMenuItem.navigation('Activity', '/hub/leaderboards?tab=activity')
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'events': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Events'),
            createMenuItem.navigation('Calendar', '/hub/events-calendar'),
            createMenuItem.navigation('Upcoming', '/hub/events-calendar?view=upcoming'),
            createMenuItem.navigation('Past Events', '/hub/events-calendar?view=past'),
            createMenuItem.divider(),
            createMenuItem.section('Quick Links'),
            createMenuItem.navigation('Daily Tournaments', '/hub/daily-tournaments'),
            createMenuItem.navigation('Promotions', '/hub/promotions')
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'promotions': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Promotions'),
            createMenuItem.navigation('All Promotions', '/hub/promotions'),
            // Links straight to the VIP membership page; the old ?tab=vip
            // store link landed unfiltered.
            createMenuItem.navigation('VIP Offers', '/hub/vip-membership'),
            createMenuItem.divider(),
            createMenuItem.section('Quick Links'),
            createMenuItem.navigation('Diamond Store', '/hub/diamond-store'),
            createMenuItem.navigation('Events', '/hub/events-calendar')
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    'toke-tracker': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Toke Tracker'),
            createMenuItem.navigation('Dashboard', '/hub/toke-tracker', MenuIcons.home),
            createMenuItem.navigation('Shift Tracker', '/hub/toke-tracker/shift', MenuIcons.timer),
            createMenuItem.navigation('Analytics', '/hub/toke-tracker/analytics', MenuIcons.chart),
            createMenuItem.navigation('Dealer Vault', '/hub/toke-tracker/vault', MenuIcons.lock),
            createMenuItem.navigation('Tax Summary & Export', '/hub/toke-tracker/vault?tab=tax', MenuIcons.fileText),
            createMenuItem.navigation('Venue Intel', '/hub/toke-tracker/venues', MenuIcons.mapPin),
            createMenuItem.divider(),
            createMenuItem.section('Preferences'),
            createMenuItem.toggle(
                'Shift Notifications',
                state.shiftNotifications !== false,
                handlers.setShiftNotifications,
                'Get alerts when shifts start/end'
            ),
            createMenuItem.toggle(
                'Auto-Save Shifts',
                state.autoSaveShifts !== false,
                handlers.setAutoSaveShifts,
                'Automatically save shift data'
            ),
            createMenuItem.toggle(
                'Down Timer Alerts',
                state.downTimerAlerts !== false,
                handlers.setDownTimerAlerts,
                '35-min down timer notifications'
            ),
            createMenuItem.divider(),
            createMenuItem.section('Quick Links'),
            createMenuItem.navigation('Bankroll Manager', '/hub/bankroll-manager', MenuIcons.wallet),
            createMenuItem.navigation('Poker Near Me', '/hub/poker-near-me/lobby', MenuIcons.mapPin),
            createMenuItem.navigation('World Hub', '/hub', MenuIcons.home)
        ],
        bottomLinks: [
            { label: 'Help & Support', href: '/hub/help', icon: MenuIcons.help },
            { label: 'Settings', href: '/hub/settings?section=account', icon: MenuIcons.settings }
        ]
    }),



    'help': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Help Center'),
            createMenuItem.navigation('FAQ', '/hub/help#faq', MenuIcons.help),
            // '#contact' used to resolve to nothing: pages/hub/help.js declared no
            // id attributes at all, so this opened the FAQ at the top —
            // indistinguishable from the FAQ row above it. help.js now carries
            // id="contact" on the Quick Contact cards. Keep the two in step.
            createMenuItem.navigation('Contact Support', '/hub/help#contact', MenuIcons.chat),
            // 'Report Issue' removed: ReportBugWidget is rendered inline in
            // every drawer, so the row was a duplicate path to the same flow.
            createMenuItem.divider(),
            createMenuItem.section('Quick Links'),
            createMenuItem.navigation('Home', '/hub', MenuIcons.home)
        ],
        bottomLinks: []
    }),

    'article': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Article'),
            createMenuItem.navigation('Back to News', '/hub/news'),
            createMenuItem.divider(),
            createMenuItem.section('Quick Links'),
            createMenuItem.navigation('Social Hub', '/hub/social-media'),
            createMenuItem.navigation('Home', '/hub')
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    }),

    // NOTE (menu audit): no Next.js page in the known codebase requests the
    // 'club-arena' worldKey via getMenuConfig() — but Club Arena is a separate SPA
    // served statically from public/hub/club-arena via a rewrite, and may consume
    // this config itself. Left in place — unreferenced-by-the-known-pages, needs a
    // human to confirm before removal.
    'club-arena': (user, state, handlers) => ({
        menuItems: [
            // Club Arena is a getServerSideProps SPA: EVERY href below needs a
            // full document load, not a client-side Next.js transition.
            createMenuItem.section('Club Navigation'),
            createMenuItem.navigation('Poker Arena Lobby', '/hub/club-arena', MenuIcons.grid, null, null, { hardNav: true }),
            createMenuItem.navigation('Find Clubs', '/hub/club-arena#find', MenuIcons.users, null, null, { hardNav: true }),
            createMenuItem.navigation('Create Club', '/hub/club-arena#create', MenuIcons.userPlus, null, null, { hardNav: true }),
            createMenuItem.divider(),
            createMenuItem.section('Game Modes'),
            createMenuItem.navigation('Cash Games', '/hub/club-arena?mode=cash', MenuIcons.spade, null, null, { hardNav: true }),
            createMenuItem.navigation('Tournaments', '/hub/club-arena?mode=tournament', MenuIcons.trophy, null, null, { hardNav: true }),
            createMenuItem.navigation('Sit & Go', '/hub/club-arena?mode=sng', MenuIcons.timer, null, null, { hardNav: true }),
            createMenuItem.navigation('Spin-It', '/hub/club-arena?mode=spin', MenuIcons.refresh, null, null, { hardNav: true }),
            createMenuItem.divider(),
            createMenuItem.section('Club Features'),
            createMenuItem.navigation('Messages', '/hub/club-arena/messages'),
            createMenuItem.navigation('Players', '/hub/club-arena/players'),
            createMenuItem.navigation('Cashier', '/hub/club-arena/cashier'),
            createMenuItem.navigation('Invite Friends', '/hub/poker-arena', MenuIcons.userPlus),
            createMenuItem.navigation('Leaderboard', '/hub/club-arena/leaderboard'),
            // Route names below must match the club-arena SPA's own router.
            // 'hand-history' is singular there — '/hand-histories' was a dead link.
            createMenuItem.navigation('Hand Histories', '/hub/club-arena/hand-history'),
            // The SPA has no '/player-stats' route; '/player-sessions' is the closest
            // real one (per-player session results), so this points there instead.
            createMenuItem.navigation('Player Stats', '/hub/club-arena/player-sessions'),
            createMenuItem.divider(),
            // Show Midway Union application option if:
            // - User is a club owner (state.isClubOwner)
            // - Their active club is NOT already in a union (state.clubInUnion === false)
            // - unionApplicationStatus === 'approved' short-circuits the whole block:
            //   it previously rendered an empty 'Midway Union' section header with no
            //   items under it.
            ...(state.isClubOwner && state.clubInUnion === false && state.unionApplicationStatus !== 'approved' ? [
                createMenuItem.section('Midway Union'),
                ...(state.unionApplicationStatus === 'pending' ? [
                    createMenuItem.action(
                        'Union Application Pending',
                        handlers.onViewApplicationStatus,
                        MenuIcons.clock, false, true
                    ),
                ] : state.unionApplicationStatus === 'approved' ? [] : [
                    createMenuItem.action(
                        'Apply to Midway Union',
                        handlers.onApplyToUnion,
                        MenuIcons.award, true, true
                    ),
                ]),
                createMenuItem.divider(),
            ] : []),
            createMenuItem.section('Preferences'),
            createMenuItem.toggle(
                'Sound Effects',
                state.soundEffects !== false,
                handlers.setSoundEffects
            ),
            createMenuItem.toggle(
                'Notifications',
                state.notifications !== false,
                handlers.setNotifications
            ),
            createMenuItem.toggle(
                'Auto-Rebuy',
                state.autoRebuy || false,
                handlers.setAutoRebuy
            ),
            createMenuItem.toggle(
                'Show Table Previews',
                state.tablePreview !== false,
                handlers.setTablePreview,
                'See table cards before joining'
            ),
            createMenuItem.toggle(
                'Compact View',
                state.compactView || false,
                handlers.setCompactView
            ),
            createMenuItem.divider(),
        ],
        bottomLinks: [
            { label: 'Help & Rules', href: '/hub/help', icon: MenuIcons.help },
            { label: 'Home', href: '/hub', icon: MenuIcons.home }
        ]
    }),

    // NOTE (menu audit): no page in the known codebase requests the 'lives'
    // worldKey via getMenuConfig(). Left in place — unreferenced-by-the-known-pages,
    // needs a human to confirm before removal.
    'lives': (user, state, handlers) => ({
        menuItems: [
            createMenuItem.section('Live Streams'),
            createMenuItem.navigation('Live Now', '/hub/lives'),
            createMenuItem.navigation('Upcoming', '/hub/lives?filter=upcoming'),
            createMenuItem.navigation('Past Streams', '/hub/lives?filter=past'),
            createMenuItem.divider(),
            createMenuItem.section('Quick Links'),
            createMenuItem.navigation('Reels', '/hub/reels?category=for-you'),
            createMenuItem.navigation('Social Hub', '/hub/social-media')
        ],
        bottomLinks: [
            { label: 'Help', href: '/hub/help', icon: MenuIcons.help }
        ]
    })
};

// Identity-based de-duplication. Never match on user-facing copy — it breaks
// the moment a label is reworded or localized.
const hasItemWithId = (list, id) => (list || []).some((i) => i?.id === id);

const worldPrimaryDeck = (world, existingItems = []) => {
    if (!world) return [];
    const existingLinks = new Map();
    (existingItems || []).forEach((item) => {
        if (item?.type === 'navigation' && item.href) existingLinks.set(item.href, item);
        if (item?.type === 'grid') {
            (item.items || []).forEach((entry) => {
                if (entry?.href) existingLinks.set(entry.href, entry);
            });
        }
    });
    return [
        createMenuItem.section(`${world.label} Command Deck`),
        createMenuItem.grid(
            world.primaryItems.map((item) => ({
                ...item,
                ...existingLinks.get(item.href),
                label: item.label,
                description: item.description,
                icon: MenuIcons[item.icon] || MenuIcons.grid,
                hardNav: item.hardNav || existingLinks.get(item.href)?.hardNav,
            })),
            2,
            { worldPrimary: true }
        ),
        createMenuItem.divider(),
    ];
};

const removePrimaryDuplicates = (items, world) => {
    if (!world) return items;
    const primaryHrefs = new Set(world.primaryItems.map((item) => item.href));
    return (items || []).flatMap((item) => {
        if (item?.type === 'navigation' && primaryHrefs.has(item.href)) return [];
        if (item?.type === 'grid') {
            const filtered = (item.items || []).filter((entry) => !primaryHrefs.has(entry?.href));
            return filtered.length ? [{ ...item, items: filtered }] : [];
        }
        return [item];
    });
};

/**
 * Add the canonical six-command world deck to an already configured drawer.
 *
 * A number of legacy pages still request a broad menu key such as `hub-home`
 * while supplying valuable page-owned actions and live state. Decorating the
 * resolved result at render time keeps those contracts intact without allowing
 * the legacy key to replace the active world's primary navigation.
 */
export function applyWorldMenuDeck(config = {}, worldOrPath) {
    const world = typeof worldOrPath === 'string'
        ? resolveWorldMenu(worldOrPath)
        : worldOrPath;
    if (!world) return config;

    const configuredItems = config.menuItems || [];
    const deckLabel = `${world.label} Command Deck`;
    const alreadyDecorated = configuredItems.some(
        (item) => item?.type === 'section' && item.label === deckLabel
    );
    if (alreadyDecorated) {
        return {
            ...config,
            bottomLinks: config.bottomLinks || [],
            world,
        };
    }

    return {
        ...config,
        menuItems: [
            ...worldPrimaryDeck(world, configuredItems),
            ...removePrimaryDuplicates(configuredItems, world),
        ],
        bottomLinks: config.bottomLinks || [],
        world,
    };
}

/**
 * Helper to get menu config for a specific world.
 * An unknown worldKey falls back to the universal hub menu rather than
 * returning an empty drawer (the "never a blank screen" rule).
 */
export function getMenuConfig(worldKey, user, state = {}, handlers = {}) {
    const config = MENU_CONFIGS[worldKey] || MENU_CONFIGS['hub-home'];
    if (!MENU_CONFIGS[worldKey] && process.env.NODE_ENV !== 'production') {
        console.warn(`No menu config found for world: ${worldKey} - falling back to hub-home`);
    }
    const result = config(user, state, handlers) || {};
    const world = getWorldMenuByKey(worldKey);
    const decoratedResult = applyWorldMenuDeck(result, world);
    const menuItems = decoratedResult.menuItems || [];
    let bottomLinks = result.bottomLinks || [];

    // Inject "Invite Friends" into bottomLinks for logged-in users, unless the
    // config already surfaces it somewhere.
    if (user) {
        const alreadyHasReferral =
            hasItemWithId(menuItems, 'invite-friends') ||
            hasItemWithId(bottomLinks, 'invite-friends') ||
            menuItems.some((i) => i?.openInviteModal) ||
            bottomLinks.some((l) => l?.openInviteModal);
        if (!alreadyHasReferral) {
            const referralItem = {
                id: 'invite-friends',
                label: 'Invite Friends',
                action: true,
                openInviteModal: true,
                icon: MenuIcons.userPlus,
            };
            // Place it above Settings when present; otherwise append.
            const settingsIdx = bottomLinks.findIndex((l) => l?.label === 'Settings');
            bottomLinks = settingsIdx >= 0
                ? [...bottomLinks.slice(0, settingsIdx), referralItem, ...bottomLinks.slice(settingsIdx)]
                : [...bottomLinks, referralItem];
        }
    }

    return { ...decoratedResult, menuItems, bottomLinks, world };
}

export function getMenuConfigForPath(path, user, state = {}, handlers = {}) {
    const world = resolveWorldMenu(path);
    if (!world) {
        const clean = String(path || '').split(/[?#]/, 1)[0].replace(/\/+$/, '');
        if (
            clean === '/hub/magazine' ||
            clean.startsWith('/hub/magazine/') ||
            clean === '/hub/wire' ||
            clean.startsWith('/hub/wire/')
        ) {
            return getMenuConfig('news', user, state, handlers);
        }
        return getMenuConfig('hub-home', user, state, handlers);
    }
    return getMenuConfig(world.menuKey, user, state, handlers);
}
