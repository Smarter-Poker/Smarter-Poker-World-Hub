/**
 * THEME PROVIDER — Dark / Light / Auto Mode Support
 * Provides global theme context with cross-subdomain (.smarter.poker) sp_theme
 * cookie, localStorage, BroadcastChannel, and account appSettingsSync parity
 * with Club Commander. Defaults to Dark Mode when unset so existing pages keep
 * identical first paint until a user explicitly switches to Light or Auto.
 */

import { createContext, useContext, useState, useEffect } from 'react';
import { saveAppSetting } from '../lib/appSettingsSync';

const THEME_COOKIE_NAME = 'sp_theme';
const THEME_COOKIE_RESET_VALUE = 'reset';
const THEME_COOKIE_RESET_MAX_AGE = 86400;
const THEME_STORAGE_KEY = 'smarter-poker-theme';
const THEME_BROADCAST_CHANNEL = 'sp-commander-theme';

function readRawThemeCookie() {
    if (typeof document === 'undefined' || typeof document.cookie !== 'string') return null;
    const parts = document.cookie.split(';');
    let found = null;
    for (const rawPart of parts) {
        const idx = rawPart.indexOf('=');
        if (idx < 0) continue;
        const key = rawPart.slice(0, idx).trim();
        if (key === THEME_COOKIE_NAME) {
            let val = '';
            try {
                val = decodeURIComponent(rawPart.slice(idx + 1).trim()).toLowerCase();
            } catch {
                continue;
            }
            if (val === 'light' || val === 'dark' || val === 'auto' || val === THEME_COOKIE_RESET_VALUE) {
                found = val;
                if (val !== THEME_COOKIE_RESET_VALUE) return val;
            }
        }
    }
    return found;
}

function writeThemeCookie(mode) {
    if (typeof document === 'undefined') return;
    if (mode !== 'light' && mode !== 'dark' && mode !== 'auto' && mode !== THEME_COOKIE_RESET_VALUE) return;
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    const isSmarterDomain = host === 'smarter.poker' || host.endsWith('.smarter.poker');
    const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const isReset = mode === THEME_COOKIE_RESET_VALUE;
    const attrs = [
        `${THEME_COOKIE_NAME}=${encodeURIComponent(mode)}`,
        'Path=/',
        `Max-Age=${isReset ? THEME_COOKIE_RESET_MAX_AGE : 31536000}`,
        'SameSite=Lax',
    ];
    if (isSmarterDomain) attrs.push('Domain=.smarter.poker');
    if (isHttps) attrs.push('Secure');
    try {
        if (isSmarterDomain) {
            const expireHost = [`${THEME_COOKIE_NAME}=`, 'Path=/', 'Max-Age=0', 'SameSite=Lax'];
            if (isHttps) expireHost.push('Secure');
            document.cookie = expireHost.join('; ');
        }
        document.cookie = attrs.join('; ');
    } catch { /* ignore */ }
}

function resolveModeToDark(mode) {
    if (mode === 'light') return false;
    if (mode === 'auto') {
        try {
            if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
                return !window.matchMedia('(prefers-color-scheme: light)').matches;
            }
        } catch { /* ignore */ }
        return true;
    }
    return true;
}

function readEffectivePreference() {
    const rawCookie = readRawThemeCookie();
    if (rawCookie === THEME_COOKIE_RESET_VALUE) {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.removeItem(THEME_STORAGE_KEY);
            }
        } catch { /* ignore */ }
        return 'dark';
    }
    if (rawCookie) {
        try {
            if (typeof localStorage !== 'undefined' && localStorage.getItem(THEME_STORAGE_KEY) !== rawCookie) {
                localStorage.setItem(THEME_STORAGE_KEY, rawCookie);
            }
        } catch { /* ignore */ }
        return rawCookie;
    }
    try {
        if (typeof localStorage !== 'undefined') {
            const saved = localStorage.getItem(THEME_STORAGE_KEY);
            if (saved === 'dark' || saved === 'light' || saved === 'auto') return saved;
        }
    } catch { /* ignore */ }
    return 'dark';
}

// Theme definitions
export const themes = {
    light: {
        name: 'light',
        bg: '#F0F2F5',
        card: '#FFFFFF',
        text: '#050505',
        textSec: '#65676B',
        border: '#DADDE1',
        blue: '#1877F2',
        blueHover: '#166FE5',
        green: '#42B72A',
        gold: '#FFD700',
        red: '#E41E3F',
        hoverBg: 'rgba(0,0,0,0.05)',
    },
    dark: {
        name: 'dark',
        bg: '#18191A',
        card: '#242526',
        text: '#E4E6EB',
        textSec: '#B0B3B8',
        border: '#3E4042',
        blue: '#2D88FF',
        blueHover: '#1877F2',
        green: '#31A24C',
        gold: '#FFD700',
        red: '#F02849',
        hoverBg: 'rgba(255,255,255,0.1)',
    },
};

const ThemeContext = createContext({
    theme: themes.dark,
    isDark: true,
    mode: 'dark',
    toggleTheme: () => { },
    setTheme: () => { },
});

