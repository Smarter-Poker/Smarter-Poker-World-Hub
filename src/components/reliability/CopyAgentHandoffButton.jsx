import React, { useEffect, useRef, useState } from 'react';
import { safeCopyToClipboard } from '../../lib/clipboard';

// Copies the handoff text and says what actually happened. getText is read at
// the moment of the tap, so the copy starts inside the user gesture that
// mobile Safari and in-app webviews require.
export default function CopyAgentHandoffButton({
    getText,
    style,
    statusStyle,
    label = 'Copy Agent Handoff',
    copiedLabel = 'Handoff Copied',
    testId = 'copy-agent-handoff',
}) {
    const [outcome, setOutcome] = useState(null);
    const timer = useRef(null);
    useEffect(() => () => clearTimeout(timer.current), []);

    const copy = async (event) => {
        event.stopPropagation();
        const copied = await safeCopyToClipboard(getText());
        setOutcome(copied ? 'copied' : 'failed');
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setOutcome(null), 4000);
    };

    return <>
        <button type="button" data-testid={testId} onClick={copy} style={style}>
            {outcome === 'copied' ? copiedLabel : label}
        </button>
        <span role="status" aria-live="polite" style={{ flexBasis: '100%', ...statusStyle, display: outcome === 'failed' ? 'block' : 'none' }}>
            {outcome === 'failed' ? 'Copy Failed. Select The Text And Copy It Manually.' : ''}
        </span>
    </>;
}

// Native mobile Share button (iOS AirDrop / iMessage / Slack / Notes to Mac).
// Capability is checked inside useEffect so SSR markup remains deterministic.
export function ShareHandoffButton({
    getText,
    title = 'Smarter.Poker Alert',
    style,
    label = 'Share',
    sharedLabel = 'Shared',
    testId = 'share-handoff',
}) {
    const [canShare, setCanShare] = useState(false);
    const [shared, setShared] = useState(false);
    const timer = useRef(null);

    useEffect(() => {
        setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
        return () => clearTimeout(timer.current);
    }, []);

    if (!canShare) return null;

    const share = async (event) => {
        event.stopPropagation();
        const payload = typeof getText === 'function' ? String(getText() || '') : '';
        if (!payload) return;
        try {
            await navigator.share({ title, text: payload });
            setShared(true);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setShared(false), 3000);
        } catch {
            /* user cancelled native share sheet */
        }
    };

    return (
        <button type="button" data-testid={testId} onClick={share} style={style}>
            {shared ? sharedLabel : label}
        </button>
    );
}
