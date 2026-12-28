import { useEffect, useRef, useState } from 'react';
import {
  betterTimeBank,
  diamondOffers,
  pendingPurchase,
  purchaseIntent,
  verifiedReceipt,
} from '../../lib/store/diamondOffers.mjs';
import { getVerifiedCheckoutAuthorization } from '../../lib/store/checkoutAuthorization';
import { boundedCommerceFetch } from '../../lib/store/boundedCommerceFetch';
import { getAuthUser } from '../../lib/authUtils';
import { ATLAS_POSITIONS } from '../../lib/store/clubShopProductArt';
import css from './DiamondCollections.module.css';
import shell from './DiamondStoreShell.module.css';

const themes = {
  'neon-blue': ['ice_cavern', 'galaxy'],
  'rustic-wood': ['golden_sand', 'golden_dusk'],
  'casino-green': ['jade_city', 'jade_neon'],
  'crimson-club': ['crimson', 'crimson_lounge'],
  'arctic-suite': ['arctic_white', 'ice_frost'],
  'amethyst-night': ['amethyst_cavern', 'royal_indigo'],
  'carbon-ion': ['carbon_ion', 'carbon_grid'],
};
function Art({ offer }) {
  const theme = offer.group === 'Themes' && themes[offer.asset];
  return (
    <div className={css.art} data-group={offer.group} data-asset={offer.asset} aria-hidden="true">
      {offer.key === 'time_bank_seconds' ? (
        <div
          className={shell.clubProductAtlas}
          style={{ backgroundPosition: ATLAS_POSITIONS['Time Bank +60s'] }}
        />
      ) : offer.key === 'all_in_squeeze' ? (
        <div className={css.cards}>
          {['compact-v2/gold.webp', 'compact-v2/carbon.webp'].map((back) => (
            <img key={back} src={'/images/shop/' + back} alt="" />
          ))}
          <img src="/hub/club-arena/cards/4color/spades_a.png" alt="" />
        </div>
      ) : theme ? (
        <>
          <img src={'/images/shop/backgrounds/bg_' + theme[1] + '.webp'} alt="" loading="lazy" />
          <img src={'/images/shop/tables/skin_' + theme[0] + '.webp'} alt="" loading="lazy" />
        </>
      ) : offer.image ? (
        <img src={offer.image} alt="" loading="lazy" />
      ) : offer.group === 'Card Faces' ? (
        <div className={css.cards}>
          {['spades_a', 'diamonds_k', 'clubs_q'].map((card) => (
            <img key={card} src={'/hub/club-arena/cards/4color/' + card + '.png'} alt="" />
          ))}
        </div>
      ) : (
        <span className={css.chip}>D</span>
      )}
    </div>
  );
}

