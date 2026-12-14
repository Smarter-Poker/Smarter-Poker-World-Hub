/**
 * TRIVIA AUDIO ENGINE
 * All sounds synthesized via Web Audio API — zero MP3 files needed.
 * Mute state persisted to localStorage.
 */

let _ctx = null;
function getCtx() {
    if (typeof window === 'undefined') return null;
    if (!_ctx || _ctx.state === 'closed') {
        try { _ctx = new (window.AudioContext || window.webkitAudioContext)(); }
        catch { return null; }
    }
    if (_ctx.state === 'suspended') _ctx.resume().catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
    return _ctx;
}

/**
 * Silently unlocks Web Audio on the user's first pointer/key gesture (required
 * on iOS Safari so 5-second shot-clock heartbeats and fanfares never drop).
 */
export function unlockTriviaAudio() {
    if (typeof window === 'undefined') return false;
    const ctx = getCtx();
    if (!ctx) return false;
    try {
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }
        return true;
    } catch {
        return false;
    }
}

// ══ Mute Toggle ══
// Single source of truth for "is trivia audio on". Pages that keep their own
// sound flag should delegate here (isMuted/setMuted) rather than maintaining
// a parallel switch, otherwise muting in one mode leaves another mode loud.
export const MUTE_KEY = 'trivia_audio_muted';
export const SHOT_CLOCK_TICKS_KEY = 'trivia_shot_clock_ticks';
export const TRIVIA_SETTINGS_KEY = 'trivia_settings';
export const AUDIO_INTENSITY_GAINS = Object.freeze({
    low: 0.45,
    medium: 1.0,
    high: 1.35,
});

function normalizeIntensity(value) {
    return value === 'low' || value === 'medium' || value === 'high' ? value : 'medium';
}

let _cachedIntensity = null;

function readAudioIntensityFromStorage() {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return 'medium';
    try {
        const rawSettings = localStorage.getItem(TRIVIA_SETTINGS_KEY);
        if (rawSettings) {
            const parsed = JSON.parse(rawSettings);
            if (parsed && typeof parsed === 'object' && typeof parsed.intensity === 'string') {
                return normalizeIntensity(parsed.intensity);
            }
        }
        const rawPrefs = localStorage.getItem('sp-trivia-prefs');
        if (rawPrefs) {
            const parsedPrefs = JSON.parse(rawPrefs);
            if (parsedPrefs && typeof parsedPrefs === 'object' && typeof parsedPrefs.intensity === 'string') {
                return normalizeIntensity(parsedPrefs.intensity);
            }
        }
    } catch {
        // Ignore storage errors and fall back to default medium intensity.
    }
    return 'medium';
}

export function invalidateAudioIntensityCache() {
    _cachedIntensity = null;
}

export function getAudioIntensity() {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return 'medium';
    if (_cachedIntensity !== null) return _cachedIntensity;
    _cachedIntensity = readAudioIntensityFromStorage();
    return _cachedIntensity;
}

export function getAudioIntensityGain() {
    return AUDIO_INTENSITY_GAINS[getAudioIntensity()] ?? 1.0;
}

export function getFeedbackGainScale() {
    return getAudioIntensityGain();
}

function scaleAudioVolume(volume) {
    const base = Number.isFinite(Number(volume)) ? Number(volume) : 0.3;
    return Math.min(1, Math.max(0.002, base * getFeedbackGainScale()));
}
let _muted = false;
let _shotClockTicksEnabled = true;
try {
    if (typeof window !== 'undefined') {
        _muted = localStorage.getItem(MUTE_KEY) === 'true';
        const rawTicks = localStorage.getItem(SHOT_CLOCK_TICKS_KEY);
        if (rawTicks === 'false') {
            _shotClockTicksEnabled = false;
        } else if (rawTicks === null) {
            const rawSettings = localStorage.getItem('trivia_settings');
            if (rawSettings && JSON.parse(rawSettings)?.shotClockTicks === false) {
                _shotClockTicksEnabled = false;
            }
        }
    }
} catch (e) { console.warn('[App] Handled exception:', e); }

const _muteListeners = new Set();
const _tickListeners = new Set();

