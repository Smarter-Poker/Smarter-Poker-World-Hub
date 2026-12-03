/**
 * Desktop Speed-Play Keyboard Shortcuts Modal for Trivia Gameplay Surfaces.
 * Toggled by pressing '?' anywhere outside text inputs or dialogs.
 */
import { useEffect, useState } from 'react';
import TriviaConsoleDialog from './console/TriviaConsoleDialog';
import { TRIVIA_SHORTCUTS_EVENT } from '../../hooks/useTriviaKeyboardControls';

const SHORTCUT_ROWS = [
    { keys: '1 - 4 / A - D', label: 'Select Answer Option Instantly' },
    { keys: 'Enter / Space', label: 'Advance To Next Question Or Flip Card' },
    { keys: 'Left / Right', label: 'Previous Or Next Study Flashcard' },
    { keys: 'M', label: 'Toggle Sound Mute Instantly' },
    { keys: '?', label: 'Show Or Hide This Shortcut Guide' },
];

export default function TriviaKeyboardShortcutsModal() {
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const toggle = () => setOpen((prev) => !prev);
        window.addEventListener(TRIVIA_SHORTCUTS_EVENT, toggle);
        return () => window.removeEventListener(TRIVIA_SHORTCUTS_EVENT, toggle);
    }, []);

    // Allow '?' to toggle the shortcuts modal back closed while open
    // (resolveTriviaKeyAction ignores keydowns inside [role="dialog"]).
    useEffect(() => {
        if (!open || typeof window === 'undefined') return undefined;
        const onKeyDown = (event) => {
            if (event.metaKey || event.ctrlKey || event.altKey) return;
            if (event.key !== '?') return;
            const target = event.target;
            if (target && typeof target.closest === 'function' && target.closest('input, textarea, select, [contenteditable="true"]')) {
                return;
            }
            event.preventDefault();
            setOpen(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [open]);

    return (
        <TriviaConsoleDialog
            open={open}
            onClose={() => setOpen(false)}
            eyebrow="Desktop Speed Play"
            title="Trivia Keyboard Shortcuts"
            subtitle="Faster Answers Win Nightly Bracket Tie-Breakers"
            pill="Hotkeys"
            pillInk="blue"
            secondaryAction={{ label: 'Close', onClick: () => setOpen(false) }}
        >
            <ul
                className="tc-rows"
                aria-label="Trivia Keyboard Shortcuts"
                data-trivia-shortcuts-modal="true"
            >
                {SHORTCUT_ROWS.map((row) => (
                    <li key={row.keys} className="tc-row">
                        <span className="tc-row__label">{row.label}</span>
                        <kbd
                            className="tc-row__value tc-ink--blue"
                            style={{
                                padding: '2px 8px',
                                borderRadius: 6,
                                border: '1px solid #445e77',
                                background: '#050607',
                                fontSize: '0.82rem',
                                fontWeight: 700,
                            }}
                        >
                            {row.keys}
                        </kbd>
                    </li>
                ))}
            </ul>
        </TriviaConsoleDialog>
    );
}
