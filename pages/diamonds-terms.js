/**
 * /diamonds-terms — Diamonds terms for Earn Diamonds, readable without a tab.
 */
import Link from 'next/link';
import SEOHead from '../src/components/seo/SEOHead';
import { DIAMONDS_TERMS_SECTIONS } from '../src/lib/offerwall/diamondsTerms.mjs';
import { styles } from './terms';

export default function DiamondsTermsPage() {
  return (
    <>
      <SEOHead
        title="Diamonds Terms"
        description="Diamonds Holds, Reversals, No Cash Value, And Fraud Enforcement For Earn Diamonds. A Reward Of 5,000 Or More Waits Seven Days."
        canonical="/diamonds-terms"
      />
      <div style={styles.container}>
        <div style={styles.backgroundGrid} />
        <div style={styles.glowEffect} />
        <header style={styles.header}>
          <Link href="/" style={styles.logo}>
            <div style={styles.logoOrb} />
            <span style={styles.logoText}>Smarter.Poker</span>
          </Link>
          <Link href="/terms" style={styles.link}>Terms Of Service</Link>
        </header>
        <main style={styles.main}>
          <div style={styles.card}>
            <div style={styles.content}>
              <h1 style={styles.title}>Diamonds Terms</h1>
              <p style={styles.intro}>
                These Terms Apply When You Earn Diamonds From Surveys, First-Party Tasks, And Partner Offers.
                Accept Them In Earn Diamonds Before Opening A Partner Offer.
              </p>
              {DIAMONDS_TERMS_SECTIONS.map((section) => (
                <section key={section.heading}>
                  <h2 style={styles.heading}>{section.heading}</h2>
                  <p style={styles.paragraph}>{section.body}</p>
                </section>
              ))}
              <p style={styles.paragraph}>
                The Full Platform Agreement Is On The <Link href="/terms" style={styles.link}>Terms Of Service</Link> Page.
                What We Collect Is On The <Link href="/privacy" style={styles.link}>Privacy Policy</Link> Page.
                A Short Diamonds Explanation Is On The <Link href="/diamonds" style={styles.link}>Diamonds</Link> Page.
                Partner Offer Tracking Is On The <Link href="/offerwall-disclosure" style={styles.link}>Offerwall Disclosure</Link> Page.
              </p>
            </div>
          </div>
        </main>
      </div>
    </>
  );
}
