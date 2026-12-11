import Head from 'next/head';
import Link from 'next/link';
import consoleStyles from '../../../src/components/admin/OperatorAdminSurface.module.css';
import styles from '../../../src/components/admin/RewardIntegrity.module.css';
import OperatorGlyph from '../../../src/components/admin/OperatorGlyph';
import useRewardIntegrity from '../../../src/hooks/useRewardIntegrity';
import {
  centralTime, financialNumber, financialUsd, finiteFinancialNumber, integrityVerdict, receiptCheckState,
} from '../../../src/lib/rewards/integrityPresentation.mjs';

function Metric({ label, value, unit = 'Diamonds', detail }) {
  return <div className={styles.metric}>
    <span className={styles.label}>{label}</span>
    <strong className={styles.value}>{financialNumber(value)}<span className={styles.unit}>{unit}</span></strong>
    {detail && <p className={styles.detail}>{detail}</p>}
  </div>;
}

function Section({ title, description, children, label }) {
  return <section className={`sd-panel ${styles.section}`} aria-label={label || title}>
    <div className={styles.sectionHeading}><div><h2>{title}</h2>{description && <p>{description}</p>}</div></div>
    {children}
  </section>;
}

function Badge({ state, children }) {
  return <span className={`${styles.badge} ${styles[state] || styles.unknown}`}>
    <OperatorGlyph kind={state === 'verified' ? 'check' : state === 'attention' ? 'alert' : 'clock'} size={16} />
    {children}
  </span>;
}

function Fact({ label, value }) { return <div><dt>{label}</dt><dd>{value}</dd></div>; }

