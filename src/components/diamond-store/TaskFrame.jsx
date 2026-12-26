import { TaskGoals } from './TaskSheet';
import styles from './UnifiedEarnFeed.module.css';

/** A partner's page inside ours, with a way back. */
export default function TaskFrame({ url, offer, onBack }) {
  return (
    <div className={styles.frameWrap}>
      <div className={styles.frameBar}>
        <button type="button" className={styles.button} onClick={onBack}>Back To Tasks</button>
        <span className={styles.diamonds}>{offer.title} · {offer.payoutDiamonds.toLocaleString()} Diamonds</span>
      </div>
      <TaskGoals milestones={offer.milestones} />
      {/* Cross-origin limit: this page cannot read the provider iframe's
          clicks, form posts, or window.open targets. The sandbox therefore
          allows the offer to run, and withholds allow-top-navigation and
          allow-popups. A task that needs more opens in its own tab. */}
      <iframe
        title={offer.title}
        src={url}
        className={styles.frame}
        allow="clipboard-write"
        sandbox="allow-scripts allow-forms allow-same-origin"
        referrerPolicy="no-referrer"
      />
    </div>
  );
}
