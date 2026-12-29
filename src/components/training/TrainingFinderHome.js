import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, ChevronRight, Search, X, Zap } from 'lucide-react';
import TrainingGameArt from './TrainingGameArt';
import TrainingLobbyDialog from './lobby/TrainingLobbyDialog';
import { SD_HEADER_HELP_ICON } from '../smarterdesign/headerHelp';
import { lobbyName, canStartTrainingGame, reviewedFirst, filterAndSortTrainingGames, LOBBY_CATEGORY_META } from '../../lib/training/trainingLobbyFilter.mjs';
import { countLabel } from '../../lib/format/countLabel.mjs';
import dialogStyles from './lobby/TrainingLobby.module.css';
import styles from './TrainingFinder.module.css';

const categoriesPt = { CASH: 'Cash games', MTT: 'Torneios', SPINS: 'Spins e SNGs', PSYCHOLOGY: 'Jogo mental', ADVANCED: 'Estratégia de poker' };
const finderCategories = ['CASH', 'MTT', 'SPINS', 'PSYCHOLOGY', 'ADVANCED'];

export default function TrainingFinderHome({ games: catalog, pt, onGame, onBrowse, onWarmup, sampleGame, onLearn, firstLessonHref, warmup, signedIn, children }) {
  const games = useMemo(() => catalog.filter(canStartTrainingGame), [catalog]);
  const [query, setQuery] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const searching = Boolean(query.trim());
  const list = useMemo(() => searching
    ? reviewedFirst(filterAndSortTrainingGames(games, { query }, { pt })).map(({ game }) => game)
    : [], [games, query, searching, pt]);
  const available = games;
  const categories = useMemo(() => finderCategories.map(id => ({
    id,
    label: pt ? categoriesPt[id] : LOBBY_CATEGORY_META[id].label,
    count: games.filter(game => game.category === id).length,
    path: `/hub/training/category/${id.toLowerCase()}`,
    art: `/images/smarterdesign/headers/training-category-${id.toLowerCase()}-scene.webp`,
  })).filter(category => category.count > 0), [games, pt]);

  return (
    <div className={styles.home} lang={pt ? 'pt-BR' : undefined} data-training-finder="home">
      <header className={styles.hero} data-tutorial="hero">
        {/* THE HERO IS THE PAGE'S LCP (2026-12-11). Safari decodes an image
            marked "auto" off the paint path, so the hero arrived in under a
            second and still painted frames later, behind the footer and header
            art that were already marked high priority. On a busy phone that put
            /hub/training at 2.5-3.5s against its 2.5s budget. Fetch it first and
            decode it in the frame it arrives in. */}
        <img className={styles.heroArt} src="/images/training/finder/training-games-hero.webp"
          width="926" height="388" alt="" loading="eager" fetchpriority="high" decoding="sync" />
        <div className={styles.heroCopy}>
          {pt ? <h1>{'Jogos de treino'}</h1> : <h1>Training Games</h1>}
          <p>{pt ? 'Encontre seu próximo jogo' : 'Find Your Next Game'}</p>
        </div>
        <button type="button" className="sd-header-help" data-focus-custom=""
          aria-label={pt ? 'Ajuda dos jogos de treino' : 'Training Games Help'} aria-haspopup="dialog" onClick={() => setHelpOpen(true)}>
          <img src={SD_HEADER_HELP_ICON} alt="" width="36" height="37" draggable={false} />
        </button>
      </header>

      {children}

      {!searching && (
        <section className={styles.practice} aria-label={pt ? 'Treino diário' : 'Daily Practice'} data-training-daily-warmup="true">
          {sampleGame && !signedIn && <button type="button" className={styles.browse}
            data-training-sample="true" aria-haspopup="dialog" onClick={() => onLearn(sampleGame)}>
            {pt ? 'Experimentar uma aula' : 'Try A Free Lesson'} <ArrowRight size={19} aria-hidden="true" />
          </button>}
          <button type="button" className={signedIn ? styles.browse : styles.warmup}
            disabled={!available.length || !onWarmup || warmup === null}
            onClick={available.length ? onWarmup : undefined} data-start-training-cta="true">
            <Zap size={19} aria-hidden="true" />
            {pt ? (warmup?.basis === 'recent-score' ? 'Revisão de 10 questões' : 'Aquecimento de 10 questões') : warmup?.basis === 'recent-score' ? '10-Question Review' : '10-Question Warmup'}
            {signedIn && warmup && <span>{pt && warmup.game ? lobbyName(warmup.game) : warmup.title}</span>}
          </button>
          {firstLessonHref && <Link className={styles.beginner} prefetch={false} href={firstLessonHref}>{pt ? 'Começando no poker? Comece aqui' : 'New To Poker? Start Here'}</Link>}
        </section>
      )}

      <section className={styles.finder} aria-labelledby="training-find-title">
        <div className={styles.findLine}>
          <h2 id="training-find-title">{pt ? 'Buscar jogo' : 'Find A Game'}</h2>
          {/* prefetch off: the Leak Finder page is 66.7 KB, too much to download on
              every phone that opens Training without tapping it (mobile budget). */}
          <Link className={styles.leaks} data-personal-assistant-leaks="true" prefetch={false}
            href="/hub/personal-assistant/leaks?source=training-home">
            <img src="/images/jarvis-avatar.webp" alt="" width="34" height="34" />
            {pt ? 'Corrigir erros' : 'Fix My Leaks'}
          </Link>
        </div>
        <label className={styles.search}>
          <Search size={20} aria-hidden="true" />
          <input type="search" aria-label={pt ? 'Buscar jogos de treino' : 'Search all training games'} placeholder={pt ? `Buscar entre ${games.length} jogos` : `Search All ${countLabel(games.length, 'Game')}`}
            value={query} onChange={event => setQuery(event.target.value)} spellCheck={false} onKeyDown={(e) => { if (e.key === 'Escape' && (query)) { e.preventDefault(); e.stopPropagation(); setQuery(''); } }} autoComplete="off" />
        </label>
        {searching && (
          <p role="status" className={styles.count}>
            {pt ? (list.length ? `Resultados (${list.length})` : 'Nenhum jogo encontrado') : list.length ? countLabel(list.length, 'Matching Game') : 'No Matching Games'}
          </p>
        )}
        {!searching && (
          <details open={available.length <= 12}>
            <summary className={styles.categoryHint}>{pt ? (available.length ? `${available.length} jogos disponíveis` : 'Escolha uma categoria') : available.length ? countLabel(available.length, 'Game') + ' Ready To Play' : 'Choose A Category To See Every Game'}</summary>
            <div className={styles.availableGames} role="group" aria-label={pt ? 'Prontos para jogar' : 'Ready To Play'}>
              {available.length ? available.map(game => (
                <button type="button" key={game.id} data-reviewed-game={game.id} onClick={() => onGame(game)}>
                  {pt ? lobbyName(game) : game.name} <ChevronRight size={16} aria-hidden="true" />
                </button>
              )) : <span>{pt ? 'Jogos em revisão' : 'All Games Under Review'}</span>}
            </div>
          </details>
        )}
        <div className={styles.grid} data-finder-view={searching ? 'search' : 'categories'}>
          {searching ? list.map(game => (
            <button key={game.id} type="button" className={styles.tile}
              aria-label={pt ? `Abrir ${lobbyName(game)}` : `Open ${game.name}`} data-finder-game={game.id} onClick={() => onGame(game)}>
              <TrainingGameArt gameId={game.id} className={styles.cover}
                sizes="(max-width: 640px) 46vw, 390px" loading="lazy" />
              <span className={styles.tileText}>
                <strong>{pt ? lobbyName(game) : game.name}</strong>
                <span>{pt ? categoriesPt[game.category] : game.category === 'SPINS' ? 'Spins' : LOBBY_CATEGORY_META[game.category]?.label}</span>
              </span>
            </button>
          )) : categories.map(category => (
            <Link key={category.id} href={category.path} className={styles.tile}
              aria-label={pt ? `${category.label} (${category.count})` : `Browse ${category.label}: ${countLabel(category.count, 'Game')}`}
              data-finder-category={category.id}>
              <img src={category.art} className={styles.cover} alt="" width="1080" height="500"
                loading="eager" decoding="async" />
              <span className={styles.tileText}>
                <strong>{category.label}</strong>
                <span className={styles.categoryCount}>
                  {pt ? `Ver todos (${category.count})` : 'View All ' + countLabel(category.count, 'Game')} <ChevronRight size={17} aria-hidden="true" />
                </span>
              </span>
            </Link>
          ))}
        </div>
        <a className={styles.browse} href="/hub/training?tab=games" onClick={event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
          event.preventDefault();
          onBrowse();
        }}>
          {pt ? 'Ver todos os jogos' : 'Browse All Games'} <ArrowRight size={23} aria-hidden="true" />
        </a>
      </section>
      <TrainingLobbyDialog open={helpOpen} onClose={() => setHelpOpen(false)}
        labelledBy="training-finder-help" data-training-help="true">
        <header className={dialogStyles.dialogHeader}>
          <h2 id="training-finder-help">{pt ? 'Ajuda dos jogos de treino' : 'Training Games Help'}</h2>
          <button className={dialogStyles.iconButton} type="button" aria-label={pt ? 'Fechar ajuda' : 'Close Training Help'}
            onClick={() => setHelpOpen(false)}><X size={21} aria-hidden="true" /></button>
        </header>
        <div className={dialogStyles.dialogBody}>
          <p>{pt ? 'Escolha Aprender para ver exemplos ou jogue para pontuar. Entre para salvar as respostas.' : 'Choose Learn For A Guided Example Or Play For A Scored Drill. Sign In To Record Your Answers.'}</p>
          <p>{pt ? 'O aquecimento tem dez questões. Seus resultados ajudam a escolher o treino.' : 'Warmups Use Ten Questions. Your Recent Scores Help Choose A Game To Practice.'}</p>
          <p>{pt ? 'Escolha uma categoria ou busque pelo nome do jogo ou tema.' : 'Choose A Category To See All Of Its Games. Search By Game Name Or Poker Topic To Find A Specific Drill.'}</p>
          <p>{pt ? 'Treinar abre a busca. Aprender reúne aulas, ferramentas e plano de estudos. Progresso mostra seus resultados.' : 'Train Opens The Game Finder. Learn Includes Lessons, Tools And Your Study Plan. Progress Shows Your Results.'}</p>
          <p>{pt ? 'Corrigir erros abre o assistente para revisar a sessão.' : 'Fix My Leaks Opens Your Personal Assistant For A Post-Session Review.'}</p>
        </div>
        <footer className={dialogStyles.dialogFooter}>
          <button type="button" className={dialogStyles.chromeButton} onClick={() => setHelpOpen(false)}>{pt ? 'Entendi' : 'Got It'}</button>
        </footer>
      </TrainingLobbyDialog>
    </div>
  );
}
