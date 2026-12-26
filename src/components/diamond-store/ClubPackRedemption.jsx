import { useEffect, useRef, useState } from 'react';
import supabase from '../../lib/supabase';
import { getVerifiedCheckoutAuthorization } from '../../lib/store/checkoutAuthorization';
import { packReview, grantMatches } from '../../lib/store/diamondOffers.mjs';
import css from './DiamondCollections.module.css';

// Read the purchase snapshot only when requested. A list of receipts must not
// fan out into one inventory request per row.
export default function ClubPackRedemption({ account, club, purchase }) {
  const [review, setReview] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const active = useRef(null);
  useEffect(() => () => active.current?.abort(), []);

  async function check(confirm) {
    if (active.current || done) return;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort(), 20000);
    setBusy(true);
    setMessage('');
    try {
      if (!(await getVerifiedCheckoutAuthorization(account, { signal }))) throw Error('Session');
      const { data, error } = await supabase
        .from('club_shop_inventory')
        .select('id,status,grant_snapshot')
        .eq('user_id', account)
        .eq('club_id', club)
        .eq('purchase_id', purchase.id)
        .eq('item_id', purchase.item_id)
        .abortSignal(signal)
        .maybeSingle();
      if (error || !data || !(await getVerifiedCheckoutAuthorization(account, { signal })))
        throw Error('Inventory');
      if (data.status === 'redeemed' || data.status === 'refunded') {
        setDone(true);
        setReview(null);
        setMessage(data.status === 'redeemed' ? 'Redeemed' : 'Refunded');
        return;
      }
      const pack = packReview(data);
      if (!pack) throw Error('Missing Grant');
      if (!confirm || pack.id !== review?.id || pack.label !== review?.label) {
        setReview(pack);
        return;
      }
      const result = await supabase.rpc('fn_redeem_shop_item', {
        p_inventory_id: pack.id,
      }).abortSignal(signal);
      if (result.error || !grantMatches(pack, result.data) ||
          !(await getVerifiedCheckoutAuthorization(account, { signal }))) throw Error('Grant');
      setDone(true);
      setReview(null);
      setMessage('Redeemed · ' + pack.label);
    } catch {
      setReview(null);
      setMessage('Check Inventory Again Before Redeeming. No New Purchase Is Needed.');
    } finally {
      clearTimeout(timer);
      active.current = null;
      setBusy(false);
    }
  }

  return (
    <div className={css.redemption}>
      {message && <span role="status">{message}</span>}
      {review && <span>{review.label} · No Refund After Redemption</span>}
      {!done && (
        <button type="button" className={css.action} disabled={busy} onClick={() => check(!!review)}>
          {busy ? 'Verifying...' : review ? 'Confirm Redemption' : 'Check & Redeem'}
        </button>
      )}
      {review && (
        <button type="button" className={css.action} disabled={busy} onClick={() => setReview(null)}>
          Cancel
        </button>
      )}
    </div>
  );
}
