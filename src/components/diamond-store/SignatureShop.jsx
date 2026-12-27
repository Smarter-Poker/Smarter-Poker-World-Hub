import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { getVerifiedCheckoutAuthorization } from '../../lib/store/checkoutAuthorization';
import { boundedCommerceFetch } from '../../lib/store/boundedCommerceFetch';
import { getAuthUser } from '../../lib/authUtils';
import {
  pendingSignatureOrder,
  clearSignatureIntent,
  confirmedSignatureOrder,
  isDesign,
  isEngraving,
  signatureDesigns,
  signatureIntent,
  signaturePrice,
  validSignatureCatalog,
} from '../../lib/store/signatureShop.mjs';
import css from './SignatureShop.module.css';

const path = '/api/store/signature-shop';
const designs = Object.keys(signatureDesigns);
async function request(account, suffix = '', order, signal) {
  const session = await getVerifiedCheckoutAuthorization(account, { signal });
  if (!session) throw Error('Session Changed');
  const response = await boundedCommerceFetch(path + suffix, {
    method: order ? 'POST' : 'GET',
    signal,
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + session.accessToken,
      ...(order ? { 'Content-Type': 'application/json' } : {}),
    },
    body: order ? JSON.stringify({ ...order, account }) : undefined,
  });
  if (getAuthUser()?.id !== account) throw Error('Session Changed');
  return response;
}

