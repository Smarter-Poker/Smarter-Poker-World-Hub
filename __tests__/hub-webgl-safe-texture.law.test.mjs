/**
 * A FAILED WEBGL TEXTURE FETCH MUST NEVER CRASH THE 3D CANVAS ENGINE (2026-12-12)
 *
 * Root cause (client_crash_log #3579, alert 455590, 2026-12-11):
 *   PR #3817 added ArenaPortalFrame in src/world/carousel/OrbCore.tsx using
 *   @react-three/fiber's suspending `useLoader(THREE.TextureLoader, imageUrl)`
 *   to share `/cards/poker-arena.webp?v=approved-v5-20261201` across landing
 *   cards. When HTMLImageElement fires `onerror` (transient abort, offline
 *   blip, or CDN hiccup), `useLoader` rejects its Suspense resource with
 *   `Error: Could not load /cards/poker-arena.webp?v=approved-v5-20261201: undefined`,
 *   permanently poisons suspend-react's cache for that URL, throws out of
 *   <Suspense> into <HubErrorBoundary name="3D Canvas Engine">, tears down the
 *   3D canvas, and records an app crash in client_crash_log.
 *   ProfileOrb.tsx carried the exact same `useLoader(TextureLoader, ...)` risk.
 *
 * Hardening law:
 *   1. No component under src/world/ or src/components/ may call suspending
 *      `useLoader` with `TextureLoader` or `useTexture` from @react-three/drei.
 *   2. Every WebGL texture consumer (ArenaPortalFrame, OrbCore, ProfileOrb)
 *      must load via the non-suspending, retrying, error-tolerant, GPU-disposing
 *      safeTexture loader (`loadSafeTexture` / `useSafeTexture`).
 *   3. Transient `onError(undefined)` retries with bounded backoff and recovers;
 *      persistent failure degrades gracefully without throwing and disposes
 *      failed GPU textures; fallbackUrl is tried when supplied; unmount cancels
 *      in-flight retries and disposes loaded textures.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CODE_EXT = /\.(js|jsx|ts|tsx|mjs|cjs)$/;

function walkFiles(dir) {
    const out = [];
    for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        const st = statSync(full);
        if (st.isDirectory()) out.push(...walkFiles(full));
        else if (CODE_EXT.test(entry)) out.push(full);
    }
    return out;
}

function stripComments(src) {
    return src
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

test('LAW: no component in src/world or src/components uses suspending useLoader(TextureLoader) or useTexture', () => {
    const roots = [join(ROOT, 'src', 'world'), join(ROOT, 'src', 'components')];
    const violations = [];
    for (const base of roots) {
        for (const file of walkFiles(base)) {
            const raw = readFileSync(file, 'utf8');
            const code = stripComments(raw);
            const rel = file.slice(ROOT.length);
            if (/\buseLoader\s*\(\s*(?:THREE\.)?TextureLoader\b/.test(code)) {
                violations.push(`${rel}: suspending useLoader(TextureLoader, ...)`);
            }
            if (/\buseTexture\s*\(/.test(code)) {
                violations.push(`${rel}: suspending useTexture(...)`);
            }
        }
    }
    assert.deepEqual(
        violations,
        [],
        `Suspending WebGL texture loaders crash HubErrorBoundary on image load error:\n${violations.join('\n')}`
    );
});

test('LAW: ArenaPortalFrame, OrbCore, and ProfileOrb wire useSafeTexture with graceful fallback', () => {
    const orbCore = stripComments(readFileSync(join(ROOT, 'src', 'world', 'carousel', 'OrbCore.tsx'), 'utf8'));
    const profileOrb = stripComments(readFileSync(join(ROOT, 'src', 'world', 'ProfileOrb.tsx'), 'utf8'));

    assert.match(orbCore, /\buseSafeTexture\b/, 'OrbCore.tsx must use useSafeTexture');
    assert.doesNotMatch(orbCore, /\buseLoader\b/, 'OrbCore.tsx must not import or call useLoader');
    assert.match(orbCore, /if\s*\(\s*!texture\s*\)\s*return\s+null\s*;/, 'ArenaPortalFrame must degrade cleanly to null when frame texture is unavailable');

    assert.match(profileOrb, /\buseSafeTexture\b/, 'ProfileOrb.tsx must use useSafeTexture');
    assert.doesNotMatch(profileOrb, /\buseLoader\b/, 'ProfileOrb.tsx must not import or call useLoader');
    assert.match(profileOrb, /fallbackUrl\s*:\s*['"]\/default-avatar\.png['"]/, 'ProfileOrb must fall back to /default-avatar.png before solid disc fallback');
});

test('loadSafeTexture: reproduces client_crash_log #3579 error (onError(undefined)), retries, and recovers without throwing', async () => {
    const { loadSafeTexture } = await import('../src/world/safeTexture.js');

    const calls = [];
    const disposed = [];
    const timers = [];
    const events = [];

    const makeFakeTexture = (id) => ({
        id,
        colorSpace: null,
        needsUpdate: false,
        dispose() { disposed.push(id); },
    });

    const createLoader = () => ({
        load(url, onLoad, _onProgress, onError) {
            const attempt = calls.length + 1;
            const tex = makeFakeTexture(`tex-${attempt}`);
            calls.push({ url, attempt });
            if (attempt <= 2) {
                // Exact crash #3579 failure mode: HTMLImageElement error passes undefined
                queueMicrotask(() => onError?.(undefined));
            } else {
                queueMicrotask(() => onLoad?.(tex));
            }
            return tex;
        },
    });

    const configured = [];
    const handle = loadSafeTexture('/cards/poker-arena.webp?v=approved-v5-20261201', {
        maxRetries: 2,
        retryDelayMs: 50,
        colorSpace: 'srgb',
        configure: (tex) => configured.push(tex.id),
        createLoader,
        scheduleTimer: (fn, ms) => {
            const entry = { fn, ms, cleared: false };
            timers.push(entry);
            return entry;
        },
        clearTimer: (entry) => { if (entry) entry.cleared = true; },
        onState: (state) => events.push(state),
        onWarn: () => {},
    });

    await new Promise((r) => setImmediate(r));
    assert.equal(calls.length, 1);
    assert.deepEqual(disposed, ['tex-1'], 'failed attempt 1 texture must be disposed');
    assert.equal(timers.length, 1);
    assert.equal(timers[0].ms, 50, 'first retry uses retryDelayMs');

    // Fire first retry -> fails again -> schedules exponential backoff retry (100ms)
    timers[0].fn();
    await new Promise((r) => setImmediate(r));
    assert.equal(calls.length, 2);
    assert.deepEqual(disposed, ['tex-1', 'tex-2'], 'failed attempt 2 texture must be disposed');
    assert.equal(timers.length, 2);
    assert.equal(timers[1].ms, 100, 'second retry doubles delay');

    // Fire second retry -> succeeds
    timers[1].fn();
    await new Promise((r) => setImmediate(r));
    assert.equal(calls.length, 3);
    assert.deepEqual(configured, ['tex-3']);
    const loaded = events.at(-1);
    assert.equal(loaded.status, 'loaded');
    assert.equal(loaded.texture.id, 'tex-3');
    assert.equal(loaded.texture.colorSpace, 'srgb');
    assert.equal(loaded.texture.needsUpdate, true);

    // Unmount disposes the loaded GPU texture cleanly
    handle.cancel();
    assert.deepEqual(disposed, ['tex-1', 'tex-2', 'tex-3']);
});

test('loadSafeTexture: persistent failure degrades to error state with null texture, tries fallbackUrl, never throws', async () => {
    const { loadSafeTexture } = await import('../src/world/safeTexture.js');

    const requestedUrls = [];
    const disposed = [];
    const timers = [];
    const states = [];
    const warnings = [];

    const createLoader = () => ({
        load(url, _onLoad, _onProgress, onError) {
            requestedUrls.push(url);
            const tex = { id: `${url}#${requestedUrls.length}`, dispose() { disposed.push(this.id); } };
            queueMicrotask(() => onError?.(undefined));
            return tex;
        },
    });

    const handle = loadSafeTexture('https://example.invalid/avatar.png', {
        fallbackUrl: '/default-avatar.png',
        maxRetries: 1,
        retryDelayMs: 25,
        createLoader,
        scheduleTimer: (fn, ms) => { const e = { fn, ms }; timers.push(e); return e; },
        clearTimer: () => {},
        onState: (s) => states.push(s),
        onWarn: (msg) => warnings.push(msg),
    });

    // Primary attempt 1 -> retry 1 -> fallback attempt 1 -> fallback retry 1 -> error
    for (let i = 0; i < 6; i++) {
        await new Promise((r) => setImmediate(r));
        if (timers[i]) timers[i].fn();
    }
    await new Promise((r) => setImmediate(r));

    assert.deepEqual(requestedUrls, [
        'https://example.invalid/avatar.png',
        'https://example.invalid/avatar.png',
        '/default-avatar.png',
        '/default-avatar.png',
    ]);
    assert.equal(disposed.length, 4, 'every failed texture is disposed');
    assert.equal(states.at(-1).status, 'error');
    assert.equal(states.at(-1).texture, null);
    assert.equal(warnings.length, 1, 'logs one bounded warning on terminal failure');
    handle.cancel();
});

test('loadSafeTexture: cancellation during in-flight load disposes late-arriving texture and cancels pending retry', async () => {
    const { loadSafeTexture } = await import('../src/world/safeTexture.js');

    let resolveLateLoad = null;
    const disposed = [];
    const states = [];
    let cleared = false;

    const createLoader = () => ({
        load(_url, onLoad) {
            const tex = { id: 'late-tex', dispose() { disposed.push(this.id); } };
            resolveLateLoad = () => onLoad?.(tex);
            return tex;
        },
    });

    const handle = loadSafeTexture('/cards/poker-arena.webp?v=approved-v5-20261201', {
        createLoader,
        scheduleTimer: () => 't1',
        clearTimer: () => { cleared = true; },
        onState: (s) => states.push(s),
        onWarn: () => {},
    });

    // Unmount before image finishes loading
    handle.cancel();
    // Image finishes after unmount
    resolveLateLoad();

    assert.equal(disposed.includes('late-tex'), true, 'late-arriving texture after unmount must be disposed immediately');
    assert.equal(states.some((s) => s.status === 'loaded'), false, 'cancelled load must never publish loaded state');
    assert.equal(cleared, false, 'no timer was pending');
});

test('loadSafeTexture: synchronous throw from TextureLoader.load is caught and degrades safely', async () => {
    const { loadSafeTexture } = await import('../src/world/safeTexture.js');

    const states = [];
    const handle = loadSafeTexture('/cards/poker-arena.webp', {
        maxRetries: 0,
        createLoader: () => ({
            load() { throw new Error('Simulated synchronous loader error'); },
        }),
        onState: (s) => states.push(s),
        onWarn: () => {},
    });

    assert.equal(states.at(-1).status, 'error');
    assert.equal(states.at(-1).texture, null);
    handle.cancel();
});