function _emitMuteChange() {
    for (const fn of _muteListeners) {
        try { fn(_muted); } catch (e) { console.warn('[App] Handled exception:', e); }
    }
}

function _emitShotClockTicksChange() {
    for (const fn of _tickListeners) {
        try { fn(_shotClockTicksEnabled); } catch (e) { console.warn('[App] Handled exception:', e); }
    }
}

export function isMuted() { return _muted; }

export function isShotClockTicksEnabled() { return _shotClockTicksEnabled; }

export function setShotClockTicksEnabled(value) {
    const next = value !== false;
    if (next === _shotClockTicksEnabled) return _shotClockTicksEnabled;
    _shotClockTicksEnabled = next;
    try { localStorage.setItem(SHOT_CLOCK_TICKS_KEY, String(_shotClockTicksEnabled)); } catch (e) { console.warn('[App] Handled exception:', e); }
    _emitShotClockTicksChange();
    return _shotClockTicksEnabled;
}

export function onShotClockTicksChange(fn) {
    if (typeof fn !== 'function') return () => {};
    _tickListeners.add(fn);
    return () => _tickListeners.delete(fn);
}

/**
 * Set mute state explicitly (lets a settings checkbox bind directly).
 * @param {boolean} value
 * @returns {boolean} the new mute state
 */
export function setMuted(value) {
    const next = !!value;
    if (next === _muted) return _muted;
    _muted = next;
    try { localStorage.setItem(MUTE_KEY, String(_muted)); } catch (e) { console.warn('[App] Handled exception:', e); }
    _emitMuteChange();
    return _muted;
}

export function toggleMute() {
    return setMuted(!_muted);
}

/**
 * Subscribe to mute changes (including changes made in another tab).
 * @param {(muted: boolean) => void} fn
 * @returns {() => void} unsubscribe
 */
export function onMuteChange(fn) {
    if (typeof fn !== 'function') return () => {};
    _muteListeners.add(fn);
    return () => _muteListeners.delete(fn);
}

// Keep mute state coherent across open tabs.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', (event) => {
        if (!event) return;
        if (event.key === MUTE_KEY) {
            const next = event.newValue === 'true';
            if (next === _muted) return;
            _muted = next;
            _emitMuteChange();
            return;
        }
        if (event.key === SHOT_CLOCK_TICKS_KEY) {
            const next = event.newValue !== 'false';
            if (next === _shotClockTicksEnabled) return;
            _shotClockTicksEnabled = next;
            _emitShotClockTicksChange();
            return;
        }
        if (event.key === TRIVIA_SETTINGS_KEY || event.key === 'sp-trivia-prefs' || event.key === null) {
            _cachedIntensity = null;
        }
    });
    window.addEventListener('trivia-preferences-changed', () => {
        _cachedIntensity = null;
    });
}

function clampFreq(freq) {
    const n = Number(freq);
    if (!Number.isFinite(n)) return 440;
    return Math.min(20000, Math.max(20, n));
}

function clampDuration(duration, maxSeconds = 10) {
    const n = Number(duration);
    if (!Number.isFinite(n)) return 0.1;
    return Math.min(maxSeconds, Math.max(0.005, n));
}

// ══ Core Synth Helpers ══
function playTone(freq, duration, type = 'sine', volume = 0.3) {
    if (_muted) return;
    const ctx = getCtx(); if (!ctx) return;
    try {
        const safeFreq = clampFreq(freq);
        const safeDuration = clampDuration(duration, 10);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.value = safeFreq;
        gain.gain.setValueAtTime(scaleAudioVolume(volume), ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + safeDuration);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + safeDuration);
    } catch {
        // Ignore Web Audio scheduling errors on locked/interrupted contexts.
    }
}

// Noise buffer is generated once and replayed with an offset window.
// Previously every bustDrop/fireWhoosh allocated and filled a fresh
// sampleRate*duration Float32Array — real GC churn on the low-end mobile
// devices this UI is designed for.
const NOISE_BUFFER_SECONDS = 1;
let _noiseBuf = null;
let _noiseBufRate = 0;

