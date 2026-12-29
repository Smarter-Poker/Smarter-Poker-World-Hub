import styles from './TrainingLobby.module.css';

export default function TrainingFavoritesNotice({
  pt, loading, error, onRetry }) {
  if (!loading && !error) return null;
  return (
    <div className={styles.notice} role="status">
      <p>{pt ? (error ? 'Favoritos indisponíveis.' : 'Carregando favoritos…') : error || 'Loading Favorites…'}</p>
      {error && <button type="button" className={styles.chromeButton} onClick={onRetry}>{pt ? 'Tentar novamente' : 'Retry Favorites'}</button>}
    </div>
  );
}
