import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

/**
 * Non-suspending, error-tolerant Three.js texture loader with bounded retry,
 * optional fallback URL, and deterministic GPU disposal on cancel/replace.
 *
 * Why this exists (client_crash_log #3579, alert 455590, 2026-12-11):
 *   @react-three/fiber's `useLoader(THREE.TextureLoader, url)` throws a
 *   rejected Suspense promise (`Error: Could not load <url>: undefined`) out
 *   of <Suspense> into <HubErrorBoundary name="3D Canvas Engine"> whenever an
 *   HTMLImageElement fires `onerror` (transient abort, offline blip, CDN error),
 *   permanently poisoning suspend-react's cache for that URL and crashing the
 *   3D canvas. Using TextureLoader's callback API inside an effect never throws
 *   into React error boundaries and cleans up GPU resources cleanly.
 *
 * @param {string | null | undefined} url
 * @param {{
 *   colorSpace?: THREE.ColorSpace,
 *   configure?: (texture: THREE.Texture) => void,
 *   fallbackUrl?: string,
 *   maxRetries?: number,
 *   retryDelayMs?: number,
 *   createLoader?: () => Pick<THREE.TextureLoader, 'load'>,
 *   scheduleTimer?: (fn: () => void, ms: number) => any,
 *   clearTimer?: (id: any) => void,
 *   onState?: (state: { texture: THREE.Texture | null, status: 'idle' | 'loading' | 'loaded' | 'error' }) => void,
 *   onWarn?: (message: string, error?: unknown) => void,
 * }} [options]
 */
export function loadSafeTexture(url, options = {}) {
    const {
        colorSpace = THREE.SRGBColorSpace,
        configure,
        fallbackUrl,
        maxRetries = 2,
        retryDelayMs = 400,
        createLoader = () => new THREE.TextureLoader(),
        scheduleTimer = (fn, ms) => setTimeout(fn, ms),
        clearTimer = (id) => clearTimeout(id),
        onState = () => {},
        onWarn = (msg, err) => console.warn(msg, err),
    } = options;

    let cancelled = false;
    let retryTimer = null;
    let ownedTexture = null;
    let pendingTexture = null;

    const disposeSafe = (tex) => {
        if (!tex || typeof tex.dispose !== 'function') return;
        try { tex.dispose(); } catch { /* already disposed */ }
    };

    const publish = (texture, status) => {
        if (cancelled) return;
        onState({ texture, status });
    };

    if (!url) {
        publish(null, 'idle');
        return {
            cancel() {
                cancelled = true;
            },
        };
    }

    const startAttempt = (currentUrl, attempt) => {
        if (cancelled) return;
        publish(null, 'loading');

        let loader;
        try {
            loader = createLoader();
        } catch (err) {
            onWarn(`[safeTexture] loader init failed for ${currentUrl}`, err);
            publish(null, 'error');
            return;
        }

        let attemptTexture = null;
        let settled = false;

        const handleFailure = (err) => {
            if (settled) return;
            settled = true;
            if (attemptTexture && attemptTexture !== ownedTexture) {
                disposeSafe(attemptTexture);
            }
            if (pendingTexture === attemptTexture) pendingTexture = null;
            if (cancelled) return;

            if (attempt < maxRetries) {
                const delay = retryDelayMs * (2 ** attempt);
                retryTimer = scheduleTimer(() => {
                    retryTimer = null;
                    startAttempt(currentUrl, attempt + 1);
                }, delay);
                return;
            }

            if (fallbackUrl && currentUrl !== fallbackUrl) {
                startAttempt(fallbackUrl, 0);
                return;
            }

            onWarn(`[safeTexture] failed to load texture ${currentUrl} after ${attempt + 1} attempt(s)`, err);
            publish(null, 'error');
        };

        try {
            attemptTexture = loader.load(
                currentUrl,
                (loadedTex) => {
                    if (settled) {
                        if (loadedTex && loadedTex !== ownedTexture) disposeSafe(loadedTex);
                        return;
                    }
                    settled = true;
                    if (pendingTexture === attemptTexture) pendingTexture = null;
                    if (cancelled) {
                        disposeSafe(loadedTex);
                        return;
                    }
                    try {
                        if (loadedTex && colorSpace !== undefined) {
                            loadedTex.colorSpace = colorSpace;
                        }
                        if (loadedTex && typeof configure === 'function') {
                            configure(loadedTex);
                        }
                        if (loadedTex) {
                            loadedTex.needsUpdate = true;
                        }
                    } catch (cfgErr) {
                        onWarn(`[safeTexture] texture configure failed for ${currentUrl}`, cfgErr);
                    }
                    if (ownedTexture && ownedTexture !== loadedTex) {
                        disposeSafe(ownedTexture);
                    }
                    ownedTexture = loadedTex;
                    publish(loadedTex, 'loaded');
                },
                undefined,
                (err) => {
                    handleFailure(err);
                }
            );
            if (!settled) {
                pendingTexture = attemptTexture;
            }
        } catch (syncErr) {
            handleFailure(syncErr);
        }
    };

    startAttempt(url, 0);

    return {
        cancel() {
            if (cancelled) return;
            cancelled = true;
            if (retryTimer !== null) {
                clearTimer(retryTimer);
                retryTimer = null;
            }
            if (pendingTexture && pendingTexture !== ownedTexture) {
                disposeSafe(pendingTexture);
            }
            pendingTexture = null;
            if (ownedTexture) {
                disposeSafe(ownedTexture);
                ownedTexture = null;
            }
        },
    };
}

/**
 * React hook wrapper around `loadSafeTexture`.
 *
 * @param {string | null | undefined} url
 * @param {{
 *   colorSpace?: THREE.ColorSpace,
 *   configure?: (texture: THREE.Texture) => void,
 *   fallbackUrl?: string,
 *   maxRetries?: number,
 *   retryDelayMs?: number,
 * }} [options]
 * @returns {{ texture: THREE.Texture | null, status: 'idle' | 'loading' | 'loaded' | 'error' }}
 */
export function useSafeTexture(url, options = {}) {
    const {
        colorSpace = THREE.SRGBColorSpace,
        configure,
        fallbackUrl,
        maxRetries = 2,
        retryDelayMs = 400,
    } = options;

    const configureRef = useRef(configure);
    configureRef.current = configure;

    const [state, setState] = useState(
        /** @type {{ texture: THREE.Texture | null, status: 'idle' | 'loading' | 'loaded' | 'error' }} */ (
            { texture: null, status: url ? 'loading' : 'idle' }
        )
    );

    useEffect(() => {
        if (!url) {
            setState({ texture: null, status: 'idle' });
            return undefined;
        }
        const handle = loadSafeTexture(url, {
            colorSpace,
            configure: (tex) => configureRef.current?.(tex),
            fallbackUrl,
            maxRetries,
            retryDelayMs,
            onState: (next) => setState(next),
        });
        return () => {
            handle.cancel();
            setState((prev) => (prev.texture ? { texture: null, status: 'idle' } : prev));
        };
    }, [url, fallbackUrl, colorSpace, maxRetries, retryDelayMs]);

    return state;
}
