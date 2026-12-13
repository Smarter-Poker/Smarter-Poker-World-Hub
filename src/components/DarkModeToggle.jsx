/**
 * DARK MODE TOGGLE — Premium animated toggle switch
 */

import { useTheme } from '../providers/ThemeProvider';

export function DarkModeToggle({ size = 'medium' }) {
    const { isDark, mode, setTheme } = useTheme();
    const activeMode = mode === 'light' || mode === 'auto' ? mode : 'dark';
    const minH = size === 'small' ? 36 : size === 'large' ? 48 : 44;

    return (
        <div
            role="group"
            aria-label="Appearance Mode"
            data-settings-theme-toggle=""
            style={{
                display: 'inline-grid',
                gridTemplateColumns: 'repeat(3, minmax(64px, 1fr))',
                gap: 6,
                padding: 4,
                borderRadius: 10,
                border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #b4c7da',
                background: isDark ? 'rgba(4, 13, 24, 0.78)' : '#e7eff7',
            }}
        >
            {[
                { id: 'dark', label: 'Dark' },
                { id: 'light', label: 'Light' },
                { id: 'auto', label: 'Auto' },
            ].map((opt) => {
                const active = activeMode === opt.id;
                return (
                    <button
                        key={opt.id}
                        type="button"
                        data-settings-theme-option={opt.id}
                        aria-pressed={active}
                        onClick={() => setTheme(opt.id)}
                        style={{
                            minHeight: minH,
                            padding: '0 12px',
                            borderRadius: 8,
                            border: active ? '1px solid #1054AE' : '1px solid transparent',
                            background: active ? '#1054AE' : 'transparent',
                            color: active ? '#FFFFFF' : (isDark ? '#DCE7F3' : '#0B1C2E'),
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: 'pointer',
                            touchAction: 'manipulation',
                            transition: 'background 0.16s ease, color 0.16s ease',
                        }}
                    >
                        {opt.label}
                    </button>
                );
            })}
        </div>
    );
}

// Simple text-based toggle for compact spaces
export function DarkModeButton() {
    const { isDark, toggleTheme, theme } = useTheme();

    return (
        <button
            onClick={toggleTheme}
            style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '10px 16px',
                borderRadius: 8,
                border: `1px solid ${theme.border}`,
                background: theme.card,
                color: theme.text,
                cursor: 'pointer',
                fontSize: 14,
                fontWeight: 500,
                transition: 'all 0.2s ease',
            }}
        >
            <span style={{ fontSize: 18 }}>{isDark ? '☀️' : '🌙'}</span>
            {isDark ? 'Light Mode' : 'Dark Mode'}
        </button>
    );
}
