import { useEffect, useState } from 'react';
import {
    loadNightlySchedule,
    nightlyCountdownModel,
    nightlyServerOffsetMs,
    pickNextNightly,
} from '../lib/trivia/nightlyScheduleClient.mjs';

/**
 * The next Nightly Trivia event and its live countdown, from the one shared
 * schedule read. `enabled` lets a surface stay silent (and make no request)
 * until it is actually on screen. Returns { event, countdown } with both null
 * when no event is upcoming or the schedule could not be read.
 */
export default function useNextNightly({ enabled = true, fetchImpl, scope = 'anon' } = {}) {
    const [state, setState] = useState({ event: null, offsetMs: 0 });
    const [nowMs, setNowMs] = useState(() => Date.now());

    useEffect(() => {
        if (!enabled) return undefined;
        let active = true;
        loadNightlySchedule({ fetchImpl, scope }).then((result) => {
            if (!active || !result) return;
            setState({
                event: pickNextNightly(result.payload),
                offsetMs: nightlyServerOffsetMs(result.payload, result.receivedAtMs),
            });
            setNowMs(Date.now());
        });
        return () => { active = false; };
    }, [enabled, fetchImpl, scope]);

    const ticking = Boolean(enabled && state.event && state.event.state !== 'live');
    useEffect(() => {
        if (!ticking) return undefined;
        const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [ticking]);

    if (!enabled || !state.event) return { event: null, countdown: null };
    return { event: state.event, countdown: nightlyCountdownModel(state.event, nowMs + state.offsetMs) };
}