function getNoiseBuffer(ctx) {
    if (_noiseBuf && _noiseBufRate === ctx.sampleRate) return _noiseBuf;
    const buf = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * NOISE_BUFFER_SECONDS)), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    _noiseBuf = buf;
    _noiseBufRate = ctx.sampleRate;
    return buf;
}

function playNoise(duration, volume = 0.15) {
    if (_muted) return;
    const ctx = getCtx(); if (!ctx) return;
    try {
        const buf = getNoiseBuffer(ctx);
        const safeDuration = clampDuration(duration || 0.1, NOISE_BUFFER_SECONDS);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(scaleAudioVolume(volume), ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + safeDuration);
        src.connect(gain).connect(ctx.destination);
        // Random start offset keeps repeated hits from sounding identical.
        const offset = Math.random() * Math.max(0, NOISE_BUFFER_SECONDS - safeDuration);
        src.start(0, offset, safeDuration);
    } catch {
        // Ignore Web Audio scheduling errors on locked/interrupted contexts.
    }
}

// ══ Game Sound Effects ══

/** Click — short percussive tap when selecting an answer */
export function chipClick() {
    playTone(800, 0.06, 'square', 0.15);
    playTone(1200, 0.04, 'sine', 0.1);
}

/** Millionaire-style Final Answer lock-in suspense pulse */
export function finalAnswerLock() {
    if (_muted) return;
    const ctx = getCtx(); if (!ctx) return;
    // Deep dramatic low pulse + warm rising fifth lock-in chord
    playTone(110, 0.32, 'triangle', 0.28);
    playTone(164.81, 0.26, 'sine', 0.16);
    setTimeout(() => {
        playTone(220, 0.24, 'triangle', 0.18);
        playTone(329.63, 0.22, 'sine', 0.12);
    }, 95);
}

/** Millionaire-style triumphant reveal fanfare — scales up with streak */
export function dramaticRevealCorrect(streakLevel = 1) {
    if (_muted) return;
    const lift = Math.min(Math.max(0, Number(streakLevel) - 1), 6) * 28;
    const chord = [523.25 + lift, 659.25 + lift, 783.99 + lift, 1046.5 + lift];
    chord.forEach((freq, idx) => {
        setTimeout(() => {
            playTone(freq, idx === chord.length - 1 ? 0.42 : 0.18, 'triangle', idx === chord.length - 1 ? 0.3 : 0.22);
            playTone(freq * 1.5, 0.14, 'sine', 0.08);
        }, idx * 72);
    });
}

/** Classic game-show dramatic low minor boom on miss */
export function dramaticRevealWrong() {
    if (_muted) return;
    playTone(233.08, 0.26, 'sawtooth', 0.18);
    playTone(116.54, 0.34, 'triangle', 0.24);
    setTimeout(() => {
        playTone(196.0, 0.32, 'sawtooth', 0.15);
        playTone(98.0, 0.46, 'triangle', 0.26);
    }, 125);
}

/** Spotlight card-deal shimmer when a fresh question enters */
export function questionSpotlightDeal() {
    if (_muted) return;
    playNoise(0.06, 0.08);
    playTone(440, 0.1, 'sine', 0.12);
    setTimeout(() => playTone(659.25, 0.14, 'sine', 0.14), 55);
}

/** Celebratory milestone arpeggio for streaks & perfect rounds */
export function milestoneFanfare() {
    if (_muted) return;
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5];
    notes.forEach((f, i) => {
        setTimeout(() => playTone(f, i === notes.length - 1 ? 0.48 : 0.16, 'triangle', 0.26), i * 65);
    });
}

/** Correct — ascending 3-note major chime */
export function correctChime() {
    playTone(523, 0.15, 'sine', 0.25);
    setTimeout(() => playTone(659, 0.15, 'sine', 0.25), 80);
    setTimeout(() => playTone(784, 0.25, 'sine', 0.3), 160);
}

/** Wrong — low descending buzz */
export function wrongBuzz() {
    playTone(200, 0.3, 'sawtooth', 0.2);
    setTimeout(() => playTone(150, 0.4, 'sawtooth', 0.15), 100);
}

