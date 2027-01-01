import { useEffect, useState } from 'react';
import { visibleVipWall, vipWallAllAccess } from '../../data/vipWall';
import { VIP_INTRO_OFFER } from '../../lib/store/vipIntroOffer.mjs';
import { VIP_MANAGE_PATH } from '../../lib/store/vipMenuOffer.mjs';
import { VIP_SIGNUP_PROMO, VIP_SIGNUP_PROMO_COPY } from '../../lib/store/vipSignupPromo.mjs';
import { vipCents } from '../../lib/store/vipCancelTerms.mjs';
import { formatStoreUsd } from '../../lib/store/wholeDollarPrice.mjs';
import { VIP_TERMS } from '../../lib/store/vipStructuredData.mjs';
import {
  resolveVipWallState,
  trialDaysLeft,
  vipSavings,
  vipUsageMeters,
  vipUsageNudge,
} from '../../lib/store/vipWallState.mjs';
import { VIP_PAYMENT_FAILED_COPY } from '../../lib/store/vipPaymentFailedCopy.mjs';
import { VipCrest, VipCta, VipGhost, VipPricePlate } from './VipKit';
import VipArt from './VipArt';
import styles from './VipWall.module.css';

/*
 * THE VIP WALL (#SMARTERDESIGN): one screen, one list, the player's own
 * numbers. The rows come from src/data/vipWall.js and nowhere else. The state
 * comes from resolveVipWallState, which reads only server answers. A figure the
 * server did not send is left out or said to be unread; none is made up here.
 */

const cx = (...names) => names.filter(Boolean).join(' ');
const count = (n) => Number(n).toLocaleString('en-US');
const longDate = (iso) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' });
/* Allowances reset at midnight UTC on the first, which is the evening before in
   Central time. The moment is told in the zone every billing date here uses. */
