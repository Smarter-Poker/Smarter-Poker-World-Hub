import { useState, useEffect, useRef, useCallback } from 'react';
import { SoundEngine } from '../../audio/SoundEngine';

const durationMs = 3200;
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const source = () =>
    window.matchMedia?.('(orientation: portrait)').matches ? '/intro/vortex-tall.mp4' : '/intro/vortex-wide.mp4';

// When an opening last finished in this document. The first-sign-in gate reads
// it so the World Hub's opening and the welcome gift's never both play for one
// sign-in (src/lib/firstSignInOpening.mjs). Memory only: a new document starts at 0.
let openingFinishedAt = 0;
export const lastOpeningFinishedAt = () => openingFinishedAt;

// Above the site header (10050 with its menu open) and every banner, dock and
// prompt. At 10000 the header stayed on top of the opening.
export const OPENING_Z_INDEX = 2147483000;

interface CinematicIntroProps {
    onComplete: () => void;
    duration?: number;
    managePlayback?: boolean;
    signInAudio?: HTMLAudioElement | null;
}

// Both cuts have no audio stream. The existing sound engine owns the login track.
export function CinematicIntro({
    onComplete,
    duration = durationMs,
    managePlayback = true,
    signInAudio,
}: CinematicIntroProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const complete = useRef(onComplete);
    complete.current = onComplete;
    useEffect(() => {
        const movie = videoRef.current;
        if (reduced()) {
            openingFinishedAt = Date.now();
            complete.current();
            return;
        }
        let done = false;
        let audio = signInAudio;
        const finish = () => {
            if (done) return;
            done = true;
            openingFinishedAt = Date.now();
            window.clearTimeout?.(deadline);
            cancelAnimationFrame(frame);
            movie?.pause();
            if (managePlayback) audio?.pause();
            complete.current();
        };
        // Login must complete even when the browser suspends media or denies playback.
        let frame = 0;
        const deadline = window.setTimeout?.(finish, duration);
        let impacted = false;
        const tick = () => {
            if (done) return;
            const elapsed = performance.now() - start;
            if (elapsed >= duration) {
                finish();
                return;
            }
            if (!impacted && elapsed >= 800) {
                impacted = true;
                try {
                    navigator.vibrate?.(150);
                } catch {
                    /* optional haptics */
                }
            }
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        const start = performance.now();
        const sync = () => {
            if (done || !movie) return;
            const seconds =
                audio && !audio.paused && !audio.ended && audio.currentTime > 0
                    ? audio.currentTime
                    : (performance.now() - start) / 1000;
            if (seconds >= durationMs / 1000) {
                finish();
                return;
            }
            if (Math.abs(movie.currentTime - seconds) > 0.09) movie.currentTime = seconds;
        };
        movie?.addEventListener('ended', finish);
        movie?.addEventListener('error', finish);
        movie?.addEventListener('loadedmetadata', sync);
        try {
            if (managePlayback) audio = SoundEngine.play('cinematicIntro');
        } catch {
            /* muted playback remains available */
        }
        try {
            if (movie) {
                movie.muted = true;
                movie.src = source();
                movie.play().catch(finish);
            }
        } catch {
            finish();
        }
        return () => {
            done = true;
            window.clearTimeout?.(deadline);
            cancelAnimationFrame(frame);
            movie?.removeEventListener('ended', finish);
            movie?.removeEventListener('error', finish);
            movie?.removeEventListener('loadedmetadata', sync);
            movie?.pause();
            if (managePlayback) audio?.pause();
        };
    }, [managePlayback, duration, signInAudio]);
    return (
        <div
            aria-hidden="true"
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: OPENING_Z_INDEX,
                background: '#020306',
                display: 'grid',
                placeItems: 'center',
            }}
        >
            <strong style={{ color: 'white', fontSize: 'clamp(22px,6vw,76px)', fontFamily: 'Arial, Helvetica, sans-serif' }}>SMARTER.POKER</strong>
            <video
                ref={videoRef}
                muted
                playsInline
                disablePictureInPicture
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}
            />
        </div>
    );
}

