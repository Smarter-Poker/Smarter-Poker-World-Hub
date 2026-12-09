import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, ChevronRight, Search, X, Zap } from 'lucide-react';
import TrainingGameArt from './TrainingGameArt';
import TrainingLobbyDialog from './lobby/TrainingLobbyDialog';
import { SD_HEADER_HELP_ICON } from '../smarterdesign/headerHelp';
import { filterAndSortTrainingGames, LOBBY_CATEGORY_META } from '../../lib/training/trainingLobbyFilter.mjs';
import { countLabel } from '../../lib/format/countLabel.mjs';
import dialogStyles from './lobby/TrainingLobby.module.css';
import styles from './TrainingFinder.module.css';

const featured = ['cash-001', 'mtt-003', 'spins-001', 'psy-003'];

export default function TrainingFinderHome({ games, onGame, onBrowse, onWarmup, children }) {
  const [query, setQuery] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const list = useMemo(() => {
    if (query.trim()) return filterAndSortTrainingGames(games, { query }).map(({ game }) => game);
    return featured.map(id => games.find(game => game.id === id)).filter(Boolean);
  }, [games, query]);

  return (
    <div className={styles.home} data-training-finder="home">
      <header className={styles.hero} data-tutorial="hero">
        <img className={styles.heroArt} src="/images/training/finder/training-games-hero.webp"
          width="926" height="388" alt="" loading="eager" />
        <div className={styles.heroCopy}>
          <h1>Training<br />Games</h1>
          <p>Find Your Next Game</p>
        </div>
        <button type="button" className="sd-header-help" data-focus-custom=""
          aria-label="Training Games Help" aria-haspopup="dialog" onClick={() => setHelpOpen(true)}>
          <img src={SD_HEADER_HELP_ICON} alt="" width="36" height="37" draggable={false} />
        </button>
      </header>

      {children}

      <section className={styles.finder} aria-labelledby="training-find-title">
        <div className={styles.findLine}>
          <h2 id="training-find-title">Find A Game</h2>
          <Link className={styles.leaks} data-personal-assistant-leaks="true"
            href="/hub/personal-assistant/leaks?source=training-home">
            <img src="/images/jarvis-avatar.webp" alt="" width="34" height="34" />
            Fix My Leaks
          </Link>
        </div>
        <label className={styles.search}>
          <Search size={20} aria-hidden="true" />
          <input type="search" aria-label="Search all training games" placeholder={`Search All ${countLabel(games.length, 'Game')}`}
            value={query} onChange={event => setQuery(event.target.value)} autoComplete="off" />
        </label>
        {query.trim() && (
          <p role="status" className={styles.count}>
            {list.length ? countLabel(list.length, 'Matching Game') : 'No Matching Games'}
          </p>
        )}
        <div className={styles.grid}>
          {list.map(game => (
            <button key={game.id} type="button" className={styles.tile}
              aria-label={`Open ${game.name}`} data-finder-game={game.id} onClick={() => onGame(game)}>
              <TrainingGameArt gameId={game.id} className={styles.cover}
                sizes="(max-width: 640px) 46vw, 390px" loading={featured.includes(game.id) ? 'eager' : 'lazy'} />
              <span className={styles.tileText}>
                <strong>{game.name}</strong>
                <span>{game.category === 'SPINS' ? 'Spins' : LOBBY_CATEGORY_META[game.category]?.label}</span>
              </span>
            </button>
          ))}
        </div>
        <a className={styles.browse} href="/hub/training?tab=games" onClick={event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
          event.preventDefault();
          onBrowse();
        }}>
          Browse All Games <ArrowRight size={23} aria-hidden="true" />
        </a>
        <button type="button" className={styles.warmup} onClick={onWarmup} data-start-training-cta="true">
          <Zap size={21} aria-hidden="true" /> 10-Hand Warmup <ChevronRight size={23} aria-hidden="true" />
        </button>
      </section>
      <TrainingLobbyDialog open={helpOpen} onClose={() => setHelpOpen(false)}
        labelledBy="training-finder-help" data-training-help="true">
        <header className={dialogStyles.dialogHeader}>
          <h2 id="training-finder-help">Training Games Help</h2>
          <button className={dialogStyles.iconButton} type="button" aria-label="Close Training Help"
            onClick={() => setHelpOpen(false)}><X size={21} aria-hidden="true" /></button>
        </header>
        <div className={dialogStyles.dialogBody}>
          <p>Search By Game Name Or Poker Topic. Open A Game To See The Drill And Start Playing.</p>
          <p>All Games Opens The Full Catalog. Tools Has Preflop Charts And Labs. Study Plan Shows Your Next Practice Blocks. Progress Shows Your Results.</p>
          <p>Fix My Leaks Opens Your Personal Assistant For A Post-Session Review.</p>
        </div>
        <footer className={dialogStyles.dialogFooter}>
          <button type="button" className={dialogStyles.chromeButton} onClick={() => setHelpOpen(false)}>Got It</button>
        </footer>
      </TrainingLobbyDialog>
    </div>
  );
}
