/**
 * /offerwall-disclosure — reviewer-ready partner offer disclosure.
 */
import Link from 'next/link';
import SEOHead from '../src/components/seo/SEOHead';
import { styles } from './terms';

export default function OfferwallDisclosurePage() {
  return (
    <>
      <SEOHead
        title="Offerwall Disclosure"
        description="How Smarter.Poker Lists Partner Offers, What Partners Receive, And What The Native App Hides. Unknown Country Or Device Stays Hidden."
        canonical="/offerwall-disclosure"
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
              <h1 style={styles.title}>Offerwall Disclosure</h1>
              <p style={styles.intro}>
                Earn Diamonds Lists Reviewed Partner Offers And Surveys Beside Smarter.Poker Tasks. This Page Tells A Player And An App Reviewer What That Means.
              </p>
              <h2 style={styles.heading}>What Is Listed</h2>
              <p style={styles.paragraph}>
                The Website Lists Reviewed Surveys, Games, And Other Partner Tasks That Do Not Require A Purchase, Deposit, Wager, Credit Card, Loan, Or Paid Trial.
                A Rejected Campaign Stays Unpublished On Every Account And Network. Uncertain Identity Stays Unpublished.
              </p>
              <h2 style={styles.heading}>Country And Device</h2>
              <p style={styles.paragraph}>
                We Read Country From The Network Edge And Device From The Browser Or App. A Partner Offer That States Other Countries Or Devices Is Not Shown.
                In The Native App, An Offer Whose Country Or Device We Cannot Read Stays Hidden.
              </p>
              <h2 style={styles.heading}>Native App</h2>
              <p style={styles.paragraph}>
                Inside The Native App Webview, Earn Diamonds Shows Surveys And Smarter.Poker Tasks.
                Game-Install And Other Store-Install Offers Stay On The Website. Apple Guideline 3.2.2 And Google Play Install Rules Are Why Those Offers Stay Off The App List.
              </p>
              <h2 style={styles.heading}>What A Partner Receives</h2>
              <p style={styles.paragraph}>
                When You Open A Partner Offer Or Survey, The Partner Receives A Stable Account ID, Your IP Address, And Your Browser User Agent So They Can Attribute The Task.
                Player Survey Answers Are Not Sent Unless You Turn On Survey Matching.
              </p>
              <h2 style={styles.heading}>Payment</h2>
              <p style={styles.paragraph}>
                Diamonds Credit Only After The Partner Confirms. We Do Not Invent A Postback, Replay A Transaction, Or Turn Dedup Off.
                Holds, Reversals, And No Cash Value Are On The <Link href="/diamonds-terms" style={styles.link}>Diamonds Terms</Link> Page.
              </p>
              <h2 style={styles.heading}>Opening A Task</h2>
              <p style={styles.paragraph}>
                A Task Opens In A Restricted Frame On Smarter.Poker. The Only Pages That May Open Outside The App Are Validated App Store And Google Play Listing Pages.
              </p>
              <p style={styles.paragraph}>
                Privacy Details Are On The <Link href="/privacy" style={styles.link}>Privacy Policy</Link> Page.
                The Short Diamonds Explanation Is On The <Link href="/diamonds" style={styles.link}>Diamonds</Link> Page.
              </p>
            </div>
          </div>
        </main>
      </div>
    </>
  );
}
