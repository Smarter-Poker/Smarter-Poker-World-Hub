/**
 * Browser-Safe Tournament Blind Clock Web Audio Chimes & Tri-Lingual Voice Callouts
 * =================================================================================
 * Pure client-safe module (zero Node imports, zero external MP3 dependencies).
 * Synthesizes multi-tone bell chimes via Web Audio API (`AudioContext`) and
 * speaks level-up & Bomb Pot announcements in English, Spanish, and Portuguese
 * via `window.speechSynthesis`.
 */

let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === 'suspended' && typeof sharedAudioCtx.resume === 'function') {
      void Promise.resolve(sharedAudioCtx.resume()).catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

const CHIME_SEQUENCES = Object.freeze({
  level_up: Object.freeze([
    { freq: 523.25, startOffset: 0.0, duration: 0.34, peakGain: 0.22 },
    { freq: 659.25, startOffset: 0.13, duration: 0.36, peakGain: 0.22 },
    { freq: 783.99, startOffset: 0.26, duration: 0.42, peakGain: 0.24 },
    { freq: 1046.5, startOffset: 0.4, duration: 0.65, peakGain: 0.26 },
  ]),
  warning_60s: Object.freeze([
    { freq: 440.0, startOffset: 0.0, duration: 0.24, peakGain: 0.18 },
    { freq: 587.33, startOffset: 0.22, duration: 0.36, peakGain: 0.2 },
  ]),
  bomb_pot: Object.freeze([
    { freq: 392.0, startOffset: 0.0, duration: 0.22, peakGain: 0.24 },
    { freq: 523.25, startOffset: 0.14, duration: 0.24, peakGain: 0.24 },
    { freq: 659.25, startOffset: 0.28, duration: 0.28, peakGain: 0.25 },
    { freq: 783.99, startOffset: 0.42, duration: 0.32, peakGain: 0.26 },
    { freq: 1046.5, startOffset: 0.56, duration: 0.72, peakGain: 0.28 },
  ]),
});

export function playBlindClockChime(kind = 'level_up') {
  if (typeof window === 'undefined') {
    return { ok: false, reason: 'ssr_environment' };
  }
  const ctx = getAudioContext();
  if (!ctx) {
    return { ok: false, reason: 'audio_context_unavailable' };
  }

  const sequence = CHIME_SEQUENCES[kind] || CHIME_SEQUENCES.level_up;
  try {
    const baseNow = ctx.currentTime;
    for (const note of sequence) {
      const startAt = baseNow + note.startOffset;
      const stopAt = startAt + note.duration;

      const osc = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const gain = ctx.createGain();
      const harmonicGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, startAt);

      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(note.freq * 2, startAt);

      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.linearRampToValueAtTime(note.peakGain, startAt + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, stopAt);

      harmonicGain.gain.setValueAtTime(0.0001, startAt);
      harmonicGain.gain.linearRampToValueAtTime(note.peakGain * 0.25, startAt + 0.015);
      harmonicGain.gain.exponentialRampToValueAtTime(0.0001, stopAt);

      osc.connect(gain);
      harmonic.connect(harmonicGain);
      gain.connect(ctx.destination);
      harmonicGain.connect(ctx.destination);

      osc.start(startAt);
      harmonic.start(startAt);
      osc.stop(stopAt + 0.02);
      harmonic.stop(stopAt + 0.02);
    }
    return { ok: true, kind: CHIME_SEQUENCES[kind] ? kind : 'level_up' };
  } catch {
    return { ok: false, reason: 'audio_playback_failed' };
  }
}

export function buildBlindAnnouncementText({
  level = 1,
  smallBlind = 25,
  bigBlind = 50,
  ante = 0,
  lang = 'en',
  isBombPot = false,
} = {}) {
  const normLang = String(lang || 'en').trim().toLowerCase().slice(0, 2);
  const safeLevel = Math.max(1, Math.round(Number(level) || 1));
  const sb = Math.max(0, Number(smallBlind) || 0);
  const bb = Math.max(0, Number(bigBlind) || 0);
  const safeAnte = Math.max(0, Number(ante) || 0);

  if (normLang === 'es') {
    if (isBombPot) {
      return 'Mano De Bomb Pot. Todos Los Jugadores Ponen Ante Para El Bomb Pot.';
    }
    return safeAnte > 0
      ? `Nivel ${safeLevel}. Ciegas ${sb} Y ${bb}, Con Ante De ${safeAnte}.`
      : `Nivel ${safeLevel}. Ciegas ${sb} Y ${bb}.`;
  }

  if (normLang === 'pt') {
    if (isBombPot) {
      return 'Mao De Bomb Pot. Todos Os Jogadores Colocam Ante Nesta Mao.';
    }
    return safeAnte > 0
      ? `Nivel ${safeLevel}. Blinds ${sb} E ${bb}, Com Ante De ${safeAnte}.`
      : `Nivel ${safeLevel}. Blinds ${sb} E ${bb}.`;
  }

  if (isBombPot) {
    return 'Bomb Pot Hand. All Active Players Post The Bomb Pot Ante.';
  }
  return safeAnte > 0
    ? `Level ${safeLevel}. Blinds Are Now ${sb} And ${bb}, With A ${safeAnte} Big Blind Ante.`
    : `Level ${safeLevel}. Blinds Are Now ${sb} And ${bb}.`;
}

export function announceBlindLevel({
  level = 1,
  smallBlind = 25,
  bigBlind = 50,
  ante = 0,
  lang = 'en',
  isBombPot = false,
} = {}) {
  const text = buildBlindAnnouncementText({
    level,
    smallBlind,
    bigBlind,
    ante,
    lang,
    isBombPot,
  });

  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof window.SpeechSynthesisUtterance !== 'function'
  ) {
    return { ok: false, reason: 'speech_synthesis_unavailable', text };
  }

  try {
    const normLang = String(lang || 'en').trim().toLowerCase().slice(0, 2);
    const voiceLocale = normLang === 'es' ? 'es-ES' : normLang === 'pt' ? 'pt-BR' : 'en-US';
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = voiceLocale;
    utterance.rate = 0.98;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    window.speechSynthesis.speak(utterance);
    return { ok: true, locale: voiceLocale, text };
  } catch {
    return { ok: false, reason: 'speech_playback_failed', text };
  }
}