export default function SignatureShop({ account, ...props }) {
  return account ? <Collection key={account} account={account} {...props} /> : null;
}
function Collection({ account, query = '', balance, onRefresh }) {
  const [catalog, setCatalog] = useState(null);
  const [revision, setRevision] = useState(0);
  const [items, setItems] = useState([]);
  const [letters, setLetters] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const slot = 'signature-cart:' + account;
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const ctrl = new AbortController();
    async function load() {
      const response = await request(account, '', null, ctrl.signal);
      const data = await response.json();
      if (!response.ok || !validSignatureCatalog(data, account) || !data.previews)
        throw Error('Shop Unavailable');
      if (ctrl.signal.aborted) return;
      setCatalog(data);
      try {
        const pending = pendingSignatureOrder(localStorage, account);
        if (pending) {
          const keys = Object.keys(pending.cart);
          if (keys.every((k) => !data.owned[k] && data.prices[k] === pending.cart[k])) {
            setItems(keys);
            setLetters(pending.engraving);
            setMessage('No Receipt Found Yet. Review The Same Cart Before Retrying.');
            return;
          }
          if (
            confirmedSignatureOrder({ ...data, requestId: pending.requestId }, account, pending)
          ) {
            setMessage('Order Confirmed. Your Avatars Are Ready To Download.');
          }
          clearSignatureIntent(localStorage, account, pending);
        }
        const saved = JSON.parse(sessionStorage.getItem(slot));
        if (Array.isArray(saved?.items)) {
          setItems(designs.filter((sku) => saved.items.includes(sku) && !data.owned[sku]));
          if (isEngraving(saved.letters)) setLetters(saved.letters);
        }
      } catch {
        /* A cart can also be assembled in memory. */
      }
    }
    load().catch(() => {
      if (!ctrl.signal.aborted) setCatalog(false);
    });
    return () => {
      ctrl.abort();
      alive.current = false;
    };
  }, [account, revision, slot]);

  useEffect(() => {
    if (!isEngraving(letters) || !items.length) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await request(
          account,
          '?preview=' + encodeURIComponent(letters),
          null,
          ctrl.signal
        );
        const sample = await response.json();
        if (
          !response.ok ||
          sample.account !== account ||
          !designs.every((k) => sample.previews?.[k])
        )
          throw Error('No Preview');
        if (!ctrl.signal.aborted) setPreview({ letters, images: sample.previews });
      } catch {
        if (!ctrl.signal.aborted) setPreview({ letters, error: true });
      }
    }, 300);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [account, letters, items.length, revision]);

  function edit(next, initials = letters) {
    setItems(next);
    setLetters(initials);
    setMessage('');
    try {
      sessionStorage.setItem(slot, JSON.stringify({ items: next, letters: initials }));
    } catch {
      /* In-memory cart. */
    }
  }
  function reload() {
    setCatalog(null);
    setPreview(null);
    setRevision((n) => n + 1);
  }

  async function download(sku) {
    if (lock.current || !isDesign(sku) || !catalog.owned[sku]) return;
    lock.current = true;
    setBusy(sku);
    setMessage('');
    try {
      const response = await request(account, '?art=' + encodeURIComponent(sku));
      if (!response.ok || response.headers.get('Content-Type') !== 'image/png')
        throw Error('Missing Avatar');
      const file = await response.blob();
      if (!alive.current || getAuthUser()?.id !== account) return;
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'smarter-' + sku + '.png';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMessage('Download Started. You Can Download This Avatar Again Here.');
    } catch {
      setMessage('Download Unavailable. Your Avatar Is Still Yours. Try Again.');
    } finally {
      lock.current = false;
      setBusy('');
    }
  }

  const available = Number.isSafeInteger(balance) && balance >= 0 ? balance : catalog?.balance;
  const previewReady = preview?.letters === letters && !!preview?.images;
  const total = items.reduce((sum, k) => sum + (catalog?.prices?.[k] || 0), 0);
  async function checkout(event) {
    event.preventDefault();
    if (lock.current || !previewReady || !items.length || total > available) return;
    lock.current = true;
    setBusy('checkout');
    setMessage('');
    try {
      const cart = Object.fromEntries(items.map((k) => [k, catalog.prices[k]]));
      const order = signatureIntent(localStorage, account, cart, letters, () =>
        crypto.randomUUID()
      );
      const response = await request(account, '', order);
      const data = await response.json();
      if (!alive.current || getAuthUser()?.id !== account) return;
      if (response.status === 409 && data.refusal) {
        clearSignatureIntent(localStorage, account, order);
        Promise.resolve()
          .then(() => onRefresh?.())
          .catch(() => {});
        setMessage('Your Cart Or Balance Changed. Review Your Updated Prices And Purchases.');
        reload();
        return;
      }
      if (response.status === 403) {
        clearSignatureIntent(localStorage, account, order);
        setMessage(data.error || 'Verify Your Email To Check Out.');
        return;
      }
      if (!response.ok || !confirmedSignatureOrder(data, account, order))
        throw Error('Unconfirmed');
      clearSignatureIntent(localStorage, account, order);
      setCatalog(data);
      edit([], '');
      setPreview(null);
      setMessage(
        'Order Confirmed • ' + signaturePrice(total) + ' • Your Avatars Are Ready To Download.'
      );
      Promise.resolve()
        .then(() => onRefresh?.())
        .catch(() => setMessage('Order Confirmed. Refresh To Check Your Balance.'));
    } catch {
      setMessage('Unable To Confirm Your Order. Checking Your Purchases.');
      reload();
    } finally {
      lock.current = false;
      setBusy('');
    }
  }

  const visible = designs.filter((k) =>
    ('signature avatar shop exclusives ' + signatureDesigns[k])
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  );
  if (!visible.length && !items.length) return null;
  return (
    <section className={css.signature} aria-label="Shop Exclusives">
      <div className={css.heading}>
        <h3>Shop Exclusives</h3>
        <span>Signature Avatars</span>
      </div>
      <p>Engrave Your Initials On A 1,200 × 1,200 PNG. Download It Anytime.</p>
      {message && (
        <p role="status" className={css.message}>
          {message}
        </p>
      )}
      {catalog === null ? (
        <p role="status">Loading Your Prices...</p>
      ) : !catalog ? (
        <p role="alert">
          Prices Unavailable.{' '}
          <button type="button" onClick={reload}>
            Try Again
          </button>
        </p>
      ) : (
        <>
          <div className={css.gallery}>
            {visible.map((sku) => {
              const owned = catalog.owned[sku];
              const selected = items.includes(sku);
              const action = owned
                ? busy === sku
                  ? 'Preparing PNG...'
                  : 'Download PNG'
                : selected
                  ? 'Remove From Cart'
                  : 'Add To Cart';
              return (
                <button
                  type="button"
                  className={css.product}
                  key={sku}
                  disabled={!!busy}
                  aria-label={
                    signatureDesigns[sku] +
                    ', ' +
                    action +
                    ', ' +
                    signaturePrice(owned ? owned.paid : catalog.prices[sku])
                  }
                  onClick={() =>
                    owned
                      ? download(sku)
                      : edit(selected ? items.filter((k) => k !== sku) : [...items, sku])
                  }
                >
                  <img
                    src={selected && previewReady ? preview.images[sku] : catalog.previews[sku]}
                    alt=""
                    width="240"
                    height="240"
                  />
                  <strong>{signatureDesigns[sku]}</strong>
                  <span>
                    {owned
                      ? 'Owned • ' + owned.engraving
                      : catalog.lifetime
                        ? 'Lifetime VIP'
                        : 'Custom Avatar'}
                  </span>
                  <b>
                    {owned
                      ? 'Paid ' + signaturePrice(owned.paid)
                      : signaturePrice(catalog.prices[sku])}
                  </b>
                  <span className={css.action} data-secondary={selected}>
                    {action}
                  </span>
                </button>
              );
            })}
          </div>
          {items.length > 0 && (
            <form className={css.cart} onSubmit={checkout} aria-label="Signature Cart">
              <h4>Signature Cart ({items.length})</h4>
              {items.map((k) => (
                <div key={k} className={css.line}>
                  <img
                    src={previewReady ? preview.images[k] : catalog.previews[k]}
                    width="56"
                    height="56"
                    alt=""
                  />
                  <span>{signatureDesigns[k]}</span>
                  <b>{signaturePrice(catalog.prices[k])}</b>
                  <button
                    type="button"
                    disabled={!!busy}
                    aria-label={'Remove ' + signatureDesigns[k]}
                    onClick={() => edit(items.filter((i) => i !== k))}
                  >
                    Remove
                  </button>
                </div>
              ))}
              <label>
                Initials For These Avatars
                <input
                  value={letters}
                  placeholder="1 To 4 Letters Or Numbers"
                  pattern="[A-Z0-9]{1,4}"
                  maxLength={4}
                  required
                  autoComplete="off"
                  spellCheck={false}
                  disabled={!!busy}
                  onChange={(e) =>
                    edit(items, e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                  }
                />
              </label>
              <p>
                {!letters ? (
                  'Enter Your Initials To See A Preview.'
                ) : previewReady ? (
                  'Check The Engraving. Initials Are Permanent After Checkout.'
                ) : preview?.error && preview.letters === letters ? (
                  <button type="button" onClick={reload}>
                    Retry Preview
                  </button>
                ) : (
                  'Preparing Your Preview...'
                )}
              </p>
              <div className={css.summary}>
                <strong>Total {signaturePrice(total)}</strong>
                <span>
                  {catalog.lifetime
                    ? 'Lifetime VIP • No Charge'
                    : available.toLocaleString() + ' Diamonds Available'}
                </span>
                {total > available ? (
                  <Link href="/hub/diamond-store">Get Diamonds</Link>
                ) : (
                  <button type="submit" className={css.action} disabled={!!busy || !previewReady}>
                    {busy === 'checkout'
                      ? 'Checking Out...'
                      : 'Check Out • ' + signaturePrice(total)}
                  </button>
                )}
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}
