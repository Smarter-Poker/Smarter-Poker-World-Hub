import React, { useRef, useState } from 'react';
import { authedFetch } from '../../../lib/authUtils';
import { shareOrCopy } from '../../../lib/academy/shareUtils';
import { reviewedGameId } from '../../../lib/training/trainingReviewCoverage.mjs';
import { challengeRequest, challengeLinks, studyRooms } from '../../../lib/training/trainingChallenge.mjs';
import styles from './TrainingChallenge.module.css';

function Challenge({ gameId, lang }) {
  const es = lang === 'es';
  const pt = lang === 'pt';
  const [links, setLinks] = useState(null);
  const [rooms, setRooms] = useState(null);
  const [selected, setSelected] = useState('');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const busy = useRef(false);
  const seed = useRef(null);
  const room = rooms?.find(item => item.id === selected) || rooms?.[0];

  async function run(action) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setNotice('');
    try {
      if (action === 'share') {
        const result = await shareOrCopy({
          text: pt ? 'Vamos jogar as mesmas 10 perguntas no Smarter.Poker?' : es ? '¿Jugamos las mismas 10 preguntas en Smarter.Poker?' : 'Try the same 10 questions with me on Smarter.Poker.',
          url: links.invite,
        });
        if (!result.cancelled && result.method !== 'native') setNotice(result.ok ? 'copied' : 'manual');
        return;
      }
      const create = action === 'duel';
      // Keep the same operation identity after an ambiguous network failure.
      if (create && !seed.current) seed.current = 'duel_seed_' + globalThis.crypto.randomUUID();
      const path = create ? challengeRequest(gameId, seed.current) : '/api/training/study-groups';
      const res = await authedFetch(path, { cache: 'no-store' });
      if (res.status === 401) return setNotice('login');
      if (!res.ok) return setNotice('error');
      const body = await res.json();
      const value = create ? challengeLinks(gameId, seed.current, body) : studyRooms(gameId, body);
      if (!value) return setNotice('error');
      if (create) setLinks(value);
      else setRooms(value);
    } catch {
      setNotice(action === 'share' ? 'manual' : 'error');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <details className={styles.challenge} lang={pt ? 'pt' : es ? 'es' : 'en'}>
      <summary>{pt ? 'Jogar com amigos' : es ? 'Jugar con amigos' : 'Play With Friends'}</summary>
      <div className={styles.actions}>
        {!links ? (
          <button type="button" disabled={pending} onClick={() => run('duel')}>
            {pt ? 'Criar duelo de 10 perguntas' : es ? 'Crear duelo de 10 preguntas' : 'Create 10-Question Duel'}
          </button>
        ) : (
          <>
            <p>{pt ? 'O link inclui seu nome e ID de jogador. Compartilhe apenas com seu rival.' : es ? 'El enlace muestra tu nombre e ID de jugador. Compártelo solo con tu rival.'
              : 'The link includes your player name and ID. Share it only with your opponent.'}</p>
            <button type="button" disabled={pending} onClick={() => run('share')}>
              {pt ? 'Convidar rival' : es ? 'Invitar a un rival' : 'Invite Opponent'}
            </button>
            <a href={links.play}>{pt ? 'Jogar minha rodada' : es ? 'Jugar mi turno' : 'Play My Round'}</a>
            <a href={links.scores}>{pt ? 'Ver resultados' : es ? 'Ver resultados' : 'View Scores'}</a>
          </>
        )}
        {!rooms ? (
          <button type="button" disabled={pending} onClick={() => run('rooms')}>
            {pt ? 'Estudar em grupo' : es ? 'Estudiar en grupo' : 'Study Together'}
          </button>
        ) : room ? (
          <>
            <p>{pt ? 'Confira o exercício na sala. Você decide se quer publicá-lo lá.' : es ? 'Abre el ejercicio en tu sala. Elige si quieres publicarlo allí.'
              : 'Preview the drill in your room. You choose whether to post it there.'}</p>
            {rooms.length > 1 && (
              <select aria-label={pt ? 'Grupo de estudo' : es ? 'Grupo de estudio' : 'Study Group'} value={room.id}
                onChange={event => setSelected(event.target.value)}>
                {rooms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            )}
            <a href={room.href}>{pt ? 'Abrir' : es ? 'Abrir' : 'Open'} {room.name}</a>
          </>
        ) : (
          <a href="/hub/training/study-group-finder">{pt ? 'Buscar grupo' : es ? 'Buscar grupo' : 'Find A Study Group'}</a>
        )}
        <div role="status">
          {pending && (pt ? 'Um momento…' : es ? 'Un momento…' : 'One moment…')}
          {notice === 'copied' && (pt ? 'Convite copiado.' : es ? 'Invitación copiada.' : 'Invitation copied.')}
          {notice === 'manual' && <label>{pt ? 'Copie o link' : es ? 'Copia el enlace' : 'Copy the link'}
            <input readOnly value={links.invite} onFocus={event => event.target.select()} />
          </label>}
          {notice === 'login' && <a href={'/auth/login?redirect=' + encodeURIComponent('/hub/training?focus=' + gameId)}>
            {pt ? 'Entre para continuar' : es ? 'Inicia sesión para continuar' : 'Sign In To Continue'}
          </a>}
          {notice === 'error' && (pt ? 'Não foi possível abrir. Tente de novo.' : es ? 'No se pudo abrir. Inténtalo de nuevo.' : 'Could not open this. Please try again.')}
        </div>
      </div>
    </details>
  );
}

export default function TrainingChallenge({ gameId, lang = 'en' }) {
  return reviewedGameId(gameId) ? <Challenge key={gameId} gameId={gameId} lang={lang} /> : null;
}