// Start effects before the first authentication await, while the sign-in gesture is active.
// The existing auth operation runs alongside the animation and keeps its document redirect.
export function useSignInOpening() {
    const [visible, setVisible] = useState(false);
    const audio = useRef<HTMLAudioElement | null>(null);
    const pending = useRef<Promise<void> | null>(null);
    const resolve = useRef<(() => void) | null>(null);
    const finish = useCallback((completed = true) => {
        audio.current?.pause();
        audio.current = null;
        setVisible(false);
        try {
            if (completed) sessionStorage.setItem('signin_opening_played', 'true');
            else sessionStorage.removeItem('signin_opening_played');
        } catch {
            /* presentation must not prevent sign-in when storage is unavailable */
        }
        resolve.current?.();
        resolve.current = null;
        pending.current = null;
    }, []);
    const begin = useCallback(() => {
        if (pending.current) return pending.current;
        if (reduced()) {
            finish(true);
            return Promise.resolve();
        }
        try {
            sessionStorage.removeItem('signin_opening_played');
        } catch {
            /* optional presentation state */
        }
        pending.current = new Promise<void>((done) => {
            resolve.current = done;
        });
        try {
            if (typeof navigator.vibrate === 'function') navigator.vibrate([30, 80, 30, 80, 30, 80, 200]);
        } catch (error) {
            console.warn('[CinematicIntro] Haptics unavailable:', error);
        }
        try {
            audio.current = SoundEngine.play('cinematicIntro');
        } catch (error) {
            console.warn('[CinematicIntro] Audio unavailable:', error);
        }
        setVisible(true);
        return pending.current;
    }, [finish]);
    useEffect(
        () => () => {
            audio.current?.pause();
            resolve.current?.();
        },
        [],
    );
    // The intro track is not fetched on page load (SoundEngine preload: false).
    // The first touch, focus or key on the sign-in page means a sign-in gesture
    // is close, so fetch it then and the opening plays from cache.
    useEffect(() => {
        if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined;
        const events = ['pointerdown', 'focusin', 'keydown'];
        let preload: HTMLVideoElement | undefined;
        const warm = () => {
            events.forEach((name) => document.removeEventListener(name, warm, true));
            if (reduced()) return;
            preload = document.createElement('video');
            preload.muted = true;
            preload.preload = 'auto';
            preload.src = source();
            try {
                SoundEngine.warm('cinematicIntro');
            } catch {
                /* optional warm-up */
            }
        };
        events.forEach((name) => document.addEventListener(name, warm, true));
        return () => {
            events.forEach((name) => document.removeEventListener(name, warm, true));
            preload?.removeAttribute('src');
        };
    }, []);
    return {
        beginOpening: begin,
        cancelOpening: () => finish(false),
        OpeningComponent: visible ? (
            <CinematicIntro managePlayback={false} signInAudio={audio.current} onComplete={() => finish(true)} />
        ) : null,
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// HOOK TO MANAGE INTRO STATE
// Pass enabled=false to completely skip the intro (no sounds, no visuals)
// ─────────────────────────────────────────────────────────────────────────────
export function useCinematicIntro(enabled: boolean = true) {
    const [showIntro, setShowIntro] = useState(enabled);
    const [introComplete, setIntroComplete] = useState(!enabled);

    const handleIntroComplete = () => {
        setShowIntro(false);
        setIntroComplete(true);
    };

    // If disabled, return null component and completed state
    if (!enabled) {
        return {
            showIntro: false,
            introComplete: true,
            handleIntroComplete,
            CinematicIntroComponent: null,
        };
    }

    return {
        showIntro,
        introComplete,
        handleIntroComplete,
        CinematicIntroComponent: showIntro ? <CinematicIntro onComplete={handleIntroComplete} /> : null,
    };
}

export default CinematicIntro;