const endpoint = '/api/store/diamond-shop';
const amount = (n) => n.toLocaleString() + (n === 1 ? ' Diamond' : ' Diamonds');
export default function DiamondCollections({
  account,
  section,
  search = '',
  catalogVersion = 0,
  onRefresh,
  packs = [],
  onViewPacks,
}) {
  const [catalog, setCatalog] = useState(null);
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('All');
  const [sort, setSort] = useState('featured');
  const [target, setTarget] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const dialog = useRef(null);
  const betterPack = betterTimeBank(packs, target);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!account) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      setCatalog(null);
      const auth = await getVerifiedCheckoutAuthorization(account, { signal });
      if (!auth) throw Error('Session Unavailable');
      const response = await boundedCommerceFetch(endpoint, {
        signal,
        headers: { Authorization: 'Bearer ' + auth.accessToken },
        cache: 'no-store',
      });
      if (!response.ok) throw Error('Catalog Unavailable');
      const data = await response.json();
      const offers = diamondOffers(data, account);
      if (!signal.aborted) setCatalog({ offers, balance: data.balance });
    }
    load().catch(() => {
      if (!signal.aborted) setCatalog({ error: true });
    });
    return () => controller.abort();
  }, [account, revision, catalogVersion]);

  async function confirm() {
    if (lock.current || !target) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      const auth = await getVerifiedCheckoutAuthorization(account);
      if (!auth || !alive.current) {
        setMessage('Sign In Again To Continue.');
        return;
      }
      const { slot, body, request } = purchaseIntent(localStorage, account, target, () =>
        crypto.randomUUID()
      );
      const response = await boundedCommerceFetch(
        target.pass ? '/api/gates/purchase-pass' : endpoint,
        {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + auth.accessToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        }
      );
      const receipt = await response.json();
      if (!alive.current || getAuthUser()?.id !== account) return;
      const success = response.ok && verifiedReceipt(receipt, target);
      const refused = response.status >= 400 && response.status < 500 && receipt?.success === false;
      if (!success && !refused) throw Error('Unconfirmed');
      if (JSON.parse(localStorage.getItem(slot))?.id === request.id) localStorage.removeItem(slot);
      setMessage(
        success
          ? target.name +
              ' · ' +
              amount(receipt.cost) +
              ' Spent' +
              (target.pass
                ? ' · Ends ' + new Date(receipt.expiresAt).toLocaleString()
                : target.equip
                  ? ' · Equip In ' + target.equip
                  : ' · Added To Your Account')
          : receipt.message || receipt.error || 'Purchase Declined'
      );
      setTarget(null);
      dialog.current.close();
      setRevision((n) => n + 1);
      onRefresh();
    } catch (error) {
      setMessage(
        error.message?.startsWith('Review Your')
          ? error.message
          : 'Purchase Unconfirmed. Retry This Item To Verify The Original Request.'
      );
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }

  if (!account)
    return (
      <a className={css.action} href="/auth/login?redirect=%2Fhub%2Fclub-shop">
        Sign In For Your Prices
      </a>
    );
  if (!catalog) return <p role="status">{message || 'Loading Your Offers...'}</p>;
  if (catalog.error)
    return (
      <div role="alert">
        {message} Prices Unavailable.{' '}
        <button className={css.action} onClick={() => setRevision((n) => n + 1)}>
          Try Again
        </button>
      </div>
    );
  const all = section === 'All Items';
  const order = [
    'Table Tools',
    'Passes',
    'Themes',
    'Tables',
    'Rooms',
    'Card Backs',
    'Card Faces',
    'Controls',
  ];
  const offers = catalog.offers.filter(
    (o) => all || (section === 'Table Studio' ? Boolean(o.equip) : o.group === section)
  );
  offers.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  const needle = (all ? search : query).trim().toLowerCase();
  const filtered = offers.filter(
    (o) =>
      (group === 'All' || o.group === group) &&
      [o.name, o.detail, o.group, o.equip].join(' ').toLowerCase().includes(needle)
  );
  if (sort !== 'featured')
    filtered.sort((a, b) => (sort === 'low' ? a.price - b.price : b.price - a.price));
  return (
    <section className={shell.clubShopSurface} aria-label={section}>
      {!all && (
        <>
          <div className={css.tools}>
            <input
              type="search"
              autoComplete="off"
              spellCheck={false}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query) {
                  e.preventDefault();
                  e.stopPropagation();
                  setQuery('');
                }
              }}
              aria-label={'Search ' + section}
              placeholder={'Search ' + section}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {section === 'Table Studio' && (
              <select
                aria-label="Studio Collection"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
              >
                <option value="All">All Designs</option>
                {[...new Set(offers.map((o) => o.group))].map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            )}
            <select aria-label="Sort Offers" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="featured">Featured</option>
              <option value="low">Lowest Price</option>
              <option value="high">Highest Price</option>
            </select>
          </div>
          <div className={css.info}>
            <strong>
              {filtered.length} {section === 'Table Studio' ? 'Designs' : 'Offers'}
            </strong>
            <span>{amount(catalog.balance)} Available</span>
          </div>
        </>
      )}
      {message && !target && <p role="status">{message}</p>}
      {!filtered.length && all && <p>No Matching Table Tools, Passes Or Designs.</p>}
      {!filtered.length && !all && (
        <p>
          No Matches.{' '}
          <button
            className={css.action}
            onClick={() => {
              setGroup('All');
              setQuery('');
            }}
          >
            Reset Filters
          </button>
        </p>
      )}
      {(all ? [...new Set(filtered.map((o) => o.group))] : [section]).map((name) => (
        <div key={name}>
          {all && <h2 className={css.heading}>{name}</h2>}
          <div className={css.grid}>
            {filtered
              .filter((o) => !all || o.group === name)
              .map((o) => (
                <button
                  type="button"
                  className={css.tile}
                  key={o.key}
                  onClick={() => {
                    setMessage('');
                    try {
                      const pending = pendingPurchase(localStorage, account, o);
                      setTarget({ ...o, pending });
                      if (pending)
                        setMessage('Previous Request Unconfirmed. Retry At The Original Price.');
                    } catch {
                      setMessage('Enable Browser Storage To Verify Purchases.');
                      return;
                    }
                    dialog.current.showModal();
                  }}
                >
                  <Art offer={o} />
                  <strong>{o.name}</strong>
                  <span>{o.detail}</span>
                  <b>{o.owned ? 'Already Active' : o.price === 0 ? 'Included' : amount(o.price)}</b>
                </button>
              ))}
          </div>
        </div>
      ))}
      <dialog
        ref={dialog}
        className={css.review}
        aria-labelledby="offer-title"
        onCancel={(e) => {
          if (lock.current) e.preventDefault();
        }}
        onClose={() => setTarget(null)}
      >
        {target && (
          <>
            <Art offer={target} />
            <h2 id="offer-title">{target.name}</h2>
            <p>{target.detail}</p>
            <p>
              {target.pass
                ? 'Access Begins At Purchase And Does Not Renew.'
                : target.equip
                  ? 'Equip In ' + target.equip
                  : 'Available In Poker Arena At Eligible Tables.'}
            </p>
            {betterPack && (
              <p>
                Get {betterPack.grant_spec.qty} Uses For {amount(betterPack.price)} In Club Packs.
                Redeem In My Purchases.
              </p>
            )}
            {target.owned || !target.price ? (
              <p>Already Included In Your Account</p>
            ) : (
              <>
                <strong>{amount(target.price)}</strong>
                {target.price > catalog.balance ? (
                  <p>You Need {amount(target.price - catalog.balance)} More.</p>
                ) : (
                  <p>Balance After Purchase · {amount(catalog.balance - target.price)}</p>
                )}
              </>
            )}
            {message && <p role="alert">{message}</p>}
            <div className={css.buttons}>
              <button disabled={busy} className={css.action} onClick={() => dialog.current.close()}>
                Close
              </button>
              {betterPack ? (
                <button type="button" className={css.action} onClick={onViewPacks}>
                  View Club Packs
                </button>
              ) : (
                (target.pending || !target.owned) &&
                target.price > 0 &&
                (target.pending || target.price <= catalog.balance || message ? (
                  <button disabled={busy} className={css.action} onClick={confirm}>
                    {busy ? 'Verifying...' : message ? 'Verify Purchase' : 'Confirm Purchase'}
                  </button>
                ) : (
                  <a className={css.action} href="/hub/diamond-store">
                    Get Diamonds
                  </a>
                ))
              )}
            </div>
          </>
        )}
      </dialog>
    </section>
  );
}