export function ThemeProvider({ children }) {
    const [mode, setMode] = useState('dark');
    const [isDark, setIsDark] = useState(true);
    const [mounted, setMounted] = useState(false);

    // Load preference from shared sp_theme cookie or localStorage on mount
    useEffect(() => {
        setMounted(true);
        const initialMode = readEffectivePreference();
        setMode(initialMode);
        setIsDark(resolveModeToDark(initialMode));

        const syncFromExternal = () => {
            const latestMode = readEffectivePreference();
            setMode(latestMode);
            setIsDark(resolveModeToDark(latestMode));
        };
        const onStorage = (e) => {
            if (!e || e.key === null || e.key === THEME_STORAGE_KEY) syncFromExternal();
        };
        const onWindowFocus = () => syncFromExternal();
        window.addEventListener('storage', onStorage);
        window.addEventListener('focus', onWindowFocus);
        window.addEventListener('pageshow', onWindowFocus);

        let bc = null;
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                bc = new BroadcastChannel(THEME_BROADCAST_CHANNEL);
                bc.onmessage = () => syncFromExternal();
            }
        } catch { /* ignore */ }

        let mq = null;
        const onMedia = () => syncFromExternal();
        try {
            if (typeof window.matchMedia === 'function') {
                mq = window.matchMedia('(prefers-color-scheme: light)');
                if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onMedia);
                else if (typeof mq.addListener === 'function') mq.addListener(onMedia);
            }
        } catch { /* ignore */ }

        return () => {
            window.removeEventListener('storage', onStorage);
            window.removeEventListener('focus', onWindowFocus);
            window.removeEventListener('pageshow', onWindowFocus);
            try { bc?.close(); } catch { /* ignore */ }
            if (mq) {
                if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', onMedia);
                else if (typeof mq.removeListener === 'function') mq.removeListener(onMedia);
            }
        };
    }, []);

    // Save preference when it changes
    useEffect(() => {
        if (mounted) {
            // Apply CSS variables to document root
            const theme = isDark ? themes.dark : themes.light;
            const effective = isDark ? 'dark' : 'light';
            const root = document.documentElement;
            root.style.setProperty('--bg', theme.bg);
            root.style.setProperty('--card', theme.card);
            root.style.setProperty('--text', theme.text);
            root.style.setProperty('--text-sec', theme.textSec);
            root.style.setProperty('--border', theme.border);
            root.style.setProperty('--blue', theme.blue);
            root.style.setProperty('--hover-bg', theme.hoverBg);
            root.dataset.sdTheme = effective;
            root.dataset.sdThemeMode = mode;
            root.style.colorScheme = effective;
            try {
                const meta = document.querySelector('meta[name="theme-color"]');
                if (meta) meta.setAttribute('content', effective === 'light' ? '#E6EDF5' : '#0a0a15');
            } catch { /* ignore */ }

            // Add class to body for global styling
            document.body.classList.toggle('dark-mode', isDark);
        }
    }, [isDark, mode, mounted]);

    // Hydration and route changes only apply the saved/system theme. Persist
    // cross-device settings exclusively after an explicit user choice; writing
    // the initial value here caused every signed-in page mount to PATCH the
    // profile even when the user had not changed anything.
    const persistThemeChoice = (themeName) => {
        const raw = typeof themeName === 'string' ? themeName.trim().toLowerCase() : '';
        const nextTheme = raw === 'light' || raw === 'auto' ? raw : 'dark';
        setMode(nextTheme);
        setIsDark(resolveModeToDark(nextTheme));
        writeThemeCookie(nextTheme);
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                const bc = new BroadcastChannel(THEME_BROADCAST_CHANNEL);
                bc.postMessage({ type: 'theme-updated', mode: nextTheme, ts: Date.now() });
                bc.close();
            }
        } catch { /* ignore */ }
        saveAppSetting('theme', nextTheme, 'smarter-poker-theme');
    };

    const toggleTheme = () => persistThemeChoice(isDark ? 'light' : 'dark');
    const setTheme = themeName => persistThemeChoice(themeName);
    const resetTheme = () => {
        setMode('dark');
        setIsDark(true);
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.removeItem(THEME_STORAGE_KEY);
            }
        } catch { /* ignore */ }
        writeThemeCookie(THEME_COOKIE_RESET_VALUE);
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                const bc = new BroadcastChannel(THEME_BROADCAST_CHANNEL);
                bc.postMessage({ type: 'theme-updated', mode: null, reset: true, ts: Date.now() });
                bc.close();
            }
        } catch { /* ignore */ }
    };

    // Expose a lightweight window bridge so dynamically-loaded shell drawers
    // (e.g. HamburgerMenu) can read/set theme without adding a static module
    // edge into isolated surface dependency graphs (Training inventory).
    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        window.__spThemeBridge = {
            getState: () => ({ mode, isDark }),
            setTheme: (next) => persistThemeChoice(next),
            resetTheme,
        };
        try {
            window.dispatchEvent(new CustomEvent('sp-world-hub-theme-state', { detail: { mode, isDark } }));
        } catch { /* ignore */ }
        return undefined;
    }, [mode, isDark]);

    const value = {
        theme: isDark ? themes.dark : themes.light,
        isDark,
        mode,
        toggleTheme,
        setTheme,
        resetTheme,
    };

    // ONE TREE ON EVERY RENDER (2026-10-16). Always return the Provider directly
    // so server-rendered HTML paints immediately with zero layout remount.
    return (
        <ThemeContext.Provider value={value}>
            {children}
        </ThemeContext.Provider>
    );
}

// Hook to use theme in any component
export function useTheme() {
    const context = useContext(ThemeContext);
    if (!context) {
        throw new Error('useTheme must be used within a ThemeProvider');
    }
    return context;
}

// Quick-access hook that just returns the color object
export function useColors() {
    const { theme } = useTheme();
    return theme;
}
