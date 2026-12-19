import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import styles from './TriviaConsole.module.css';
import useTriviaPreferenceRuntime from '../../../hooks/useTriviaPreferenceRuntime';
import { initTriviaRumTelemetry } from '../../../lib/trivia/triviaRumTelemetry.mjs';
import { useAvatar } from '../../../contexts/AvatarContext';

const SeatTicketCountdownPill = dynamic(
    () => import('../SeatTicketCountdownPill'),
    { ssr: false },
);
const TriviaUpcomingCountdownBanner = dynamic(
    () => import('../TriviaUpcomingCountdownBanner'),
    { ssr: false },
);

function resolveTriviaRumSurface(pathname, modeQuery) {
    const clean = typeof pathname === 'string' ? pathname.trim() : '';
    if (!clean) return 'trivia';
    if (clean === '/hub/trivia') return 'lobby';
    if (clean === '/hub/trivia/[mode]') {
        const mode = Array.isArray(modeQuery) ? modeQuery[0] : modeQuery;
        return typeof mode === 'string' && mode.trim() ? mode.trim().toLowerCase() : 'mode';
    }
    const stripped = clean.replace(/^\/hub\/trivia\//, '').replace(/[^a-z0-9_-]+/gi, '_');
    return stripped || 'trivia';
}

const ZONES = Object.freeze({
    eyebrow: { x: 100, y: 128, width: 540, height: 34 },
    title: { x: 100, y: 166, width: 540, height: 86 },
    titleBesidePill: { x: 100, y: 166, width: 470, height: 86 },
    subtitle: { x: 102, y: 262, width: 540, height: 42 },
    pill: { x: 673, y: 190, width: 197, height: 54 },
    secondary: { x: 100, y: 46, width: 381, height: 129 },
    primary: { x: 520, y: 46, width: 381, height: 129 },
});

// #SMARTERDESIGN canonical inks only (never yellow, gold, amber, purple, violet, lavender, pink, or magenta).
const INKS = Object.freeze(['silver', 'white', 'blue', 'green', 'red', 'muted']);
const TONE_INK = Object.freeze({ danger: 'red', positive: 'green', accent: 'blue' });

function normalizeInk(ink, fallback) {
    if (ink && INKS.includes(ink)) return ink;
    // Map any legacy warm/gold ink requests safely onto #SMARTERDESIGN ice blue.
    if (ink === 'gold' || ink === 'amber' || ink === 'yellow' || ink === 'warning') return 'blue';
    return fallback;
}

function resolveInk(action, fallback) {
    if (action?.ink) return normalizeInk(action.ink, fallback);
    if (action?.tone && TONE_INK[action.tone]) return TONE_INK[action.tone];
    if (action?.tone === 'gold' || action?.tone === 'warning') return 'blue';
    return fallback;
}

/**
 * Paired footer action button rendered with #SMARTERDESIGN steel/cobalt controls.
 * Primary actions receive cobalt chrome; secondary actions receive steel chrome.
 */
export function TriviaPlateButton({ label, zone, className = '', children, tone, ink, borderTone, ...buttonProps }) {
    const text = String(label ?? children ?? '');
    const isPrimary = zone === ZONES.primary;
    const resolved = resolveInk({ tone, ink }, isPrimary ? 'white' : 'silver');
    const borderClass = borderTone === 'green'
        ? styles.plateBorderGreen
        : borderTone === 'red'
            ? styles.plateBorderRed
            : '';
    return (
        <button
            type="button"
            className={`sd-button ${isPrimary && !borderClass ? `sd-primary ${styles.platePrimary} ` : ''}${styles.plate} ${borderClass} ${className}`.trim()}
            data-ink={resolved}
            data-border-tone={borderTone || undefined}
            {...buttonProps}
        >
            <span className={styles.plateWell}>
                <span className={`${styles.plateText} ${styles[`ink_${resolved}`]}`}>{text}</span>
            </span>
        </button>
    );
}

/**
 * Single-action / inline control rendered with #SMARTERDESIGN steel chrome and >= 44px touch target.
 */
export function TriviaGlassAction({ label, children, className = '', tone, ink, ...buttonProps }) {
    const text = String(label ?? children ?? '');
    const resolved = resolveInk({ tone, ink }, 'white');
    return (
        <button
            type="button"
            className={`sd-button ${styles.word} ${styles[`ink_${resolved}`]} ${className}`.trim()}
            data-ink={resolved}
            {...buttonProps}
        >
            {text}
        </button>
    );
}

/**
 * Variable-height Trivia surface on the canonical #SMARTERDESIGN steel-rimmed
 * ink-navy console system (styles/smarterdesign.css).
 *
 * Footer contract: two actions render as a paired steel/cobalt action bar;
 * a single action renders as a centered control in the body; no actions renders
 * no footer bar.
 */
export default function TriviaConsole({
    as: Tag = 'section',
    eyebrow,
    title,
    titleAs: TitleTag = 'h2',
    titleId,
    subtitle,
    pill,
    pillInk = 'blue',
    onPillClick,
    onClose,
    closeLabel = 'Close And Return To Trivia Lobby',
    headerAction,
    children,
    primaryAction,
    secondaryAction,
    inlineFoot = false,
    hideSeatTicketPill = false,
    tournamentsEnabled = true,
    className = '',
    ...rest
}) {
    const router = useRouter();
    const { user: avatarUser } = useAvatar();
    useTriviaPreferenceRuntime();

    const rumSurface = resolveTriviaRumSurface(router?.pathname, router?.query?.mode);
    useEffect(() => initTriviaRumTelemetry(rumSurface), [rumSurface]);

    const pathname = router?.pathname || '';
    const isDedicatedTournamentSlotRoute = pathname === '/hub/trivia' || pathname === '/hub/trivia/tournaments';
    const isActivePlayHeader = typeof onClose === 'function' || String(pill || '').trim().toLowerCase() === 'live';
    const showConsoleSeatTicket = Boolean(
        avatarUser?.id
        && !hideSeatTicketPill
        && !isDedicatedTournamentSlotRoute
        && !isActivePlayHeader
    );
    const showConsoleUpcomingCountdown = Boolean(
        !hideSeatTicketPill
        && !isDedicatedTournamentSlotRoute
        && !isActivePlayHeader
    );

    const hasPlates = Boolean(primaryAction && secondaryAction);
    const soleAction = hasPlates ? null : (primaryAction || secondaryAction || null);
    const hasBody = (children !== undefined && children !== null && children !== false) || Boolean(soleAction);
    const pillTone = normalizeInk(pillInk, 'blue');
    const hasHead = Boolean(eyebrow || title || subtitle || pill || headerAction || onClose);

    return (
        <Tag
            className={`smarterdesign sd-panel ${styles.console} ${hasPlates ? styles.withPlates : ''} ${className}`.trim()}
            data-surface="smarterdesign"
            data-foot={hasPlates ? 'plates' : 'foot'}
            {...rest}
        >
            {hasHead ? (
                <header className={styles.head}>
                    <div className={styles.headCopy}>
                        {eyebrow ? <span className={styles.eyebrow}>{eyebrow}</span> : null}
                        {title ? (
                            <TitleTag id={titleId} className={styles.title}>
                                {title}
                            </TitleTag>
                        ) : null}
                        {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
                    </div>
                    {pill || headerAction || onClose ? (
                        <div className={styles.headRight}>
                            {typeof onClose === 'function' ? (
                                <button
                                    type="button"
                                    className={styles.closeButton}
                                    onClick={onClose}
                                    aria-label={closeLabel}
                                    title={closeLabel}
                                >
                                    <span aria-hidden="true">×</span>
                                </button>
                            ) : null}
                            {pill || headerAction ? (
                                <div className={styles.headActions}>
                                    {pill ? (
                                        typeof onPillClick === 'function' ? (
                                            <button
                                                type="button"
                                                className={`${styles.pill} ${styles.pillButton} ${styles[`ink_${pillTone}`]}`}
                                                onClick={onPillClick}
                                            >
                                                {pill}
                                            </button>
                                        ) : (
                                            <span className={`${styles.pill} ${styles[`ink_${pillTone}`]}`}>
                                                {pill}
                                            </span>
                                        )
                                    ) : null}
                                    {headerAction || null}
                                </div>
                            ) : null}
                        </div>
                    ) : null}
                </header>
            ) : null}
            {hasBody ? (
                <div className={styles.body}>
                    {showConsoleUpcomingCountdown ? (
                        <TriviaUpcomingCountdownBanner signedIn={Boolean(avatarUser?.id)} enabled={tournamentsEnabled} />
                    ) : null}
                    {showConsoleSeatTicket ? (
                        <SeatTicketCountdownPill signedIn={true} enabled={tournamentsEnabled} tournamentsEnabled={tournamentsEnabled} />
                    ) : null}
                    {children}
                    {soleAction ? (
                        <div className={styles.glassActions}>
                            <TriviaGlassAction {...soleAction} />
                        </div>
                    ) : null}
                </div>
            ) : null}
            {hasPlates ? (
                <div className={`${styles.foot} ${inlineFoot ? styles.footInline : ''}`.trim()}>
                    <TriviaPlateButton zone={ZONES.secondary} {...secondaryAction} />
                    <TriviaPlateButton zone={ZONES.primary} {...primaryAction} />
                </div>
            ) : null}
        </Tag>
    );
}

export { ZONES as TRIVIA_CONSOLE_ZONES, INKS as TRIVIA_CONSOLE_INKS };
