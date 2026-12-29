import React, { useEffect, useRef, useState } from 'react';
import lobby from './TrainingLobby.module.css';

function spokenCards(text) {
  // Only convert explicit card tokens in facts/questions. The Portuguese
  // article "As" at the start of an explanation is not an ace.
  const ranks = { A: 'ás', K: 'rei', Q: 'dama', J: 'valete', T: 'dez' };
  const suits = { s: 'espadas', c: 'paus', h: 'copas', d: 'ouros' };
  return text.replace(/\b([AKQJT2-9])([schd])\b/g,
    (token, rank, suit, offset) => token === 'As' && offset === 0 ? token : (ranks[rank] || rank) + ' de ' + suits[suit]);
}

// Only public example text. The learner must choose an answer before hearing
// the solution. A Portuguese voice is separate from the recorded English film.
export default function TrainingPortugueseVoice({ sample, answered, hideHint }) {
  const active = useRef(null);
  const [voice, setVoice] = useState(null);
  const [status, setStatus] = useState('idle');
  useEffect(() => {
    const api = window.speechSynthesis;
    if (!api || !window.SpeechSynthesisUtterance) return;
    const refresh = () => {
      const voices = api.getVoices().filter(item => /^pt([_-]|$)/i.test(item.lang));
      setVoice(voices.find(item => /^pt[-_]BR$/i.test(item.lang)) || voices[0] || null);
    };
    refresh();
    api.addEventListener?.('voiceschanged', refresh);
    return () => api.removeEventListener?.('voiceschanged', refresh);
  }, []);
  useEffect(() => {
    setStatus('idle');
    return () => {
      if (active.current) {
        active.current = null;
        window.speechSynthesis.cancel();
      }
    };
  }, [answered, hideHint]);
  if (!voice) return null;

  function toggle() {
    if (active.current) {
      active.current = null;
      window.speechSynthesis.cancel();
      setStatus('idle');
      return;
    }
    const text = answered ? 'Resposta: ' + sample.answer + '. ' + sample.why :
      (hideHint ? '' : sample.principle + ' ') + sample.facts.map(spokenCards).join('. ') + '. ' +
        spokenCards(sample.question) + ' ' + sample.choices.join(' ou ') + '?';
    const line = new window.SpeechSynthesisUtterance(text);
    line.lang = voice.lang;
    line.voice = voice;
    const finish = next => {
      if (active.current !== line) return;
      active.current = null;
      setStatus(next);
    };
    line.onend = () => finish('idle');
    line.onerror = () => finish('error');
    active.current = line;
    setStatus('reading');
    try { window.speechSynthesis.speak(line); }
    catch { finish('error'); }
  }

  return (
    <>
      <button className={lobby.chromeButton} type="button" onClick={toggle}>
        {status === 'reading' ? 'Parar leitura' : answered ? 'Ouvir resposta' : 'Ouvir exemplo'}
      </button>
      {status === 'error' && <p role="status">{'Não foi possível usar a voz do dispositivo.'}</p>}
    </>
  );
}
