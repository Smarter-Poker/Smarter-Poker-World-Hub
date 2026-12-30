import MarketplaceDetailExperience from '../../../src/components/store/MarketplaceDetailExperience';
import VipArt from '../../../src/components/vip/VipArt';
import styles from './compare.module.css';
import {
  VipCta,
  VipFacts,
  VipGhost,
  VipIntroPrice,
  VipLead,
  VipMasthead,
  VipPlanPanel,
  VipPricePlate,
} from '../../../src/components/vip/VipKit';
import { formatStoreUsd } from '../../../src/lib/store/wholeDollarPrice.mjs';
import { formatUsd } from '../../../src/lib/store/formatStoreMoney.mjs';
import { getVipBenefitsForPlan, VIP_MEMBERSHIP } from '../../../src/data/diamondStoreData';
import { breadcrumbSchema } from '../../../src/lib/seo/hubPageSchema';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import { marketplaceCopy } from '../../../src/lib/store/marketplaceCopy';

/* Monthly, Yearly, Lifetime (Dan 2026-09-05). Was daily/monthly/annual - with
   `.daily` deleted this array would have held an `undefined` and thrown on
   `plan.id` at render, so it is not a cosmetic rename. */
const PLANS = [VIP_MEMBERSHIP.monthly, VIP_MEMBERSHIP.yearly, VIP_MEMBERSHIP.lifetime];

export default function VipComparePage() {
  const canonical = '/hub/vip-membership/compare';
  const breadcrumbs = [
    { label: 'Marketplace', href: '/hub/diamond-store' },
    { label: 'VIP Membership', href: '/hub/vip-membership' },
    { label: 'Compare Plans', href: canonical },
  ];
  const breadcrumb = breadcrumbSchema(breadcrumbs.map(({ label, href }) => [label, href]));
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        name: 'Compare Smarter.Poker VIP Membership Plans',
        description:
          'Compare monthly, yearly, and lifetime VIP access and what each term includes.',
        url: `https://smarter.poker${canonical}`,
        breadcrumb: { '@id': breadcrumb['@id'] },
      },
      breadcrumb,
    ],
  };

  return (
    <MarketplaceDetailExperience
      canonical={canonical}
      title="Compare VIP Access"
      description="One entitlement system, three terms, and a verified way to settle each. Compare the exact term and choose without leaving Smarter.Poker."
      eyebrow="High Limit Access / Plan Intelligence"
      image="/images/store-v3/vip-hero.webp"
      imageAlt="Futuristic Smarter.Poker VIP access platform illuminated in blue"
      breadcrumbs={breadcrumbs}
      status="All Plans Live"
      presentation="membership"
      masthead={
        <div>
          <VipMasthead
            parent="Smarter.Poker VIP"
            title="Compare VIP Plans"
            helpHref="/hub/vip-membership#vip-faq"
            helpLabel="VIP Plans Help And Frequently Asked Questions"
          />
          <VipArt name="lounge" />
          <VipLead
            actions={
              <>
                <VipGhost href="/hub/vip-membership">Choose A Plan</VipGhost>
                <VipGhost href="/hub/vip-membership/manage">Manage Membership</VipGhost>
              </>
            }
          >
            Three Terms, One Membership Across Smarter.Poker And Club Arena. Pay By Card.
          </VipLead>
        </div>
      }
      structuredData={schema}
    >
      <div className={styles.planGrid}>
        {PLANS.map((plan) => {
          /* Every plan is priced in USD and bought with money only (Dan,
             2026-12-22). No Diamond price is shown: Diamonds do not buy VIP. */
          const lifetime = plan.interval === 'lifetime';
          const cardReady = plan.cardCheckoutReady === true;
          const benefits = getVipBenefitsForPlan(plan.interval);
          const perks = [
            lifetime
              ? 'Permanent Full VIP Access'
              : `${plan.interval === 'year' ? '365 Days' : '30 Days'} Of Full VIP Access`,
            ...(!lifetime ? ['Extends Existing Access Instead Of Replacing It'] : []),
            ...(plan.interval === 'month' && cardReady
              ? ['First-Time VIP Card Offer: $1 First Month Includes 500 Diamonds And 25 Chips']
              : []),
            ...(lifetime
              ? [
                  'Never Renews And Never Expires',
                  'One-Time Card Checkout',
                  'Unlimited Throwables, Rabbit Hunts, And Standard Time Banks',
                  'Every Cataloged Digital Table Skin, Background, Card Back, And Dealer Button Included',
                  'Every VIP Avatar, Frame, Aura, And Safe Digital Feature Pack Included',
                ]
              : []),
            `Includes All ${benefits.length} Included Benefits For This Plan`,
            ...(plan.savings > 0 ? [`Saves ${formatUsd(plan.savings)} Against Monthly Billing`] : []),
          ];
          /* The monthly card price is the account-aware readout: a new
             subscriber reads the $1 first month as the headline, a member the
             server says is not eligible (or while the offer is off) reads
             $20/Month. Checkout decides again on the server. */
          const price =
            plan.interval === 'month' && cardReady ? (
              <VipIntroPrice />
            ) : (
              <VipPricePlate
                amount={`$${formatStoreUsd(plan.price)}`}
                unit={lifetime ? 'One Payment' : plan.interval === 'year' ? '/Year' : '/Month'}
                note={lifetime ? 'Never Expires. No Renewal.' : 'Cancel Anytime After The First 10 Days Of Activation.'}
              />
            );
          return (
            <VipPlanPanel
              art={lifetime ? 'lifetime' : plan.interval === 'year' ? 'yearly' : 'monthly'}
              key={plan.id}
              name={marketplaceCopy(plan.name)}
              featured={plan.interval === 'month'}
              price={price}
              perks={perks}
              action={
                <VipCta href={`/hub/vip-membership?plan=${plan.id}`}>
                  Select {marketplaceCopy(plan.name)}
                </VipCta>
              }
            />
          );
        })}
      </div>
      <VipFacts
        className={styles.facts}
        label="How VIP Is Paid And Kept"
        items={[
          {
            title: 'Card',
            text: 'Stripe Checkout Verifies Monthly, Yearly, And One-Time Lifetime Payments. Refund And Dispute Changes Reconcile Through Server-Owned Purchase Records.',
          },
          {
            title: 'Diamonds',
            text: 'Diamonds Do Not Buy VIP. Every Term Is Paid By Card.',
          },
          {
            title: 'Entitlements',
            text: 'Access Expiry, Tier, And Benefits Are Updated From Server-Owned Records.',
          },
        ]}
      />
      <div className={styles.unlock}>
        <SmarterAccountUnlockGate
          variant="study-deck"
          context="vip-membership-compare"
          redirectPath="/hub/vip-membership/compare"
        />
      </div>
    </MarketplaceDetailExperience>
  );
}