export default function DiamondLiabilityDashboard() {
  const { data, status, error, stale, load } = useRewardIntegrity();
  const loading = status === 'loading';
  const integrity = data?.integrity;
  const verdict = integrityVerdict(integrity, stale);
  const checks = Array.isArray(integrity?.checks) ? integrity.checks : [];
  const coverage = Array.isArray(integrity?.coverage) ? integrity.coverage : [];
  const engines = Array.isArray(data?.budgets?.engines) ? data.budgets.engines : [];
  const topEarners = Array.isArray(data?.topEarners) ? data.topEarners : [];
  const notes = Array.isArray(data?.notes) ? data.notes : [];
  const flow = data?.flow;
  const circulation = data?.recirculation;

  return <>
    <Head><title>Reward Integrity | Smarter.Poker</title><meta name="robots" content="noindex,nofollow" /></Head>
    <main className={`${consoleStyles.surface} smarterdesign`}>
      <div className={styles.content}>
        <nav className={styles.toolbar} aria-label="Financial Tools">
          <Link href="/horses"><OperatorGlyph kind="back" />Back To Owner Console</Link>
          <Link href="/hub/diamond-store">Marketplace And My Wallet</Link>
        </nav>
        <header className={`sd-masthead ${styles.header}`}>
          <div className={styles.identity}>
            <span className={styles.mark}><OperatorGlyph kind="shield" size={30} /></span>
            <div><p className={styles.eyebrow}>Owner Financial Console</p><h1 className={styles.title}>Reward Integrity</h1>
              <p className={styles.subtitle}>Actual Diamond Receipts, Issuance And Recovery Evidence</p>
            </div>
          </div>
          <button type="button" className={styles.button} onClick={load} disabled={loading || status === 'signed-out' || status === 'denied'}>
            <OperatorGlyph kind="refresh" />{loading ? 'Reading Ledger...' : 'Refresh Evidence'}
          </button>
        </header>

        {status === 'signed-out' && <div className={styles.notice} role="status">
          <strong>Sign In To Continue.</strong> This Private Financial View Requires An Authorized Owner Or Administrator.{' '}
          <Link href="/auth/login?redirect=/hub/admin/diamond-liability">Sign In</Link>
        </div>}
        {status === 'denied' && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">
          <strong>Access Is Restricted.</strong> Your Current Account Does Not Have Permission To Read This Financial View.
        </div>}
        {loading && !data && <p className={styles.empty} role="status">Reading The Private Ledger...</p>}
        {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">
          <strong>Refresh Failed.</strong> {error}{data && ' The Previous Snapshot Is Shown Below And Is Not Current Verification.'}
        </div>}

        {data && <>
          <div className={styles.toolbar}>
            <Badge state={verdict.state}>{verdict.label}</Badge>
            <span className={styles.detail}>Read {centralTime(integrity?.checkedAt || data.generatedAt)}</span>
          </div>
          {stale && <div className={styles.notice} role="status">
            <strong>Saved Observation.</strong> Refresh Evidence To Check The Current Ledger. No Payment Is Initiated By This Page.
          </div>}
          <Section title="Receipt Reconciliation" description="Only Matched Wallet Credits Count As Paid. This Verdict Applies To The Sources And Time Window Listed Below.">
            <div className={styles.metrics}>
              <Metric label="Confirmed Unpaid Historical Cases" value={integrity?.outstandingEarned?.cases} unit="Cases" />
              <Metric label="Confirmed Unpaid Subtotal" value={integrity?.outstandingEarned?.diamonds} />
              <Metric label="Historical Cases Requiring Receipt Review" value={integrity?.outstandingEarned?.reviewCases} unit="Cases" />
              <Metric label="Receipt Checks Returned" value={checks.length || (Array.isArray(integrity?.checks) ? 0 : null)} unit="Checks" />
            </div>
            {integrity?.outstandingEarned?.totalComplete !== true && <p className={styles.notice} role="status">
              <strong>Full Historical Unpaid Total Is Unverified.</strong> The Confirmed Subtotal Excludes Cases With Incomplete Or Conflicting Receipt Evidence. Those Cases Remain Open For Review.
            </p>}
            {checks.length ? <ul className={styles.checks}>{checks.map((check, index) => <li className={styles.check} key={check.key || index}>
              <div><h3>{check.label || 'Unnamed Check'}</h3><p>{check.reason || 'No Additional Evidence Was Returned.'}</p></div>
              <div className={styles.checkCounts}>
                <Badge state={receiptCheckState(check, stale)}>
                  {stale ? 'Historical Check' : receiptCheckState(check) === 'verified' ? 'Checked' : receiptCheckState(check) === 'attention' ? 'Review' : 'Unknown'}
                </Badge>
                <strong>{financialNumber(check.count)} <span className={styles.unit}>Records</span></strong>
                {finiteFinancialNumber(check.diamonds) !== null && <span>{financialNumber(check.diamonds)} Diamonds</span>}
              </div>
            </li>)}</ul> : <p className={styles.empty}>Receipt Checks Could Not Be Verified From This Response.</p>}
            <details className={styles.help} open={verdict.state === 'unknown'}>
              <summary>Verification Coverage And Limits</summary>
              {coverage.length ? <ul className={styles.coverage}>{coverage.map((item, index) => <li key={index}>{item}</li>)}</ul>
                : <p>Coverage Was Not Returned. No System-Wide Health Claim Is Made.</p>}
              <p>Case Registration, Approval And Migration Installation Are Separate From Payment. A Recovery Closes Only When Its Immutable Receipt Matches The Earned Amount And Currency.</p>
            </details>
          </Section>

          <Section title="Diamond Supply And Flow" description="Ledger Credits, Debits And New Issuance Are Shown Separately. Transfers And Refunds Are Not Counted As Newly Earned Rewards.">
            <div className={styles.metrics}>
              <Metric label="Current Player Balances" value={data.outstanding?.diamonds} detail={`${financialNumber(data.outstanding?.users)} Accounts; ${financialUsd(data.outstanding?.usd)} At Catalog Value${data.outstanding?.truncated ? '. Partial Read, Total Is Unverified.' : '.'}`} />
              <Metric label="New Issuance, Last 24 Hours" value={flow?.issued24h} />
              <Metric label="New Issuance, Last 30 Days" value={flow?.issued30d} />
              <Metric label="Redemptions, Last 30 Days" value={flow?.redeemed30d} />
            </div>
            <ul className={styles.flowRows}>
              <li><span>All Wallet Credits, Last 30 Days</span><strong>{financialNumber(flow?.credits30d)} Diamonds</strong></li>
              <li><span>All Wallet Debits, Last 30 Days</span><strong>{financialNumber(flow?.debits30d)} Diamonds</strong></li>
              <li><span>Net Wallet Flow, Last 30 Days</span><strong>{financialNumber(flow?.netFlow30d)} Diamonds</strong></li>
              <li><span>Purchased Diamonds, Last 30 Days</span><strong>{financialNumber(flow?.purchased30d)} Diamonds</strong></li>
              <li><span>Reward Issuance, Last 30 Days</span><strong>{financialNumber(flow?.rewardIssued30d)} Diamonds</strong></li>
              <li><span>Refund Credits, Last 30 Days</span><strong>{financialNumber(flow?.refundCredits30d)} Diamonds</strong></li>
              <li><span>Incoming Transfers, Last 30 Days</span><strong>{financialNumber(flow?.transferCredits30d)} Diamonds</strong></li>
              <li><span>Outgoing Transfers And Wallet Moves, Last 30 Days</span><strong>{financialNumber(circulation?.transfers)} Diamonds</strong></li>
              <li><span>Gameplay Circulation, Last 30 Days</span><strong>{financialNumber(circulation?.recirculated)} Diamonds</strong></li>
              <li><span>Corrections And Reversals, Last 30 Days</span><strong>{financialNumber(circulation?.clawbacks)} Diamonds</strong></li>
              <li><span>Unclassified Outflow, Last 30 Days</span><strong>{financialNumber(circulation?.unclassified)} Diamonds</strong></li>
            </ul>
            {flow?.truncated && <p className={styles.notice}>This Ledger Read Is Partial. These Amounts Cannot Certify A Complete Reconciliation.</p>}
            <details className={styles.help}><summary>Outflow By Recorded Type</summary>
              {Array.isArray(circulation?.byType) && circulation.byType.length ? <ul className={styles.flowRows}>
                {circulation.byType.map((row, index) => <li key={`${row.type}-${index}`}><span>{row.type} ({row.bucket})</span><strong>{financialNumber(row.diamonds)} Diamonds</strong></li>)}
              </ul> : <p>No Classified Outflow Rows Were Returned.</p>}
            </details>
          </Section>

          <Section title="Reward Economy Forecast" description={`Calendar Month ${data.period || 'Unknown'}, America/Chicago. Plans Measure Actual Issuance Against Forecasts; A Forecast Does Not Withhold Earned Rewards.`}>
            {engines.length ? <div className={styles.cards}>{engines.map((engine, index) => <article className={styles.card} key={engine.engine || index}>
              <h3>{engine.engine || 'Unnamed Reward Source'}</h3>
              <dl className={styles.facts}>
                <Fact label="Planned Diamonds" value={finiteFinancialNumber(engine.budgetDiamonds) === null ? 'Not Set' : financialNumber(engine.budgetDiamonds)} />
                <Fact label="Recorded Issuance" value={financialNumber(engine.spentDiamonds)} />
                <Fact label="Remaining Plan" value={financialNumber(engine.remainingDiamonds)} />
                <Fact label="Plan Status" value={engine.planStatus === 'above_plan' ? 'Above Forecast' : engine.planStatus === 'within_plan' ? 'Within Forecast' : 'Plan Not Set'} />
              </dl>
            </article>)}</div> : <p className={styles.empty}>No Reward Forecast Rows Were Returned. Receipt Verification Is Shown Separately Above.</p>}
          </Section>

          <section className={`sd-panel ${styles.section}`} aria-label="Top Diamond Earners">
            <div className={styles.sectionHeading}><div><h2>Current Month Reward Cap Review</h2><p>Only Catalog Actions Count Toward This Review. A Flag Requires Investigation And Does Not Reverse A Credit.</p></div></div>
            {topEarners.length ? <div className={styles.cards}>{topEarners.map((earner, index) => <article className={styles.card} key={earner.userId || index}>
              <h3>{earner.username || `Account ${index + 1}`}</h3>
              <dl className={styles.facts}>
                <Fact label="Calendar Month Rewards" value={financialNumber(earner.periodDiamonds)} />
                <Fact label="Counted Toward Cap" value={financialNumber(earner.cappedDiamonds)} />
                <Fact label="Monthly Cap" value={financialNumber(earner.monthlyCap)} />
                <Fact label="Review State" value={earner.capStatus === 'review' ? 'Review Required' : earner.capStatus === 'within' ? 'Within Current Cap' : 'Unknown'} />
              </dl>
            </article>)}</div> : <p className={styles.empty}>No Current Month Earners Were Returned.</p>}
          </section>
          {notes.length > 0 && <Section title="Observation Notes"><ul className={styles.coverage}>{notes.map((note, index) => <li key={index}>{note}</li>)}</ul></Section>}
        </>}
      </div>
    </main>
  </>;
}
