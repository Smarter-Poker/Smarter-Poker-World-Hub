// Rules, sources and how to edit: ./index.mjs
import {
  POKER_TAX_ILLUSTRATIVE_FIGURES as TAX,
  POKER_TAX_LOSS_RULE_LINE,
  pokerTaxLossExample,
  formatTaxDollars as usd,
} from '../../../lib/poker/tools/poker-tax-calculator.mjs';

const BREAK_EVEN = pokerTaxLossExample(50000, 50000);

export default Object.freeze({
  id: 'bankroll-tax-tracker',
  route: '/features/bankroll-tax-tracker',
  items: [
    {
      question: 'Can I Owe Tax In A Year When I Only Broke Even?',
      answer: `${POKER_TAX_LOSS_RULE_LINE} Example: ${usd(BREAK_EVEN.wins)} Won And ${usd(BREAK_EVEN.losses)} Lost Leaves ${usd(BREAK_EVEN.taxable)} Taxable For A Player Who Itemizes. Bills To Restore The Full Deduction Were Pending When This Was Checked On December 22, 2026, So Confirm The Rule Before You File.`,
      sources: [{ label: 'Tax Code Section 165', href: 'https://www.law.cornell.edu/uscode/text/26/165' }, { label: 'US Poker: Status Of The Repeal', href: 'https://www.uspoker.com/blog/senate-stopgap-omits-gambling-loss-fix-leaving-90-cap-in-place-for-2026-returns/47189/' }],
    },
    {
      question: 'What Should A Gambling Log Include For Slots, Blackjack, Sports And Poker?',
      answer: 'Use One Line Per Session: Date, Place, Game Type, Start And Stop Time, Money In, Money Out, And Who Was With You. Keep Tickets, Statements And Any W-2G With It. Bankroll Manager Has Session Types For Slots, Blackjack And Sports Betting As Well As Poker, So One Ledger Can Cover All Of Them.',
    },
    {
      question: 'Does The Higher W-2G Threshold Mean Smaller Wins Are Tax Free?',
      answer: `No. The General Reporting Minimum Rose To ${usd(TAX.w2gGeneralMinimumThresholdDollars)} For ${TAX.taxYear} Payments, So You May Receive Fewer Forms. Winnings Are Taxable With Or Without A Form. Fewer Forms Make Your Own Log More Important, Because It May Be The Only Record Of The Smaller Sessions.`,
      sources: [{ label: 'IRS Instructions For Form W-2G', href: 'https://www.irs.gov/instructions/iw2g' }],
    },
    {
      question: 'Can A Recreational Player Deduct Travel, Meals And Hotels?',
      answer: 'Generally No. Those Are Business Expenses For Someone Who Gambles As A Profession, And For That Player They Fall Under The Same 90% Limit As Losses. A Recreational Player Should Still Track Them, Because A Trip That Won 400 At The Table And Cost 650 Was Not A Winning Trip. Ask A Tax Professional About Your Status.',
    },
  ],
  cluster: [
    { href: '/tools/poker-tax-calculator', label: 'Poker Tax Calculator' },
    { href: '/guides/articles/bankroll', label: 'Why A Bankroll Can Rise After A Losing Session' },
    { href: '/guides/articles/receipts', label: 'What Happens After I Scan A Receipt' },
    { href: '/guides/articles/trips', label: 'Record A Series Across Two Trips' },
  ],
});
