/**
 * The promo chip rules this site states, in one place: signup, the help assistant and the
 * Diamond Store read these. Never type a promo rule into a page.
 *
 * The rules themselves belong to Club Arena (src/components/legal/promoPlayThroughTerms.ts).
 * When its Terms change, change this file with them: Club Arena's
 * tests/the-hub-states-the-same-promo-rules.law.test.ts fails until its author has looked here.
 */

/** PROMO_PLAY_THROUGH_SENDER_TERMS in Club Arena, word for word. */
const PLAY_THROUGH = 'All Promo Chips Received Can Be Played Right Away. A Promo Can Be Cashed Out Once Four Times The Promo Chips Received Is Paid In Qualifying Fees, Oldest Promo First. Winnings From Promo Chips Can Be Cashed Out Once Four Times All Open Promo Chips Plus Twice Those Winnings Is Paid In Qualifying Fees. Your Own Chips, Deposits And Rakeback Need No Fees Of Their Own, But No Cashout Can Be Requested While Promo Chips In That Club Still Need Fees, Unless Net Deposits There Are More Than The Promo Chips Received.';

export const PROMO_CHIP_RULES = PLAY_THROUGH
  + ' Cashouts Open 14 Days After Signup.'
  + ' A Deposit Does Not End The Rules On Promo Chips Or On Winnings From Them.'
  + ' Promo Chips Can Be Used At Any Cash Stakes And For Tournament Entries, Rebuys, Re-Entries And Add-Ons Of Any Price.'
  + ' Total Cashouts Are Limited To 100 Times The Promo Chips Received Plus Net Deposits Until Net Deposits Reach 100 Chips, When That Limit Ends.'
  + ' A Cashout That Includes Promo Chips Or Winnings From Them, And Any Cashout From An Account With Less Than 25 Chips In Net Deposits, Requires Club Owner Approval And Is Collected On The 15th Of Every Month.'
  + ' Promo Chips Sent By A Club, Union Or Agent Return To Their Fund If The Player Plays No Hand Or Event Within 7 Days.'
  + ' Promo Chips Do Not Expire, And Winnings From Promo Chips That Cannot Be Cashed Out Yet Expire After 30 Days Without A Hand Or Event Played.';

/** What a paid VIP renewal gives and what may be done with it: the Diamond Store's answer. */
export const VIP_RENEWAL_BONUS_ANSWER = 'Yes. You Get 500 Diamonds And 20 Promo Chips Credited On Every Paid Monthly And Yearly Renewal. The Diamonds Stay In Your Account. The 20 Promo Chips Can Be Played Right Away. Play A Hand Or Event Within 7 Days And They Do Not Expire. Pay Four Times Them In Qualifying Fees And They Are Yours To Cash Out, From 14 Days After Signup. Lifetime VIP Instead Receives 2,000 Promotional Diamonds On The First Of Each Month; Each Lifetime Lot Expires 90 Days After It Is Issued If It Is Not Used.';
