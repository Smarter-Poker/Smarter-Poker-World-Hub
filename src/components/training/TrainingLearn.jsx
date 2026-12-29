import { selectLanguage } from '../../lib/training/lessonLanguage.mjs';
import { useEffect, useState } from 'react';
import { handleSearchInputEscape } from '../../lib/searchInputHardening.mjs';
import { clearShelf, watchShelf } from '../../lib/training/lessonShelf.mjs';
import { canStartTrainingGame } from '../../lib/training/trainingLobbyFilter.mjs';
import { authedFetch } from '../../lib/authUtils';
import { trainingPortugueseTitle } from '../../lib/training/trainingPortuguese.mjs';
import styles from './TrainingFinder.module.css';

export default function TrainingLearn({ games, first, onLearn, ownerId, lang }) {
  const [filter, setFilter] = useState('');
  const [shelf, setShelf] = useState({ saved: {} });
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState('device');
  useEffect(() => watchShelf(ownerId, authedFetch, (value, state) => {
    setShelf(value);
    setStatus(state);
  }), [ownerId]);
  const pt = lang === 'pt';
  const es = lang === 'es';
  const t = (en, br, spanish) => pt ? br : es ? spanish : en;
  const title = game => (pt && trainingPortugueseTitle(game.id)) || game.exerciseTitle || game.name;
  const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const categories = [
    ['CASH', t('Cash Games', 'Cash games', 'Partidas de cash')],
    ['MTT', t('Tournaments', 'Torneios', 'Torneos')],
    ['SPINS', 'Spins & SNGs'],
    ['PSYCHOLOGY', t('Mental Game', 'Jogo mental', 'Juego mental')],
    ['ADVANCED', t('Poker Strategy', 'Estratégia de poker', 'Estrategia de póker')],
  ];
  const category = Object.fromEntries(categories);
  const available = games.filter(canStartTrainingGame);
  const last = available.find(game => game.id === shelf.last);
  const start = last || first || available[0];
  const saved = available.filter(game => Object.hasOwn(shelf.saved, game.id));
  const matches = available.filter(game => normalize([game.name, title(game), category[game.category], game.category]
    .join(' ')).includes(normalize(filter)));
  const row = game => <button type="button" key={game.id} onClick={() => onLearn(game)}>
    {title(game)}
  </button>;
  return (
    <section className={styles.study} lang={lang} aria-label={t('Practice Lessons', 'Aulas de treino', 'Lecciones de práctica')}>
      <select aria-label={t('Lesson Language', 'Idioma da aula', 'Idioma de la lección')} value={lang}
        onChange={event => selectLanguage(event.target.value)}>
        <option value="en">English</option>
        <option value="es">{'Español'}</option>
        <option value="pt">{'Português'}</option>
      </select>
      {start && !filter && <button type="button" className={styles.browse} onClick={() => onLearn(start)}>
        {last ? t('Continue', 'Continuar', 'Continuar') : t('Start', 'Começar', 'Empezar')} · {title(start)}
      </button>}
      {!filter && saved.length > 0 && <details>
        <summary>{ownerId ? t('Saved Lessons', 'Aulas salvas', 'Lecciones guardadas') : t('Saved On This Device', 'Neste aparelho', 'En este dispositivo')} ({saved.length})</summary>
        {saved.map(row)}
        <a href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(shelf))}
          download="training-bookmarks.json">{t('Export Bookmarks', 'Exportar favoritos', 'Exportar favoritos')}</a>
        <details><summary>{t('Clear Bookmarks', 'Limpar favoritos', 'Borrar favoritos')}</summary>
          <button type="button" onClick={() => {
            const ok = clearShelf(ownerId);
            setFailed(!ok);
          }}>{ownerId ? t('Remove From All Devices', 'Excluir de todos os aparelhos', 'Eliminar de todos los dispositivos') : t('Remove All From This Device', 'Limpar este aparelho', 'Borrar en este dispositivo')}</button>
          {failed && <p role="alert">{t('Unable To Clear Bookmarks', 'Não foi possível excluir', 'No se pudo borrar')}</p>}
        </details>
      </details>}
      {ownerId && ['error', 'offline', 'pending'].includes(status) && <small role="status">
        {status === 'pending' ? t('Syncing', 'Sincronizando', 'Sincronizando')
          : t('Bookmarks Not Synced. Reopen When Online.', 'Sem sincronização. Reabra com internet.', 'Sin sincronizar. Vuelve con conexión.')}
      </small>}
      <input type="search" placeholder={t('Find A Lesson', 'Buscar aula', 'Buscar lección')} aria-label={t('Find A Lesson', 'Buscar aula', 'Buscar lección')}
        autoComplete="off" spellCheck={false}
        onKeyDown={event => handleSearchInputEscape(event, filter, () => setFilter(''))}
        value={filter} onChange={event => setFilter(event.target.value)} />
      {filter ? (matches.length ? matches.map(row) : <p role="status">{t('No Matching Lessons', 'Nenhuma aula encontrada', 'Sin resultados')}</p>) :
        categories.map(([id,label]) =>
          <details key={id}><summary>{label}</summary>{available.filter(game => game.category === id).map(row)}</details>)}
      <a href="/hub/training?tab=plan">{t('Study Plan', 'Plano de estudos', 'Plan de estudio')}</a>
      <a href="/hub/training?tab=tools">{t('Training Tools', 'Ferramentas', 'Herramientas')}</a>
      <a href="/hub/poker-academy">Poker Academy</a>
    </section>
  );
}
