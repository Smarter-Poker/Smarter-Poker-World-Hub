import Link from 'next/link';
import {
  TOKE_PRICING_SENTENCE,
  TOKE_PUBLIC_FAQS,
  TOKE_PUBLIC_H1,
} from '../../../lib/bankroll/tokePublicPage.mjs';
import styles from './TokePublicLanding.module.css';

export default function TokePublicLanding() {
  return (
    <article className={styles.page}>
      <p className={styles.kicker}>Dealer Income Record</p>
      <h1 className={styles.h1}>{TOKE_PUBLIC_H1}</h1>
      <p className={styles.lead}>
        The Poker Dealer Toke Tracker Is The Smarter.Poker Tool For Casino And Card Room Dealers Who Need A Clear Record Of Downs, Shifts And Tip Income. A Dealer Clocks Into A Venue, Logs Each Down As It Happens, And Later Reviews Hourly Rate, Dollars Per Down, Venue Results And Tax Documents In One Place.
      </p>
      <p className={styles.pricing}>{TOKE_PRICING_SENTENCE}</p>
      <div className={styles.actions}>
        <Link href="/auth/signup?redirect=%2Fhub%2Ftoke-tracker" className={styles.primary}>
          Create Free Account
        </Link>
        <Link href="/auth/login?redirect=%2Fhub%2Ftoke-tracker" className={styles.secondary}>
          Sign In To Open Toke Tracker
        </Link>
      </div>

      <section className={styles.section} aria-labelledby="toke-shift-heading">
        <h2 id="toke-shift-heading">Shift Tracker Logs Every Down</h2>
        <p>
          Shift Tracker Is The Working Desk For A Dealing Night. The Dealer Starts A Shift At A Named Venue, Then Adds Downs As The Floor Rotation Moves. Cash Downs Carry The Game, Variant And Stakes. Tournament Downs Carry The Event Name And Buy In. Breaks And Brush Downs Stay On The Same Timeline So Paid Hours Match The Hours Analytics Later Uses. A Double Down Can Be Marked When The Floor Pays Two Rotations Together. When A Down Ends, The Dealer Enters The Tokes From That Table. Expenses And Receipts Sit Beside The Shift So Parking, Meals And Other Costs Do Not Disappear Into A Notebook. A Monthly Income Goal Shows How The Current Month Compares With The Target The Dealer Set.
        </p>
      </section>

      <section className={styles.section} aria-labelledby="toke-analytics-heading">
        <h2 id="toke-analytics-heading">Analytics Shows Earnings And Hourly Trends</h2>
        <p>
          Analytics Reads Completed Shifts And Turns Them Into Totals A Dealer Can Use. It Shows Tokes, Paid Hours, Dollars Per Hour And Dollars Per Down, Then Breaks The Same Record Down By Day, Week And Month. Cash Game Results And Tournament Results Stay Separate So A Strong Tournament Night Does Not Hide A Soft Cash Shift. The Dashboard Is Built From The Dealer's Own Downs, Not From A Sample Room Average.
        </p>
      </section>

      <section className={styles.section} aria-labelledby="toke-vault-heading">
        <h2 id="toke-vault-heading">Dealer Vault Holds Licenses And Tax Records</h2>
        <p>
          Dealer Vault Is The Document Side Of The Same Record. Dealers Store Gaming Licenses, Pay Stubs, Tax Forms And Other Files They Need Across Rooms And States. License Dates Can Be Watched So An Expiring Card Does Not Surprise A Dealer Before A Series. The Tax Summary Rolls Completed Shifts Into A Year View, Flags Venues That Cross The 1099 Reporting Line For That Tax Year, And Keeps Mileage Notes With The Same Income Record.
        </p>
      </section>

      <section className={styles.section} aria-labelledby="toke-venues-heading">
        <h2 id="toke-venues-heading">Venue Intel Compares Rooms And The Shift Calendar</h2>
        <p>
          Venue Intel Groups Completed Shifts By Room So A Dealer Can See Which Venues Pay Stronger Tokes Per Hour, Which Games Carry The Night, And How Tournament Buy In Brackets Change The Average Down. One Venue Typed Two Ways Still Counts As One Room. The Shift Calendar Sits On The Same Page So Upcoming Dealing Dates Stay Next To The Income History From Those Rooms.
        </p>
      </section>

      <section className={styles.section} aria-labelledby="toke-how-heading">
        <h2 id="toke-how-heading">How A Dealer Uses The Tracker</h2>
        <ol className={styles.steps}>
          <li>Create A Free Account. Every Player Gets 500+ Free Diamonds When They Sign Up.</li>
          <li>Open Shift Tracker, Start The Shift, And Log Each Down With Its Tokes.</li>
          <li>Close The Shift, Then Review Analytics, Dealer Vault And Venue Intel.</li>
        </ol>
      </section>

      <section className={styles.section} aria-labelledby="toke-faq-heading">
        <h2 id="toke-faq-heading">Poker Dealer Toke Tracker Questions</h2>
        {TOKE_PUBLIC_FAQS.map((item) => (
          <div key={item.question} className={styles.faq}>
            <h3>{item.question}</h3>
            <p>{item.answer}</p>
          </div>
        ))}
      </section>
    </article>
  );
}
