/**
 * /diamonds — reviewer-ready Diamonds explanation, readable without signing in.
 */
import Link from 'next/link';
import SEOHead from '../src/components/seo/SEOHead';
import { styles } from './terms';

export default function DiamondsExplanationPage() {
  return (
    <>
      <SEOHead
        title="Diamonds"
        description="Diamonds Are Play Money With No Cash Value. 100 Diamonds Equal $1.00 Of Partner Reward Accounting, And They Cannot Be Cashed Out."
        canonical="/diamonds"
      />
      <div style={styles.container}>
        <div style={styles.backgroundGrid} />
        <div style={styles.glowEffect} />
        <header style={styles.header}>
          <Link href="/" style={styles.logo}>
            <div style={styles.logoOrb} />
            <span style={styles.logoText}>Smarter.Poker</span>
          </Link>
          <Link href="/privacy" style={styles.link}>Privacy Policy</Link>
        </header>
        <main style={styles.main}>
          <div style={styles.card}>
            <div style={styles.content}>
              <h1 style={styles.title}>Diamonds</h1>
              <p style={styles.intro}>
                Diamonds Are The Play Money Used On Smarter.Poker. This Page Is The Short Explanation For Players And For App Review.
              </p>
              <h2 style={styles.heading}>No Cash Value</h2>
              <p style={styles.paragraph}>
                Diamonds Have No Cash Value. They Cannot Be Redeemed For Cash, Gift Cards, Chips Cash-Out, Or Anything Outside Smarter.Poker.
                Players May Not Buy Or Sell Diamonds From Each Other For Money.
              </p>
              <h2 style={styles.heading}>How Diamonds Are Counted</h2>
              <p style={styles.paragraph}>
                100 Diamonds Equal $1.00 Of Partner Reward Accounting. A Partner Offer Pays Only After The Partner Confirms The Payable Event.
                A Click Or A Start Is Never A Payment.
              </p>
              <h2 style={styles.heading}>Holds And Reversals</h2>
              <p style={styles.paragraph}>
                A Partner Reward Of 5,000 Diamonds Or More Is Held For 7 Days. If A Partner Reverses A Reward, The Matching Diamonds Are Taken Back.
                Screen-Out Consolation, When A Partner Reports A Screen-Out, Is Capped At 500 Diamonds A Day.
              </p>
              <h2 style={styles.heading}>Player Survey</h2>
              <p style={styles.paragraph}>
                The Smarter.Poker Player Survey Pays 1,000 Diamonds. Its Rules Do Not Change When Other Earn Diamonds Features Change.
              </p>
              <h2 style={styles.heading}>Native App</h2>
              <p style={styles.paragraph}>
                Inside The Native App, Earn Diamonds Shows Surveys And Smarter.Poker Tasks. Game-Install Offers Stay On The Website.
                The App Does Not Pay Players To Download Other Apps.
              </p>
              <p style={styles.paragraph}>
                Full Rules Are On The <Link href="/diamonds-terms" style={styles.link}>Diamonds Terms</Link> Page.
                Tracking Is On The <Link href="/offerwall-disclosure" style={styles.link}>Offerwall Disclosure</Link> Page.
                Collection And Deletion Are On The <Link href="/privacy" style={styles.link}>Privacy Policy</Link> Page.
              </p>
            </div>
          </div>
        </main>
      </div>
    </>
  );
}
