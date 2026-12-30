/**
 * Privacy-safe, SSG-safe hardware/WebGL/display fingerprint hash (Phase 4 anti-abuse).
 *
 * Produces a deterministic 64-char lowercase hex SHA-256 hash (`hw_fp`) from stable
 * device hardware signals so Incognito sessions, cookie clears, and browser switches
 * on the same physical device produce a consistent claim key without storing raw PII.
 *
 * Strictly zero module-scope browser API access (SSG-safe).
 */

const HW_FP_HEX_RE = /^[0-9a-f]{64}$/;

export function isValidHardwareFingerprintHash(value) {
    return typeof value === 'string' && HW_FP_HEX_RE.test(value);
}

export function normalizeHardwareSignalString(signals = {}) {
    if (!signals || typeof signals !== 'object') return '';
    const fields = [
        ['sw', signals.screenWidth],
        ['sh', signals.screenHeight],
        ['cd', signals.colorDepth],
        ['dpr', signals.devicePixelRatio],
        ['hc', signals.hardwareConcurrency],
        ['dm', signals.deviceMemory],
        ['tz', signals.timezone],
        ['pl', signals.platform],
        ['wv', signals.webglVendor],
        ['wr', signals.webglRenderer],
    ];
    const parts = [];
    for (const [k, raw] of fields) {
        if (raw === null || raw === undefined || raw === '') continue;
        const val = String(raw).trim().toLowerCase().slice(0, 120);
        if (val) parts.push(`${k}=${val}`);
    }
    return parts.join('|');
}

export function collectHardwareSignals() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
        return {};
    }
    const signals = {};
    try {
        if (window.screen) {
            // Normalize portrait/landscape orientation so rotating a phone keeps one hash.
            const w = Number(window.screen.width) || 0;
            const h = Number(window.screen.height) || 0;
            if (w > 0 && h > 0) {
                signals.screenWidth = Math.min(w, h);
                signals.screenHeight = Math.max(w, h);
            }
            if (Number.isFinite(window.screen.colorDepth)) {
                signals.colorDepth = window.screen.colorDepth;
            }
        }
        if (Number.isFinite(window.devicePixelRatio)) {
            signals.devicePixelRatio = Math.round(window.devicePixelRatio * 100) / 100;
        }
        if (Number.isFinite(navigator.hardwareConcurrency)) {
            signals.hardwareConcurrency = navigator.hardwareConcurrency;
        }
        if (Number.isFinite(navigator.deviceMemory)) {
            signals.deviceMemory = navigator.deviceMemory;
        }
        if (typeof navigator.platform === 'string' && navigator.platform) {
            signals.platform = navigator.platform;
        }
        if (typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function') {
            signals.timezone = Intl.DateTimeFormat().resolvedOptions()?.timeZone || '';
        }
        if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
            const canvas = document.createElement('canvas');
            const gl = canvas?.getContext?.('webgl') || canvas?.getContext?.('experimental-webgl');
            if (gl && typeof gl.getExtension === 'function') {
                const dbg = gl.getExtension('WEBGL_debug_renderer_info');
                if (dbg) {
                    const vendor = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);
                    const renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
                    if (typeof vendor === 'string' && vendor) signals.webglVendor = vendor;
                    if (typeof renderer === 'string' && renderer) signals.webglRenderer = renderer;
                }
            }
        }
    } catch {
        // Non-blocking: return whatever stable signals were collected.
    }
    return signals;
}

export async function computeHardwareFingerprintHash(signals) {
    const serialized = normalizeHardwareSignalString(signals);
    if (!serialized) return null;
    const payload = `signup-hwfp:${serialized}`;
    try {
        if (typeof globalThis.crypto?.subtle?.digest === 'function' && typeof TextEncoder === 'function') {
            const bytes = new TextEncoder().encode(payload);
            const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
            const hex = Array.from(new Uint8Array(digest))
                .map((b) => b.toString(16).padStart(2, '0'))
                .join('');
            return isValidHardwareFingerprintHash(hex) ? hex : null;
        }
    } catch {
        return null;
    }
    return null;
}

export async function getHardwareFingerprintHash() {
    try {
        const signals = collectHardwareSignals();
        return await computeHardwareFingerprintHash(signals);
    } catch {
        return null;
    }
}
