/**
 * VIP Funnel - free week to $20 renewal, and diamond checkouts, by week of
 * first seat. Read only. Every figure comes from GET /api/horses/vip-funnel;
 * the words and arithmetic are in vipFunnelModel.js.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { VipMasthead } from '../vip/VipKit';
import {
  CHECKOUTS, EXITS, STAGES, NOT_MEASURED, cancelReasonRows, chicagoText, countText, isMeasured,
  stageNote, targetView, weekText,
} from './vipFunnelModel';
import styles from './VipFunnel.module.css';

const WEEK_COLUMNS = [...STAGES, ...EXITS];
const cx = (...names) => names.filter(Boolean).join(' ');

function Figure({ value, className = '' }) {
  return <strong className={cx(isMeasured(value) ? styles.figure : styles.unmeasured, className)}>{countText(value)}</strong>;
}

function Well({ label, value, note, step, tone }) {
  return (
    <div className={cx(styles.well, tone && styles[tone])} data-measured={isMeasured(value)}>
      {step ? <span className={styles.step} aria-hidden="true">{step}</span> : null}
      <span className={styles.label}>{label}</span>
      <Figure value={value} />
      {note ? <span className={styles.note}>{note}</span> : null}
    </div>
  );
}

function Section({ title, aside, children, id }) {
  return (
    <section className={styles.frame} aria-labelledby={id}>
      <div className={styles.head}>
        <h2 id={id} className={styles.title}>{title}</h2>
        {aside ? <span className={styles.aside}>{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Target({ report }) {
  const view = targetView(report);
  return (
    <Section id="vip-funnel-target" title="Free Week Target" aside={`${view.goal}% Within ${view.days} Days`}>
      <div className={styles.target}>
        <div className={styles.targetRead}>
          <strong className={view.measured ? styles.targetFigure : styles.targetPending}>{view.value}</strong>
          {view.measured ? <span className={view.met ? styles.met : styles.missed}>{view.met ? 'Target Met' : 'Below Target'}</span> : null}
        </div>
        <div className={styles.targetBody}>
          <p className={styles.targetRule}>{view.goal}% Of Finished Free Weeks Pay $1 Within {view.days} Days</p>
          <div className={styles.gauge} role="img" aria-label={`${view.value}. The Target Is ${view.goal}%.`}>
            <span className={styles.gaugeFill} style={{ width: `${view.fill}%` }} />
            <span className={styles.gaugeMark} />
          </div>
          <div className={styles.gaugeScale} aria-hidden="true"><span>0%</span><span>{view.goal}% Target</span><span>{view.goal * 2}%</span></div>
          <p className={styles.note}>{view.note}</p>
        </div>
      </div>
    </Section>
  );
}

function Reasons({ reasons, total }) {
  const rows = cancelReasonRows(reasons);
  return (
    <div className={styles.reasons}>
      <span className={styles.label}>Why They Cancelled</span>
      {rows.length ? (
        <ul className={styles.reasonList}>
          {rows.map((row) => (
            <li key={row.key}><span>{row.label}</span><strong>{countText(row.count)}</strong></li>
          ))}
        </ul>
      ) : <span className={styles.note}>{total > 0 ? 'No Reason Given' : 'Nobody Has Cancelled'}</span>}
    </div>
  );
}

function Cell({ value }) {
  return <td className={isMeasured(value) ? (value === 0 ? styles.zero : styles.cell) : styles.pending}>{countText(value)}</td>;
}

function WeekTable({ weeks, total }) {
  const line = (row, label, isTotal) => (
    <tr key={label} className={isTotal ? styles.totalRow : undefined}>
      <th scope="row">{label}</th>
      {WEEK_COLUMNS.map((column) => <Cell key={column.key} value={row[column.key]} />)}
      {CHECKOUTS.map((column) => <Cell key={column.key} value={row.checkouts?.[column.key]} />)}
    </tr>
  );
  return (
    <div className={styles.tableWell}>
      <table className={styles.table}>
        <caption className={styles.srOnly}>VIP Funnel And Diamond Checkouts By Week Of First Seat</caption>
        <thead>
          <tr className={styles.groups}>
            <td />
            <th scope="colgroup" colSpan={WEEK_COLUMNS.length}>People</th>
            <th scope="colgroup" colSpan={CHECKOUTS.length}>Diamond Checkouts</th>
          </tr>
          <tr>
            <th scope="col">Week Of First Seat</th>
            {WEEK_COLUMNS.map((column) => <th scope="col" key={column.key}>{column.short}</th>)}
            {CHECKOUTS.map((column) => <th scope="col" key={column.key}>{column.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {line(total, 'Total', true)}
          {weeks.map((row) => line(row, weekText(row.week), false))}
        </tbody>
      </table>
    </div>
  );
}

function WeekList({ weeks }) {
  return (
    <div className={styles.weekList}>
      {weeks.map((row, index) => (
        <details key={row.week || 'none'} className={styles.weekItem} open={index === 0}>
          <summary>
            <span className={styles.weekName}>{weekText(row.week)}</span>
            <span className={styles.weekPeek}><b>{countText(row.paid_intro)}</b> Paid $1</span>
            <span className={styles.weekPeek}><b>{countText(row.checkouts?.opened)}</b> Checkouts</span>
          </summary>
          <dl className={styles.weekRows}>
            {WEEK_COLUMNS.map((column) => (
              <div key={column.key}><dt>{column.label}</dt><dd className={isMeasured(row[column.key]) ? undefined : styles.pendingText}>{countText(row[column.key])}</dd></div>
            ))}
            {cancelReasonRows(row.cancel_reasons).map((reason) => (
              <div key={reason.key} className={styles.subRow}><dt>{reason.label}</dt><dd>{countText(reason.count)}</dd></div>
            ))}
            <div className={styles.weekSplit}><dt>Diamond Checkouts</dt><dd /></div>
            {CHECKOUTS.map((column) => {
              const value = row.checkouts?.[column.key];
              return <div key={column.key}><dt>{column.label}</dt><dd className={isMeasured(value) ? undefined : styles.pendingText}>{countText(value)}</dd></div>;
            })}
          </dl>
        </details>
      ))}
    </div>
  );
}

const METHOD = [
  ['Who Is Counted', 'Real People Only. Horses, Test Accounts And Staff Addresses Are Left Out By The Same List The Signup And Retention Reports Use.'],
  ['Week', 'Monday To Sunday, Central Time, By The First Seat A Player Ever Took. The Free Week Starts At That Seat. A Player Who Paid Before Sitting Down Is Under No Seat Yet.'],
  ['Used A Gated Feature', 'A Rabbit Hunt, A Time Bank Or A Throwable Used During The Free Week.'],
  ['Saw The $1 Offer', 'A Signed-In Player Who Had The $1 Price On Screen. Recorded Once A Day At Most, With Nothing But The Player.'],
  ['Failed To Renew', 'The $20 Charge Did Not Go Through And The Member Did Not Choose To Leave.'],
  ['Diamond Checkouts', 'Each Checkout Opened, Under The Week Its Buyer First Sat Down. No Reason Recorded Are The Ones That Ended Before Reasons Were Kept.'],
  [NOT_MEASURED, 'Nothing Has Recorded This Stage. It Is Not A Zero.'],
];

export function VipFunnelView({ report, loading = false, error = '', onRefresh }) {
  const total = report?.total || null;
  const weeks = report?.weeks || [];
  const checkouts = total?.checkouts || {};
  return (
    <div className={styles.page}>
      <VipMasthead parent="Staff Console" title="VIP Funnel" helpHref="#vip-funnel-method" helpLabel="How Each VIP Funnel Number Is Counted" />
      <div className={styles.bar}>
        <span className={styles.asOf} role="status">
          {loading ? 'Reading The Funnel' : report ? `As Of ${chicagoText(report.as_of, true)}` : 'No Reading Yet'}
        </span>
        <button type="button" className={styles.refresh} onClick={onRefresh} disabled={loading}>Refresh</button>
      </div>
      {error ? <div className={styles.error} role="alert">{error}{report ? ' The Figures Below Are From The Last Reading.' : ''}</div> : null}
      {report && !total ? <div className={styles.frame}><p className={styles.targetRule}>Nobody Has Entered The Funnel Yet.</p></div> : null}
      {total ? (
        <>
          <Target report={report} />
          <Section id="vip-funnel-stages" title="Free Week To Renewal" aside={`${countText(report.context?.real_people)} Real People On The Platform`}>
            <div className={styles.stages}>
              {STAGES.map((stage, index) => (
                <Well key={stage.key} step={index + 1} label={stage.label} value={total[stage.key]} note={stageNote(stage.key, report)} />
              ))}
            </div>
            <div className={styles.exits}>
              <Well tone="exit" label="Failed To Renew" value={total.renewal_failed} note={stageNote('renewal_failed', report)} />
              <Well tone="exit" label="Cancelled" value={total.cancelled} note={total.cancelled > 0 ? 'VIP Runs To The End Of The Paid Month' : 'Of Everyone Who Paid $1'} />
              <Reasons reasons={total.cancel_reasons} total={total.cancelled} />
            </div>
          </Section>
          <Section id="vip-funnel-checkouts" title="Diamond Checkouts" aside={`${countText(report.context?.checkout_buyers)} People`}>
            <div className={styles.checkouts}>
              {CHECKOUTS.map((item) => (
                <Well key={item.key} label={item.label} value={checkouts[item.key]} />
              ))}
            </div>
          </Section>
          <Section id="vip-funnel-weeks" title="By Week Of First Seat" aside={`${countText(weeks.filter((row) => row.week).length)} Weeks`}>
            <WeekTable weeks={weeks} total={total} />
            <WeekList weeks={weeks} />
          </Section>
        </>
      ) : null}
      <Section id="vip-funnel-method" title="How Each Number Is Counted">
        <dl className={styles.method}>
          {METHOD.map(([term, text]) => <div key={term}><dt>{term}</dt><dd>{text}</dd></div>)}
        </dl>
      </Section>
    </div>
  );
}

export default function VipFunnelPanel({ authFetch }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  useEffect(() => () => { sequence.current += 1; }, []);
  const load = useCallback(async () => {
    const current = ++sequence.current;
    setLoading(true);
    setError('');
    try {
      const body = await authFetch('/api/horses/vip-funnel');
      if (current === sequence.current) setReport(body?.report || null);
    } catch (readError) {
      if (current === sequence.current) setError(readError?.message || 'The VIP Funnel Could Not Be Read. Try Again.');
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, [authFetch]);
  useEffect(() => { load(); }, [load]);
  return <VipFunnelView report={report} loading={loading} error={error} onRefresh={load} />;
}
