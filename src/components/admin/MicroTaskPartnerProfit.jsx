import styles from './MicroTaskAdmin.module.css';

const usd = (value) => (value < 0 ? `-$${Math.abs(value).toFixed(2)}` : `$${value.toFixed(2)}`);
const whole = (value) => value.toLocaleString();

function Money({ title, row, children }) {
  const tone = row.profitUsd === null || row.profitUsd === 0 ? '' : row.profitUsd < 0 ? styles.loss : styles.gain;
  return (
    <article className={styles.partner}>
      <h3>{title}</h3>
      <dl>
        <div><dt>Partner Paid Us</dt><dd>{row.unknownPayments === 0 ? usd(row.paidUsd) : row.paidUsd > 0 ? `${usd(row.paidUsd)} Known` : 'Unknown'}</dd></div>
        {row.takenBackUsd > 0 ? <div><dt>Partner Took Back</dt><dd>{usd(row.takenBackUsd)}</dd></div> : null}
        <div><dt>Diamonds Given</dt><dd>{whole(row.diamondsGiven)}</dd></div>
        {row.consolationDiamonds > 0 ? <div><dt>Of Those, Paid By Us For Screen-Outs</dt><dd>{whole(row.consolationDiamonds)}</dd></div> : null}
        {row.diamondsHeld > 0 ? <div><dt>Diamonds Held, Still Owed</dt><dd>{whole(row.diamondsHeld)}</dd></div> : null}
        {row.reversals > 0 ? (
          <>
            <div><dt>Diamonds Taken Back</dt><dd>{whole(row.diamondsTakenBack)}</dd></div>
            <div><dt>Diamonds Already Spent, Not Recovered</dt><dd>{whole(row.diamondsNotRecovered)}</dd></div>
          </>
        ) : null}
        <div className={`${styles.left} ${tone}`}>
          <dt>Left For Us</dt><dd>{row.profitUsd === null ? 'Unknown' : usd(row.profitUsd)}</dd>
        </div>
      </dl>
      {row.unknownPayments > 0 ? (
        <p className={styles.note}>{whole(row.unknownPayments)} Of The Payments Came Without A Dollar Amount.</p>
      ) : null}
      <p className={styles.note}>
        {whole(row.payments)} {row.payments === 1 ? 'Payment' : 'Payments'}, {whole(row.screenouts)} Screened Out, {whole(row.reversals)} Taken Back, {whole(row.heldPayments)} Held
        {children}
      </p>
    </article>
  );
}

/** What each partner paid us, against the Diamonds players were given for it. */
export default function MicroTaskPartnerProfit({ pnl }) {
  if (!pnl) {
    return (
      <section className={styles.section}>
        <h2>Partner Profit</h2>
        <p role="alert">Partner Profit Could Not Be Read. The Payment Ledger Did Not Answer.</p>
      </section>
    );
  }
  const active = pnl.byProvider.filter((row) => row.payments + row.screenouts + row.reversals > 0);
  const quiet = pnl.byProvider.filter((row) => !active.includes(row)).map((row) => row.name);
  return (
    <section className={styles.section}>
      <h2>Partner Profit</h2>
      <p className={styles.note}>
        Since The First Payment. 100 Diamonds Cost Us $1.00. Held Diamonds Count As Owed. Streak Bonuses Are Not Included.
      </p>
      <div className={styles.partners}>
        {active.length > 0 ? <Money title="All Partners" row={pnl.totals} /> : null}
        {active.map((row) => (
          <Money key={row.provider} title={row.name} row={row}>
            . Players Get {Math.round(row.playerShare * 100)}% Of What It Pays
          </Money>
        ))}
        <article className={styles.partner}>
          <h3>Our Own Survey</h3>
          {pnl.survey ? (
            <dl>
              <div><dt>Partner Paid Us</dt><dd>Nothing, It Is Ours</dd></div>
              <div><dt>Surveys Paid</dt><dd>{whole(pnl.survey.rewardedCount)} Of {whole(pnl.survey.completedCount)}</dd></div>
              <div><dt>Diamonds Given</dt><dd>{whole(pnl.survey.diamondsPaid)}</dd></div>
              <div><dt>Referral Chips Given</dt><dd>{pnl.survey.referralChipsPaid === null ? 'Could Not Be Read' : whole(pnl.survey.referralChipsPaid)}</dd></div>
              <div className={styles.left}><dt>Cost To Us</dt><dd>{usd(pnl.survey.costUsd)}</dd></div>
            </dl>
          ) : <p role="alert">The Survey Could Not Be Read.</p>}
        </article>
      </div>
      {quiet.length > 0 ? <p className={styles.note}>No Payments Yet: {quiet.join(', ')}.</p> : null}
    </section>
  );
}
