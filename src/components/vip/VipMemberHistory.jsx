import { VipClubClaim } from './VipClubClaim';
import { vipHistoryCsv } from '../../lib/store/vipMemberTools.mjs';
import Link from 'next/link';
import { VipGhost, vipKitStyles as k } from './VipKit';
import m from './VipManage.module.css';

export function vipHelpLink(reference, item, benefit) {
  const subject = reference ? 'VIP Membership Help - ' + reference : 'VIP Membership Help';
  const context = item && benefit ? ' - ' + benefit + ' - ' + item.kind + ' ' + item.at.slice(0, 10) : '';
  return 'mailto:support@smarter.poker?subject=' + encodeURIComponent(subject + context);
}

export function VipMemberHistory({ accountId, history, formatDate, refresh, busy }) {
  const reference = history?.reference;
  // An incomplete history response must not take down billing controls.
  const events = Array.isArray(history?.events) ? history.events : [];
  const billing = history?.billing;
  const invoicesAvailable = Array.isArray(billing?.invoices);
  const csv = vipHistoryCsv({ events, billing: invoicesAvailable ? billing : null });
  const days = billing?.currentSince ? Math.floor((Date.now() - Date.parse(billing.currentSince)) / 86400000) : null;
  const receipts = events.filter(row => row.kind === 'Signup' || row.kind === 'Renewal');
  const total = key => receipts.reduce((sum, row) => sum + row[key], 0);
  return (
    <section className={[k.kit, k.frame, m.panel, m.history].join(' ')} aria-labelledby="vip-history">
      <h2 id="vip-history" className={m.panelTitle}>Your VIP Benefits</h2>
      {(history?.originalSignup || billing?.subscriptionStart || billing?.currentSince) && (
        <dl className={m.readouts}>
          {history.originalSignup && <div><dt>First $1 Signup</dt><dd>{formatDate(history.originalSignup)}</dd></div>}
          {billing?.subscriptionStart && <div><dt>Card Plan Started</dt><dd>{formatDate(billing.subscriptionStart)}</dd></div>}
          {days !== null && (
            <div><dt>Continuous Paid Coverage</dt>
              <dd>{days < 1 ? 'Started Today' : 'At Least ' + days + (days === 1 ? ' Day' : ' Days')}</dd>
              <p className={m.finePrint}>Verified Since {formatDate(billing.currentSince)}</p>
            </div>
          )}
        </dl>
      )}
      {history?.signupAnniversary > 0 && (
        <p className={m.notice}>
          Happy VIP Anniversary! You First Signed Up {history.signupAnniversary}{' '}
          {history.signupAnniversary === 1 ? 'Year' : 'Years'} Ago Today.
        </p>
      )}
      {(!history || history.partial) && (
        <p role="status" className={m.notice}>
          Some History Is Unavailable. Refresh To Check Again. Please Do Not Pay Twice.
        </p>
      )}
      {receipts.length > 0 && (
        <>
          <p className={m.copy}>Rewards Listed On These Receipts. Use Check Missing Rewards Above To Verify Your Current Payment Against Your Wallet.</p>
          <dl className={m.readouts}>
            <div><dt>Promo Chips</dt><dd>{total('chips').toLocaleString('en-US')}</dd></div>
            <div><dt>Diamonds</dt><dd>{total('diamonds').toLocaleString('en-US')}</dd></div>
          </dl>
        </>
      )}
      {history?.usage && (
        <div>
          <h3 className={m.activityTitle}>Table Tools Used This Month (UTC)</h3>
          <p className={m.copy}>
            {history.usage.map(item => item.count + ' ' + item.label).join(' · ') ||
              'No Table Tool Use Recorded Yet.'}
          </p>
        </div>
      )}
      {(history?.billingUnavailable || (billing && !invoicesAvailable)) && (
        <p className={m.notice} role="status">Stripe Invoices Are Temporarily Unavailable. Refresh To Try Again.</p>
      )}
      {invoicesAvailable && (
        <details className={m.invoices}>
          <summary className={m.activityTitle}>Recent Card Invoices ({billing.invoices.length})</summary>
          <p className={m.copy}>Most Recent Card Subscription. Amounts Before Refunds Unless Marked Due.</p>
          {billing.partial && <p className={m.copy}>Only A Partial History Is Available Here.</p>}
          {billing.invoices.length === 0 && <p className={m.copy}>No Invoices To Display.</p>}
          <ol className={m.timeline}>
            {billing.invoices.map((item, index) => (
              <li key={item.date + index}>
                <time dateTime={item.date}>{formatDate(item.date)}</time>
                <div>
                  <strong>{item.status} · ${(item.cents / 100).toFixed(2)}{item.status === 'Open' ? ' Due' : ''}</strong>
                  {item.pdf && <a href={item.pdf} target="_blank" rel="noreferrer noopener"
                    aria-label={'Open Invoice PDF For ' + formatDate(item.date) + ' In A New Tab'}>Open Invoice PDF</a>}
                </div>
              </li>
            ))}
          </ol>
        </details>
      )}
      {csv && <a download="vip-history.csv" href={'data:text/csv;charset=utf-8,' + encodeURIComponent(csv)}>
        Download Displayed History (CSV)
      </a>}
      <h3 className={m.activityTitle}>Recent Membership Activity</h3>
      {history && !history.partial && events.length === 0 && (
        <p className={m.copy}>No Membership Activity Recorded Yet.</p>
      )}
      <ol className={m.timeline}>
        {events.map((row, index) => (
          <li key={[row.at, row.kind, index].join('-')}>
            <time dateTime={row.at}>{formatDate(row.at)}</time>
            <div>
              <strong>{row.kind}
                {Number.isSafeInteger(row.cents) && row.cents > 0 &&
                  ' · ' + (row.cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })}
              </strong>
              {row.chips !== undefined && (
                <p className={m.copy}>
                  {row.diamonds ? row.diamonds + ' Diamonds Recorded' : 'Diamonds Unconfirmed'}
                  {' · '}
                  {row.chips ? row.chips + ' Chips Recorded' : 'Chips Unconfirmed'}
                </p>
              )}
              {row.club && <p className={m.copy} data-user-content="true">{row.club}</p>}
              {row.followUp === 'phone' && (
                <Link href="/hub/verify-phone?choice=phone">Verify Phone For Signup Chips</Link>
              )}
              {row.followUp === 'club' && (
                <>
                  <VipClubClaim accountId={accountId} />
                  <p className={m.copy}>If You Already Requested Access, Wait For Club Approval Or Contact Support.</p>
                </>
              )}
              {row.kind.endsWith('Payment Reversed') && (
                <a href={vipHelpLink(reference)}>Ask Support About This Reversal</a>
              )}
              {row.chips !== undefined && (
                <>
                  {!row.diamonds && <a href={vipHelpLink(reference, row, 'Diamonds')}>Report Missing Diamonds</a>}
                  {!row.chips && <a href={vipHelpLink(reference, row, 'Chips')}>Report Missing Chips</a>}
                  <details>
                    <summary>Question About This Receipt?</summary>
                    <a href={vipHelpLink(reference, row, 'VIP Access')}>Report Missing VIP Access</a>
                    {row.diamonds > 0 && <a href={vipHelpLink(reference, row, 'Diamonds')}>Ask About Recorded Diamonds</a>}
                    {row.chips > 0 && <a href={vipHelpLink(reference, row, 'Chips')}>Ask About Recorded Chips</a>}
                  </details>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className={m.finePrint}>
        Missing A Payment From The Last 48 Hours?{' '}
        <Link href="/hub/vip-membership#vip-checkout-recovery">Find My VIP Checkout</Link>{' '}
        For Older Purchases, Check Your Order History Or Contact VIP Support.
      </p>
      <div className={m.actions}>
        <VipGhost onClick={refresh} disabled={busy}>Refresh Membership</VipGhost>
        <VipGhost href={reference ? '/hub/diamond-store/orders/' + reference + '?source=vip'
          : '/hub/diamond-store/orders'}>{reference ? 'View VIP Order' : 'View Order History'}</VipGhost>
      </div>
      <p className={m.finePrint}>
        <a href={vipHelpLink(reference)}>Contact VIP Support</a>
        {reference && <> · Order Reference <span data-preserve-case="true" data-user-content="true">{reference}</span></>}
        <br />Never Send Card Details Or Security Codes.
      </p>
    </section>
  );
}