/** Streak ding — pitch rises with combo level */
export function streakDing(comboLevel = 1) {
    const base = 600 + (comboLevel * 100);
    playTone(base, 0.1, 'sine', 0.3);
    setTimeout(() => playTone(base + 200, 0.15, 'sine', 0.3), 60);
    setTimeout(() => playTone(base + 400, 0.2, 'sine', 0.25), 120);
}

/** Fire mode activation whoosh */
export function fireWhoosh() {
    if (_muted) return;
    const ctx = getCtx(); if (!ctx) return;
    try {
        const startFreq = clampFreq(100);
        const endFreq = clampFreq(2000);
        const rampDur = clampDuration(0.3, 10);
        const stopDur = clampDuration(0.4, 10);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(startFreq, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(endFreq, ctx.currentTime + rampDur);
        gain.gain.setValueAtTime(scaleAudioVolume(0.2), ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + stopDur);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + stopDur);
        playNoise(0.3, 0.1);
    } catch {
        // Ignore Web Audio scheduling errors on locked/interrupted contexts.
    }
}

/** Cash out — slot machine ka-ching */
export function cashOutKaChing() {
    for (let i = 0; i < 6; i++) {
        setTimeout(() => playTone(2000 + i * 200, 0.08, 'sine', 0.2), i * 50);
    }
    setTimeout(() => playTone(3000, 0.4, 'sine', 0.3), 350);
}

/** Timer tick - subtle clock tick for urgency */
export function timerTick() {
    if (isMuted() || !isShotClockTicksEnabled()) return;
    playTone(1000, 0.03, 'square', 0.12);
}

/** Rising 5-second Millionaire heartbeat pulse - crisp low thump + rising harmonic tick */
export function clockHeartbeatTick(secondsLeft) {
    if (isMuted() || !isShotClockTicksEnabled()) return;
    const secs = Number(secondsLeft);
    if (!Number.isFinite(secs) || secs > 5 || secs < 1) return;
    const ctx = getCtx();
    if (!ctx) return;
    const urgency = 6 - Math.round(secs); // 1 at 5s -> 5 at 1s
    const lowFreq = 72 + (urgency * 10);
    const highFreq = 580 + (urgency * 95);
    const lowVol = Math.min(0.24, 0.13 + (urgency * 0.02));
    const highVol = Math.min(0.16, 0.07 + (urgency * 0.018));
    playTone(lowFreq, 0.09, 'triangle', lowVol);
    playTone(highFreq, 0.045, 'sine', highVol);
    setTimeout(() => {
        if (isMuted() || !isShotClockTicksEnabled()) return;
        playTone(lowFreq * 1.12, 0.07, 'sine', lowVol * 0.72);
    }, 115);
}

/** Bust / lose all — dramatic descending */
export function bustDrop() {
    playTone(400, 0.15, 'sawtooth', 0.3);
    setTimeout(() => playTone(300, 0.15, 'sawtooth', 0.25), 100);
    setTimeout(() => playTone(200, 0.2, 'sawtooth', 0.2), 200);
    setTimeout(() => playTone(100, 0.4, 'sawtooth', 0.15), 300);
    setTimeout(() => playNoise(0.3, 0.12), 350);
}

/** Countdown final beeps — 3...2...1... */
export function countdownBeep(secondsLeft) {
    const freq = secondsLeft <= 1 ? 1000 : 700;
    playTone(freq, 0.1, 'square', 0.25);
}

/** Victory fanfare — for perfect scores */
export function victoryFanfare() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((f, i) => {
        setTimeout(() => playTone(f, 0.2, 'sine', 0.25), i * 120);
    });
}

/** Card deal whoosh — new question slides in */
export function cardDealWhoosh() {
    if (_muted) return;
    const ctx = getCtx(); if (!ctx) return;
    try {
        const startFreq = clampFreq(300);
        const endFreq = clampFreq(800);
        const rampDur = clampDuration(0.1, 10);
        const stopDur = clampDuration(0.15, 10);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(startFreq, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(endFreq, ctx.currentTime + rampDur);
        gain.gain.setValueAtTime(scaleAudioVolume(0.1), ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + stopDur);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + stopDur);
    } catch {
        // Ignore Web Audio scheduling errors on locked/interrupted contexts.
    }
}

