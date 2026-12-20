import { VipClubClaim } from './VipClubClaim';
import Link from 'next/link';
import { VipGhost, vipKitStyles as k } from './VipKit';
import m from './VipManage.module.css';

export function vipHelpLink(reference) {
  const subject = reference ? 'VIP Membership Help - ' + reference : 'VIP Membership Help';
  return 'mailto:support@smarter.poker?subject=' + encodeURIComponent(subject);
}

export function VipMemberHistory({ accountId, history, formatDate, refresh, busy }) {
  const reference = history?.reference;
  const events = history?.events || [];
  const receipts = events.filter(row => row.kind === 'Signup' || row.kind === 'Renewal');
  const total = key => receipts.reduce((sum, row) => sum + row[key], 0);
  return (
    <section className={[k.kit, k.frame, m.panel, m.history].join(' ')} aria-labelledby="vip-history">
      <h2 id="vip-history" className={m.panelTitle}>Your VIP Benefits</h2>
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
          <p className={m.copy}>Rewards Confirmed On The Receipts Below</p>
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
                  {row.diamonds ? row.diamonds + ' Diamonds Posted' : 'Diamonds Unconfirmed'}
                  {' · '}
                  {row.chips ? row.chips + ' Chips Posted' : 'Chips Unconfirmed'}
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
              {row.chips !== undefined && (!row.diamonds || (!row.chips && !row.followUp)) && (
                <a href={vipHelpLink(reference)}>Ask Support To Check This Reward</a>
              )}
            </div>
          </li>
        ))}
      </ol>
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
