import { VIP_CANCEL_REASONS, vipCancelTerms } from '../../lib/store/vipCancelTerms.mjs';
import { VipCta, VipGhost, vipKitStyles as k } from './VipKit';
import { vipHelpLink } from './VipMemberHistory';
import m from './VipManage.module.css';

/**
 * The one cancel screen: what is kept, what stops, an optional reason, and the
 * two buttons. The buttons sit in a bar that is always on screen, so Cancel VIP
 * is visible the moment this opens, whatever the phone's height, and one tap on
 * it cancels. The reason is never required and never stands in front of it.
 */
export function VipCancelBody({ membership, reason, details, detailsMaxLength, busy, error, onReason, onDetails, onKeep, onCancel }) {
  const terms = vipCancelTerms(membership);
  return (
    <>
      <div className={`${k.dialogBody} ${m.dialogBody}`}>
        <p id="vip-action-copy" className={k.dialogLead}>{terms.lead}</p>
        <div className={m.cancelFacts}>
          <section>
            <h3>{terms.keepTitle}</h3>
            <ul>{terms.keep.map((line) => <li key={line}>{line}</li>)}</ul>
          </section>
          <section>
            <h3>{terms.stopTitle}</h3>
            <ul>{terms.stop.map((line) => <li key={line}>{line}</li>)}</ul>
          </section>
        </div>
        {terms.note && <p className={m.dialogNote}>{terms.note}</p>}
        <label className={m.label} htmlFor="cancel-reason">Why Are You Leaving? (Optional)</label>
        <select id="cancel-reason" className={m.field} value={reason} onChange={(event) => onReason(event.target.value)}>
          {VIP_CANCEL_REASONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {reason === 'technical_issues' && (
          <a className={m.helpLink} href={vipHelpLink(membership.history?.reference)}>Get Technical Support</a>
        )}
        <label className={m.label} htmlFor="cancel-details">Anything We Should Know? (Optional)</label>
        <textarea id="cancel-details" className={m.field} value={details} maxLength={detailsMaxLength} rows={2}
          onChange={(event) => onDetails(event.target.value)} />
      </div>
      <div className={m.cancelBar}>
        {error && <p className={`${m.notice} ${m.noticeError}`} role="alert">{error}</p>}
        <div className={k.dialogPair}>
          <VipCta disabled={busy} onClick={onCancel}>{busy ? 'Canceling…' : 'Cancel VIP'}</VipCta>
          <VipGhost disabled={busy} onClick={onKeep}>Keep VIP</VipGhost>
        </div>
      </div>
    </>
  );
}
