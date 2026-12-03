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
    isRevealDialog = false,
}) {
    const generatedId = useId();
    const titleId = `trivia-console-dialog-${generatedId.replace(/:/g, '')}`;
    const backdropRef = useRef(null);
    const dialogRef = useRef(null);
    const returnFocusRef = useRef(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        if (!open) return undefined;
        returnFocusRef.current = document.activeElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const backdrop = backdropRef.current;
        const dialog = dialogRef.current;
        if (backdrop) backdrop.scrollTop = 0;
        if (dialog) dialog.scrollTop = 0;

        const focusables = () => Array.from(dialog?.querySelectorAll(FOCUSABLE) || []);
        const rafId = window.requestAnimationFrame(() => {
            if (backdrop) backdrop.scrollTop = 0;
            if (dialog) dialog.scrollTop = 0;
            // Keyboard contract: the last control (the primary action, such as
            // Close Help) takes focus on open, so Enter or Space acts on it at
            // once. preventScroll keeps the top of a tall modal in view: a plain
            // focus() scrolled the reveal popup past its verdict (#3388). Only a
            // dialog with no control falls back to focusing its own container.
            const nodes = focusables();
            (nodes[nodes.length - 1] || dialog)?.focus({ preventScroll: true });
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
                dialog?.focus({ preventScroll: true });
                return;
            }
            const first = nodes[0];
            const last = nodes[nodes.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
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
            ref={backdropRef}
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
                data-reveal-dialog={isRevealDialog ? 'true' : undefined}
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