// ══ Poker Table Audio Theme ══

/** Poker chip riffle — cascading clay-chip clicks on question deal */
export function playChipRiffle() {
    if (isMuted()) return;
    const ctx = getCtx();
    if (!ctx) return;
    try {
        const scale = getFeedbackGainScale();
        const clicks = [2450, 2780, 2610, 2940, 2720, 3100];
        clicks.forEach((freq, idx) => {
            const startAt = ctx.currentTime + (idx * 0.024);
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, startAt);
            osc.frequency.exponentialRampToValueAtTime(freq * 0.72, startAt + 0.022);
            const peak = Math.min(1, Math.max(0.002, (0.09 - idx * 0.006) * scale));
            gain.gain.setValueAtTime(peak, startAt);
            gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.024);
            osc.connect(gain).connect(ctx.destination);
            osc.start(startAt);
            osc.stop(startAt + 0.026);
        });
    } catch {
        // Ignore Web Audio scheduling errors on locked/interrupted contexts.
    }
}

/** Crisp playing-card snap on felt during reveal */
export function playCardSnap() {
    if (isMuted()) return;
    const ctx = getCtx();
    if (!ctx) return;
    try {
        const scale = getFeedbackGainScale();
        const now = ctx.currentTime;

        // Short filtered noise burst for paper snap
        const buf = getNoiseBuffer(ctx);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(2200, now);
        filter.Q.setValueAtTime(1.6, now);
        const noiseGain = ctx.createGain();
        noiseGain.gain.setValueAtTime(Math.min(1, Math.max(0.002, 0.18 * scale)), now);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        src.connect(filter).connect(noiseGain).connect(ctx.destination);
        src.start(now, Math.random() * 0.5, 0.05);

        // Subtle felt thump underneath
        const osc = ctx.createOscillator();
        const thumpGain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(260, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.055);
        thumpGain.gain.setValueAtTime(Math.min(1, Math.max(0.002, 0.14 * scale)), now);
        thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.connect(thumpGain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.065);
    } catch {
        // Ignore Web Audio scheduling errors on locked/interrupted contexts.
    }
}

/** Crisp dealer-button tactile click */
export function playDealerClick() {
    if (isMuted()) return;
    const ctx = getCtx();
    if (!ctx) return;
    try {
        const scale = getFeedbackGainScale();
        const now = ctx.currentTime;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1180, now);
        osc.frequency.exponentialRampToValueAtTime(760, now + 0.03);
        gain.gain.setValueAtTime(Math.min(1, Math.max(0.002, 0.12 * scale)), now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.034);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.036);
    } catch {
        // Ignore Web Audio scheduling errors on locked/interrupted contexts.
    }
}

/** Dramatic final-table chord sting for high-stakes transitions & finishes */
export function playFinalTableSting() {
    if (isMuted()) return;
    const ctx = getCtx();
    if (!ctx) return;
    try {
        const scale = getFeedbackGainScale();
        const now = ctx.currentTime;
        const chord = [261.63, 392.0, 523.25, 659.25];
        chord.forEach((freq, idx) => {
            const startAt = now + (idx * 0.045);
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = idx === 0 ? 'triangle' : 'sine';
            osc.frequency.setValueAtTime(freq, startAt);
            const peak = Math.min(1, Math.max(0.002, (idx === 0 ? 0.22 : 0.15) * scale));
            gain.gain.setValueAtTime(peak, startAt);
            gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.55);
            osc.connect(gain).connect(ctx.destination);
            osc.start(startAt);
            osc.stop(startAt + 0.58);
        });
    } catch {
        // Ignore Web Audio scheduling errors on locked/interrupted contexts.
    }
}

// Short envelopes, no looping media or scheduled notes after the answer locks.
export function raceMusicBeat(step, urgent) {
    const bass = [110, 110, 146.83, 98, 110, 164.81, 146.83, 123.47][step % 8];
    playTone(bass, urgent ? 0.19 : 0.36, 'triangle', 0.11);
    if (step % 2 === 0) playTone(bass * 3, 0.18, 'sine', 0.045);
}
