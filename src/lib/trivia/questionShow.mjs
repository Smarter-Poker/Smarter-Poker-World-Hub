import { tokenizePokerCardText } from './pokerCardText.mjs';
// Presentation and solo decision windows. Settlement, tournament and match
// deadlines always remain server owned. These values never award Diamonds.
const durations = Object.freeze({
    history: 12, rules: 12, pro: 15, daily: 15, arcade: 15,
    cash: 25, mtt: 25, gto: 25, icm: 30, endless: 15,
    'time-attack': 8, mixed: 20, pvp: 15, tournaments: 15,
});

export function questionStage(mode) {
    if (['cash', 'mtt', 'gto', 'icm'].includes(mode)) return 'table';
    if (['survival', 'pvp', 'tournaments'].includes(mode)) return 'duel';
    return 'sprint';
}

export function questionSeconds(mode, level = 1) {
    if (mode !== 'survival') return durations[mode] ?? 15;
    return Math.max(8, Math.min(20, 20 - Math.round((level - 1) * 4 / 3)));
}

export function spokenQuestion(prompt) {
    const ranks = { A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten' };
    const rank = r => ranks[r] || r;
    return tokenizePokerCardText(String(prompt || ''), { expandHands: false })
        .map(token => token.type === 'card' ? ' ' + rank(token.rankCode) + ' of ' + token.suit + ' ' : token.value)
        .join('')
        .replace(/\b([AKQJT2-9])([AKQJT2-9])([so])\b/g, (_, a,b,t) => rank(a)+' '+rank(b)+(t === 's' ? ' suited' : ' offsuit'))
        .replace(/\b(hold|holds|holding) ([AKQJT2-9])\2\b/g, (_, verb, r) => verb+' pocket '+(r === '6' ? 'sixes' : rank(r)+'s'))
        .replace(/\bvs\b/gi, 'versus')
        .replace(/([\d,]+)\s*\/\s*([\d,]{3,})/g, '$1 and $2')
        .replace(/(\d)\s*bb\b/gi, '$1 big blinds')
        .replace(/\bBB\b/g, 'big blind').replace(/\bSB\b/g, 'small blind')
        .replace(/\bBTN\b/g, 'button').replace(/\bUTG\b/g, 'under the gun')
        .replace(/\b(GTO|ICM|MTT|EV|PLO|WSOP|NLHE)\b/g, word => word.split('').join(' '))
        .replace(/%/g, ' percent').replace(/\s+/g, ' ').trim();
}

export function readingDuration(text) {
    return Math.max(1800, Math.ceil(spokenQuestion(text).split(' ').length * 360));
}

// A missing completion event must not strand a player in the reading stage.
// Allow a generous playback budget. On expiry, stop narration and switch to
// the caller's full silent reading window, never directly to the race.
export function narrationWatchdogMs(text) {
    return Math.max(12000, readingDuration(text) * 3 + 6000);
}

export function playQuestion(text, onFinish, onUnavailable, onWord) {
    const synth = typeof window === 'undefined' ? null : window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance || synth.speaking) {
        onUnavailable();
        return () => {};
    }
    const utterance = new window.SpeechSynthesisUtterance(spokenQuestion(text));
    const english = synth.getVoices().filter(v => /^en[-_]/i.test(v.lang) && v.localService);
    const preferred = english.find(v => /premium|enhanced|natural/i.test(v.name))
        || english.find(v => /samantha|daniel|ava/i.test(v.name)) || english[0];
    if (!preferred) {
        onUnavailable();
        return () => {};
    }
    utterance.voice = preferred;
    utterance.lang = preferred?.lang || 'en-US';
    utterance.rate = 1;
    let live = true;
    let watchdog;
    const settle = (callback, stopSpeech = false) => {
        if (!live) return;
        // Disarm before cancelling: browsers may synchronously emit onerror.
        live = false;
        clearTimeout(watchdog);
        utterance.onboundary = null;
        utterance.onend = null;
        utterance.onerror = null;
        if (stopSpeech) {
            try { synth.cancel(); } catch { /* Already stopped. */ }
        }
        callback?.();
    };
    utterance.onboundary = e => { if (live) onWord(e.charIndex / utterance.text.length); };
    utterance.onend = () => settle(onFinish);
    utterance.onerror = () => settle(onUnavailable, true);
    watchdog = setTimeout(() => settle(onUnavailable, true), narrationWatchdogMs(text));
    try { synth.speak(utterance); } catch { settle(onUnavailable, true); }
    return () => settle(null, true);
}

// Only public previews use this pack. Private prompts stay on the device.
export function playQuizClip(prompt, finish, fallback, progress) {
    const controller = new AbortController();
    const { signal } = controller;
    const player = new Audio();
    let url;
    let settled = false;
    let watchdog;
    const settle = callback => {
        if (settled) return;
        settled = true;
        clearTimeout(watchdog);
        // Stop the old clip before any callback can start a silent reading
        // window or a subsequent question. Ignore all stale media events.
        player.onended = null;
        player.onerror = null;
        player.ontimeupdate = null;
        controller.abort();
        try { player.pause(); } catch { /* Media already released. */ }
        if (url) URL.revokeObjectURL(url);
        callback?.();
    };
    watchdog = setTimeout(() => settle(fallback), narrationWatchdogMs(prompt));
    async function load() {
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(prompt));
        if (signal.aborted) return;
        const key = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
        const manifest = await fetch('/trivia-voice/index.json', { signal });
        if (!manifest.ok) throw new Error('Voice index unavailable');
        const { version, clips } = await manifest.json();
        if (signal.aborted) return;
        const [start, end] = clips[key];
        const response = await fetch('/trivia-voice/questions.mp3?v=' + version, {
            signal, headers: { Range: 'bytes=' + start + '-' + end },
        });
        if (!response.ok) throw new Error('Voice unavailable');
        const data = await response.blob();
        if (signal.aborted) return;
        const clip = response.status === 206 ? data : data.slice(start, end + 1);
        if (clip.size !== end - start + 1) throw new Error('Incomplete voice clip');
        url = URL.createObjectURL(new Blob([clip], { type: 'audio/mpeg' }));
        player.onended = () => settle(finish);
        player.onerror = () => settle(fallback);
        player.ontimeupdate = () => {
            if (!settled && !signal.aborted && player.duration) progress(player.currentTime / player.duration);
        };
        player.src = url;
        await player.play();
    }
    load().catch(() => settle(fallback));
    return () => settle(null);
}
