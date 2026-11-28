import { useEffect, useId, useRef } from 'react';
import TriviaConsole from './TriviaConsole';
import styles from './TriviaConsoleDialog.module.css';

const FOCUSABLE = [
    'button:not([disabled])',
    '[href]',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Accessible modal rendered on the approved variable-height console master. */
export default function TriviaConsoleDialog({
    open,
    onClose,
    eyebrow,
    title,
    subtitle,
    pill,
    pillInk = 'blue',
    children,
    primaryAction,
    secondaryAction,
    inlineFoot = false,
    closeOnBackdrop = true,
}) {
    const generatedId = useId();
    const titleId = `trivia-console-dialog-${generatedId.replace(/:/g, '')}`;
    const dialogRef = useRef(null);
    const returnFocusRef = useRef(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        if (!open) return undefined;
        returnFocusRef.current = document.activeElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const dialog = dialogRef.current;
        const focusables = () => Array.from(dialog?.querySelectorAll(FOCUSABLE) || []);
        const rafId = window.requestAnimationFrame(() => {
            const nodes = focusables();
            (nodes[nodes.length - 1] || dialog)?.focus();
        });

        const onKeyDown = event => {
            if (event.key === 'Escape') {
                event.preventDefault();
                onCloseRef.current?.();
                return;
            }
            if (event.key !== 'Tab') return;
            const nodes = focusables();
            if (nodes.length === 0) {
                event.preventDefault();
                dialog?.focus();
                return;
            }
            const first = nodes[0];
            const last = nodes[nodes.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => {
            window.cancelAnimationFrame(rafId);
            document.removeEventListener('keydown', onKeyDown);
            document.body.style.overflow = previousOverflow;
            returnFocusRef.current?.focus?.();
        };
    }, [open]);

    if (!open) return null;

    return (
        <div
            className={styles.backdrop}
            onPointerDown={event => {
                if (closeOnBackdrop && event.target === event.currentTarget) onClose?.();
            }}
        >
            <div
                ref={dialogRef}
                className={styles.dialog}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
            >
                <TriviaConsole
                    eyebrow={eyebrow}
                    title={title}
                    titleId={titleId}
                    subtitle={subtitle}
                    pill={pill}
                    pillInk={pillInk}
                    primaryAction={primaryAction}
                    secondaryAction={secondaryAction}
                    inlineFoot={inlineFoot}
                >
                    {children}
                </TriviaConsole>
            </div>
        </div>
    );
}