const resetMoment = (iso) => {
  const at = new Date(iso);
  const zone = { timeZone: 'America/Chicago' };
  return `${at.toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...zone })} At ${at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...zone })} Central`;
};
/* The free week ends at a minute, so it is told in the viewer's own time. */
const weekEnd = (iso) => {
  const end = new Date(iso);
  const day = end.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  return `${day}, At ${end.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
};
const plural = (n, one, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
const RENEWAL_PRICE = `$${formatStoreUsd(VIP_INTRO_OFFER.regularCents / 100)}`;

/** One figure in a chrome readout well. */
function Readout({ value, label, wide = false }) {
  return (
    <div className={cx(styles.readout, wide && styles.readoutWide)}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function Meters({ usage, lifetime }) {
  const meters = vipUsageMeters(usage, { lifetime });
  if (!meters) {
    return <p className={styles.quiet} role="status">Usage This Month Could Not Be Read. Your Allowances Are Not Affected.</p>;
  }
  return (
    <div className={styles.meters}>
      {meters.map((meter) => (
        <div key={meter.id} className={styles.meter}>
          <div className={styles.meterHead}>
            <span>{meter.label}</span>
            <strong>{meter.limit === null ? 'Unlimited' : `${count(meter.left)} Left`}</strong>
          </div>
          {meter.limit !== null && (
            <div className={styles.trough} role="meter" aria-label={`${meter.label} Used`} aria-valuemin={0}
              aria-valuemax={meter.limit} aria-valuenow={meter.used}>
              <i style={{ width: `${Math.max(meter.used > 0 ? 2 : 0, meter.share * 100)}%` }} />
            </div>
          )}
          <p>{meter.limit === null ? `${count(meter.used)} Used This Month` : `${count(meter.used)} Of ${count(meter.limit)} Used`}</p>
        </div>
      ))}
      {usage?.resetsAt && !lifetime && <p className={styles.reset}>Allowances Reset {resetMoment(usage.resetsAt)}</p>}
    </div>
  );
}

/** Price, the one action, and the renewal terms beside it. */
function Rewards({ intro }) {
  return (
    <div className={styles.bonus}>
      <h3>{intro ? 'With Your First Month' : 'With Every ' + RENEWAL_PRICE + ' Charge'}</h3>
      <div><VipArt name="diamonds" />{intro ? VIP_SIGNUP_PROMO.diamonds : VIP_SIGNUP_PROMO.renewalDiamonds} Diamonds</div>
      <div><VipArt name="chips" />{intro ? VIP_SIGNUP_PROMO.chips : VIP_SIGNUP_PROMO.renewalChips} Promo Chips</div>
      <a className={styles.jump} href="/hub/vip-membership/compare">Compare Plans <span aria-hidden="true">›</span></a>
    </div>
  );
}

function Offer({ offer, busy, blocked, onJoin }) {
  const intro = offer.kind === 'intro';
  return (
    <div className={styles.offer} data-vip-wall-offer={offer.kind}>
      <VipPricePlate {...offer.plate} tag={undefined} className={styles.offerPrice} />
      <div className={styles.offerAction}>
        <VipCta className={styles.join} onClick={onJoin} disabled={busy || blocked} aria-busy={busy}>
          {busy ? 'Processing...' : offer.cta}
        </VipCta>
        <p className={styles.terms}>{offer.terms}</p>
        {intro && <p className={styles.small}>{VIP_SIGNUP_PROMO_COPY.offerChipsNote} {VIP_SIGNUP_PROMO_COPY.paymentLimit}</p>}
        {offer.notice && <p className={styles.small} role="status">{offer.notice}</p>}
      </div>
      <Rewards intro={intro} />
    </div>
  );
}

export function PaidToday() {
  return (
    <div className={styles.readouts}>
      <Readout value={VIP_SIGNUP_PROMO.chips} label="Promo Chips With Your First Month" />
      <Readout value={VIP_SIGNUP_PROMO.diamonds} label="Diamonds With Your First Month" />
    </div>
  );
}

function DayTrack({ total, left }) {
  return (
    <div className={styles.days} role="img" aria-label={`${left} Of ${total} Days Left`}>
      {Array.from({ length: total }, (_, index) => <i key={index} data-lit={index < left ? '' : undefined} />)}
    </div>
  );
}

function memberLine(view, charge) {
  if (view.lifetime) return 'Your Access Never Expires. Nothing Renews.';
  if (!view.until) return 'Your VIP Benefits Are Active.';
  if (view.recurring && !view.ending) {
    const amount = vipCents(charge?.cents);
    if (!amount) return `Renews ${longDate(charge?.at || view.until)}. Cancel Anytime After The First 10 Days Of Activation.`;
    return `Your ${charge.first ? 'First' : 'Next'} ${amount} Charge Is On ${longDate(charge.at)}. Cancel Anytime After The First 10 Days Of Activation.`;
  }
  return `Runs Until ${longDate(view.until)}. ${view.ending ? 'It Will Not Renew.' : 'No Automatic Renewal.'}`;
}

/** The panel at the top of the wall, for the state this account is in. */
export function VipWallStatus({ view, wall, offer, offerOpen, busy, blocked, onJoin, onRetry, now }) {
  const { state } = view;
  const manage = view.recurring || view.lifetime || state === 'payment_failed';
  const offerBlock = <Offer offer={offer} busy={busy} blocked={blocked} onJoin={onJoin} />;

  let title;
  let line;
  let body = null;

  if (state === 'visitor' || state === 'non_member') {
    title = 'One Card Opens Everything Below';
    line = 'One Membership Across Smarter.Poker And Club Arena.';
    body = (
      <>
        {offerBlock}
        {wall?.coveredSpend > 0 && (
          <p className={styles.total}>
            You Spent <strong>{plural(wall.coveredSpend, 'Diamond')}</strong> This Month On Things The Card Covers.
          </p>
        )}
      </>
    );
  } else if (state === 'trial') {
    const left = trialDaysLeft(view.trial, now);
    title = `${plural(left, 'Day')} Left In Your VIP Week`;
    line = `Your Free Week Ends ${weekEnd(view.trial.endsAt)}. Nothing Is Charged When It Ends.`;
    body = (
      <>
        <DayTrack total={view.trial.totalDays} left={left} />
        {view.trial.recap && <Recap recap={view.trial.recap} label="Your Week So Far" />}
        {/* Joining early does not add the days that are left to the paid month. */}
        <Offer offer={{ ...offer, notice: offer.notice || 'Your Paid Month Starts The Day You Join.' }} busy={busy} blocked={blocked} onJoin={onJoin} />
      </>
    );
  } else if (state === 'trial_expired') {
    title = 'Your VIP Week Has Ended';
    line = `${view.trial.recap ? 'Here Is What You Used.' : 'Nothing Was Charged.'}${offer.kind === 'intro' ? ' Keep All Of It For $1.' : ''}`;
    body = (
      <>
        {view.trial.recap && <Recap recap={view.trial.recap} label="Your Week With VIP" />}
        {offerBlock}
      </>
    );
  } else if (state === 'member') {
    const saved = vipSavings(wall?.usage, wall?.prices);
    const nudge = vipUsageNudge(wall?.usage, { lifetime: view.lifetime, now, accessEnds: view.recurring && !view.ending ? null : view.until });
    title = view.lifetime ? 'Your Lifetime VIP Is Active' : 'Your VIP Is Active';
    line = memberLine(view, wall?.nextCharge);
    body = (
      <>
        {saved > 0 && <div className={styles.readouts}><Readout wide value={count(saved)} label="Diamonds Your Use This Month Would Have Cost Without VIP" /></div>}
        <Meters usage={wall?.usage} lifetime={view.lifetime} />
        {nudge && (
          <p className={styles.reset} data-vip-usage-nudge="">
            You Have {count(nudge.left)} {nudge.label} Left Until {resetMoment(nudge.until)}.
          </p>
        )}
        {view.recurring && !view.ending && (
          <p className={styles.total}>
            Each Charge Brings <strong>{VIP_SIGNUP_PROMO.renewalChips} Promo Chips</strong> And{' '}
            <strong>{plural(VIP_SIGNUP_PROMO.renewalDiamonds, 'Diamond')}</strong> Back To You.
          </p>
        )}
        {/* VIP access is not a VIP signup: the $1 stays open to a member who never took it. */}
        {offerOpen && offerBlock}
        <div className={styles.actions}><VipGhost href={VIP_MANAGE_PATH}>Manage Membership</VipGhost></div>
      </>
    );
  } else if (state === 'payment_failed') {
    title = VIP_PAYMENT_FAILED_COPY.title;
    line = `${VIP_PAYMENT_FAILED_COPY.accessOff} ${VIP_PAYMENT_FAILED_COPY.kept}`;
    body = (
      <div className={styles.actions}><VipCta className={styles.join} href={VIP_MANAGE_PATH} data-vip-wall-update-card="">{VIP_PAYMENT_FAILED_COPY.cta}</VipCta></div>
    );
  } else if (state === 'settling') {
    title = 'Your Payment Is Still Settling';
    line = 'VIP Turns On As Soon As It Clears. Do Not Pay Again.';
    body = <div className={styles.actions}><VipGhost href={VIP_MANAGE_PATH}>Manage Membership</VipGhost></div>;
  } else if (state === 'unknown') {
    title = 'Your Membership Could Not Be Read';
    line = 'Nothing Has Changed On Your Account. Try Again In A Moment.';
    body = <div className={styles.actions}><VipGhost onClick={onRetry}>Try Again</VipGhost></div>;
  } else {
    title = 'Checking Your Membership';
    line = 'One Moment.';
  }

  return (
    <section className={cx(styles.panel, styles.status)} data-vip-wall-state={state} data-guest-only={state === 'visitor' ? 'offer' : undefined} aria-labelledby="vip-wall-status-title"
      aria-busy={state === 'loading' || undefined}>
      {state !== 'payment_failed' && <a className={styles.showcase} href={manage ? VIP_MANAGE_PATH : '#vip-wall'}
        aria-label={manage ? 'Manage VIP' : 'Explore VIP Benefits'}>
        <VipArt name="pass" />
      </a>}
      <div className={cx(styles.statusHead, (state === 'visitor' || state === 'non_member') && styles.srOnly)}>
        <VipCrest className={styles.crest} />
        <div>
          <h2 id="vip-wall-status-title">{title}</h2>
          <p>{line}</p>
        </div>
      </div>
      {body && <div className={styles.statusBody}>{body}</div>}
    </section>
  );
}

export function Recap({ recap, label }) {
  const figures = [
    ['rabbitHunts', 'Rabbit Hunts Used'],
    ['timeBanks', 'Time Banks Used'],
    ['throwables', 'Throwables Used'],
    ['handsWithHud', 'Hands With The HUD'],
  ].filter(([key]) => recap[key] !== null);
  return (
    <div className={styles.recap}>
      <h3>{label}</h3>
      <div className={cx(styles.readouts, figures.length === 3 && styles.readoutsThree)}>
        {figures.map(([key, name]) => <Readout key={key} value={count(recap[key])} label={name} />)}
        {recap.diamondCost !== null && <Readout wide value={count(recap.diamondCost)} label="Diamonds It Would Have Cost Without VIP" />}
      </div>
    </div>
  );
}

/**
 * The groups in order, cut once into two columns of the nearest length. The
 * shorter column's rows then stretch, so no hole is left beside the longer one.
 */
function wallColumns(groups) {
  const weight = (list) => list.reduce((sum, group) => sum + group.rows.length + 1.4, 0);
  let cut = 1;
  for (let i = 1; i < groups.length; i += 1) {
    const gap = (at) => Math.abs(weight(groups.slice(0, at)) - weight(groups.slice(at)));
    if (gap(i) < gap(cut)) cut = i;
  }
  return [groups.slice(0, cut), groups.slice(cut)].filter((column) => column.length > 0);
}

/** Every live row of the wall, grouped. `off` marks a card that is switched off. */
export function VipWallList({ lifetime = false, prices, off = false, plansHref = '/hub/vip-membership/compare', titleId = 'vip-wall-title' }) {
  const groups = visibleVipWall({ lifetime, prices });
  const [category, setCategory] = useState('table');
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    function revealLinkedBenefit() {
      const id = window.location.hash.slice(1);
      if (!id.startsWith('vip-perks-')) return;
      const group = document.getElementById(id);
      if (!group) return;
      setExpanded(true);
      requestAnimationFrame(() => group.scrollIntoView({ block: 'start' }));
    }
    revealLinkedBenefit();
    window.addEventListener('hashchange', revealLinkedBenefit);
    return () => window.removeEventListener('hashchange', revealLinkedBenefit);
  }, []);
  const tiles = ['table', 'edge', 'training', 'tools', 'rewards', 'month']
    .map(id => groups.find(group => group.id === id)).filter(Boolean);
  const current = tiles.find(group => group.id === category) || tiles[0];
  const feature = current?.rows.find(row => row.id === 'time-bank') || current?.rows[0];
  return (
    <section id="vip-wall" className={styles.wall} aria-labelledby={titleId} data-vip-wall-off={off || undefined}>
      {feature && !off && <div className={styles.explorer}>
        <h2>Explore VIP Benefits</h2>
        <div className={styles.tiles} role="group" aria-label="VIP Benefit Categories">
          {tiles.map(group => (
            <button key={group.id} type="button" aria-pressed={group.id === current.id}
              aria-controls="vip-feature" onClick={() => setCategory(group.id)}>
              <VipArt name={group.id} />
              {group.id === 'month' ? 'Monthly' : group.title}
            </button>
          ))}
        </div>
        <div id="vip-feature" className={styles.preview} aria-live="polite" key={current.id}>
          <div className={styles.feature}>
            <div><h3>{feature.label}</h3><p>{feature.detail.split(', ').map(part => <span key={part}>{part}</span>)}</p></div>
            {feature.id === 'time-bank' ? <VipArt name="watch" /> :
              <img alt="" src={'/images/smarterdesign/headers/' + current.art + '.webp'} />}
          </div>
          {current.rows.filter(row => row !== feature).map(row => (
            <details key={row.id}><summary><strong>{row.label}</strong><span>{row.detail}</span></summary>
              <p>Without VIP: {row.without}</p></details>
          ))}
          <a className={styles.jump} href={plansHref}>View Plans ›</a>
        </div>
      </div>}
      {!off && <button type="button" className={styles.compare} aria-expanded={expanded}
        aria-controls="vip-all-benefits" onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Close Comparison' : 'Compare All Benefits With And Without VIP'} {expanded ? '−' : '+'}
      </button>}
      <div id="vip-all-benefits" hidden={!off && !expanded}>
      <div className={styles.wallHead}>
        <h2 id={titleId}>{off ? 'Switched Off Until The Charge Clears' : lifetime ? 'Everything Lifetime VIP Gives You' : 'Everything The Card Gives You'}</h2>
      </div>
      <div className={styles.groups}>
        {wallColumns(groups).map((column) => <div key={column[0].id} className={styles.column}>{column.map((group) => (
          <div key={group.id} style={{ flexGrow: group.rows.length }} className={cx(styles.panel, styles.group)} id={'vip-perks-' + group.id} data-vip-wall-group={group.id}>
            <div className={styles.groupHead}>
              <span className={styles.emblem} aria-hidden="true">
                <img src={`/images/smarterdesign/headers/${group.art}.webp`} alt="" width="176" height="176" loading="lazy" decoding="async" />
              </span>
              <h3>{group.title}</h3>
              <span className={styles.columnName}>Without VIP</span>
            </div>
            <ul>
              {group.rows.map((row) => (
                <li key={row.id} data-vip-wall-row={row.id}>
                  <div className={styles.perk}>
                    <strong>{row.label}</strong>
                    <span>{off ? 'Off' : row.detail}</span>
                  </div>
                  <span className={styles.without}><span className={styles.srOnly}>Without VIP: </span>{row.without}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}</div>)}
      </div>
      </div>
    </section>
  );
}

/** The passes that open every feature for a while, under the card's own list. */
export function VipWallPasses({ prices }) {
  const passes = vipWallAllAccess(prices);
  if (passes.length === 0) return null;
  return (
    <section className={cx(styles.panel, styles.group, styles.passes)} aria-labelledby="vip-wall-passes-title" data-vip-wall-passes="">
      <div className={cx(styles.groupHead, styles.passesHead)}>
        <h3 id="vip-wall-passes-title">Not Ready For The Card?</h3>
      </div>
      <ul>
        {passes.map((pass) => (
          <li key={pass.id} data-vip-wall-pass={pass.id}>
            <div className={styles.perk}><strong>{pass.label}</strong></div>
            <span className={styles.without}>{pass.price}</span>
          </li>
        ))}
      </ul>
      <p className={styles.passesNote}>Buy A Pass From Any Locked Feature. Passes Open Features. Promo Chips, Monthly Diamonds And Status Come With The Card.</p>
    </section>
  );
}

const WITHOUT_THE_CARD = new Set(['visitor', 'non_member', 'trial_expired']);

/**
 * The whole wall. `answers` is useVipWall's result; `offer` is the price this
 * account pays, decided by the store from the same answers checkout uses.
 */
export default function VipWall({ accountId, answers, offer, offerOpen, busy, blocked, onJoin, children }) {
  // The clock is read after mount so the server and first client render agree.
  const [now, setNow] = useState(null);
  useEffect(() => { setNow(Date.now()); }, [answers.wall]);
  // The server's clock when it sent one: a wrong phone clock must not end a week.
  const clock = Date.parse(answers.wall?.asOf) || (now ?? 0);
  const view = resolveVipWallState({
    signedIn: Boolean(accountId),
    statusLoaded: answers.statusLoaded && now !== null,
    status: answers.status,
    wall: answers.wall,
    now: clock,
  });
  return (
    <>
      <VipWallStatus view={view} wall={answers.wall} offer={offer} offerOpen={offerOpen} busy={busy} blocked={blocked}
        onJoin={onJoin} onRetry={answers.refresh} now={clock} />
      {children}
      <VipWallList plansHref={view.recurring || view.lifetime || view.state === 'settling' ? '/hub/vip-membership/compare' : '#vip-plans'} lifetime={view.lifetime === true} prices={answers.wall?.prices} off={view.state === 'payment_failed'} />
      {WITHOUT_THE_CARD.has(view.state) && <VipWallPasses prices={answers.wall?.prices} />}
    </>
  );
}

/** The offer block's words for each price answer the store can hold. */
export function vipWallOffer(kind, plate) {
  const first = plate.amount;
  const thenMonthly = `Then ${RENEWAL_PRICE} A Month. Cancel Anytime After The First 10 Days Of Activation.`;
  if (kind === 'intro') {
    return { kind, cta: `Start VIP For ${first}`, plate: { ...plate, note: thenMonthly }, terms: VIP_SIGNUP_PROMO_COPY.renewalDisclosure };
  }
  return {
    kind,
    cta: 'Join VIP',
    plate: { ...plate, note: 'Cancel Anytime After The First 10 Days Of Activation.' },
    terms: `Your Card Is Charged ${RENEWAL_PRICE} Today And Every ${VIP_TERMS.monthly.unitText}. Every ${RENEWAL_PRICE} Charge Includes ${VIP_SIGNUP_PROMO.renewalChips} Promo Chips And ${VIP_SIGNUP_PROMO.renewalDiamonds} Diamonds. Cancel Anytime After The First 10 Days Of Activation.`,
  };
}
