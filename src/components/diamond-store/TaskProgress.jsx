import { formatRemainingClaimCountdown, isFeaturedPlayerSurvey, wasPaid } from '../../lib/offerwall/unifiedEarnFeed.mjs';
import { TaskGoals } from './TaskSheet';
import styles from './UnifiedEarnFeed.module.css';

/** What the player started, where each one stands, and a way back into it. */
export function InProgressTasks({ items, message, claimingId, onContinue, onClaim }) {
  return (
    <section className={styles.list} aria-label="Tasks In Progress">
      {message ? <p className={styles.notice} role="status">{message}</p> : null}
      {items.length === 0 ? <p className={styles.muted}>No Task In Progress.</p> : null}
      {items.map((item) => (
        <article key={item.id} className={styles.row}>
          <h3>{item.title}</h3>
          {item.payoutDiamonds > 0 ? <p className={styles.diamonds}>{item.payoutDiamonds.toLocaleString()} Diamonds</p> : null}
          {item.creditedDiamonds > 0 ? <p>Credited {item.creditedDiamonds.toLocaleString()} Diamonds</p> : <p>Credited 0 Diamonds</p>}
          {item.timeLeftWords ? <p>{item.timeLeftWords}</p> : <p className={styles.muted}>No Deadline Listed</p>}
          {item.stageNote ? <p>{item.stageNote}</p> : null}
          <TaskGoals milestones={item.milestones} />
          {item.stage === 'held' ? null : (
            <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} aria-label={`Continue ${item.title}`} onClick={() => onContinue(item)}>
              Continue
            </button>
          )}
          {item.claimSubmitted ? (
            <p>
              Ticket {item.ticket || 'Recorded'}
              {item.ticketStatusWords ? ` · ${item.ticketStatusWords}` : ''}
            </p>
          ) : null}
          {!item.claimSubmitted && item.canClaimMissing ? (
            <button type="button" className={styles.button} disabled={claimingId === item.id} onClick={() => onClaim(item)}>
              {claimingId === item.id ? 'Sending...' : "I Finished It But Didn't Get Paid"}
            </button>
          ) : null}
          {!item.claimSubmitted && !item.canClaimMissing && item.stage !== 'held' && item.remainingClaimHours > 0 && !isFeaturedPlayerSurvey(item) ? (
            <p className={styles.muted}>
              Not Paid Yet? You Can Report It In {formatRemainingClaimCountdown(item.remainingClaimHours)}
            </p>
          ) : null}
        </article>
      ))}
    </section>
  );
}

const holdDate = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'long', day: 'numeric', year: 'numeric' });

function holdWhen(raw) {
  const at = Date.parse(raw || '');
  return Number.isFinite(at) ? holdDate.format(new Date(at)) : '';
}

/** Diamonds the ledger still holds, is checking, or the partner took back. */
export function HoldScreen({ rows }) {
  const list = Array.isArray(rows) ? rows : [];
  return (
    <section className={styles.list} aria-label="Held And Pending Diamonds">
      {list.length === 0 ? <p className={styles.muted}>No Diamonds Are On Hold, Pending, Or Reversed.</p> : null}
      {list.map((row) => {
        const unlock = row.status === 'held' ? holdWhen(row.releaseAt) : '';
        const state = row.status === 'held' ? 'On Hold' : row.status === 'pending' ? 'Pending' : 'Reversed';
        return (
          <article key={row.id} className={styles.row}>
            <h3>{row.title}</h3>
            <p className={styles.diamonds}>{row.diamonds.toLocaleString()} Diamonds</p>
            <p>{state}{unlock ? ` · Unlocks ${unlock}` : ''}</p>
            {row.offerId ? <p className={styles.muted}>Offer {row.offerId}</p> : null}
          </article>
        );
      })}
    </section>
  );
}

export function CompletedTasks({ rows, referral }) {
  return (
    <section className={styles.list} aria-label="Completed Tasks">
      {rows.length === 0 ? <p className={styles.muted}>No Completed Tasks Yet.</p> : null}
      {rows.map((row) => (
        <article key={row.id} className={styles.row}>
          <h3>{row.title}</h3>
          {row.diamonds > 0 ? <p className={styles.diamonds}>{wasPaid(row) ? '+' : ''}{row.diamonds.toLocaleString()} Diamonds</p> : null}
          {row.stageNote ? <p>{row.stageNote}</p> : null}
        </article>
      ))}
      <article className={styles.row}>
        <h3>Survey Referral Progress</h3>
        <p>
          {referral.totalInvited.toLocaleString()} Invited · {referral.verifiedCount.toLocaleString()} Verified · {referral.paidCount.toLocaleString()} Paid · {referral.chipsPaid.toLocaleString()} Club Arena Chips Earned
        </p>
        <a className={styles.button} href="/hub/player-survey">Invite Friends</a>
      </article>
    </section>
  );
}
