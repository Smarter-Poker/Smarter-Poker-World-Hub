// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'poker-dealer-toke-tracker',
  route: '/features/poker-dealer-toke-tracker',
  items: [
    {
      question: 'Does The Federal Tip Deduction Cover Poker Dealers?',
      answer: 'Yes. The Final Rule Lists Gambling Dealers As A Tipped Occupation. For Tax Years 2025 Through 2028 You Can Deduct Up To $25,000 Of Qualified Tips From Federal Taxable Income, Whether Or Not You Itemize. It Phases Out Above $150,000 Of Modified Adjusted Gross Income, Or $300,000 For Joint Filers. It Lowers Income Tax Only: Social Security And Medicare Tax Still Apply To Tokes.',
      sources: [{ label: 'IRS: No Tax On Tips', href: 'https://www.irs.gov/newsroom/what-the-no-tax-on-tips-deduction-means-for-you' }, { label: 'Federal Register: Qualified Tips Final Rule', href: 'https://www.govinfo.gov/content/pkg/FR-2026-04-13/html/2026-07104.htm' }],
    },
    {
      question: 'Do Tokes Paid In Casino Chips And Pooled Tokes Count?',
      answer: 'Casino Chips Count As Cash Tips Because They Convert To A Fixed Amount Of Cash, And A Share A Dealer Receives Through Tip Sharing Can Qualify. A Manager Or Supervisor Is Treated Differently: Money Received Through A Tip Pool Is Not A Qualified Tip For Them. If You Deal Some Shifts And Supervise Others, Log The Two Separately.',
      sources: [{ label: 'Federal Register: Qualified Tips Final Rule', href: 'https://www.govinfo.gov/content/pkg/FR-2026-04-13/html/2026-07104.htm' }],
    },
    {
      question: 'Which Form Do Dealers Use To Report Tokes Now That Form 4070 Is Gone?',
      answer: 'The IRS Made Form 4070 And Form 4070A Historical In 2024, Along With Publication 1244. The Duty Did Not Change. Keep A Daily Record, And Give Your Employer A Signed Written Statement By The 10th Of The Next Month For Any Month With $20 Or More In Cash Tips. Many Rooms Collect It Through Payroll. Only Reported Tips Can Be Deducted.',
      sources: [{ label: 'IRS Publication 531', href: 'https://www.irs.gov/pub/irs-pdf/p531.pdf' }, { label: 'Federal Register: Qualified Tips Final Rule', href: 'https://www.govinfo.gov/content/pkg/FR-2026-04-13/html/2026-07104.htm' }],
    },
    {
      question: 'What Should A Down-By-Down Log Show If The Room Reports A Different Number?',
      answer: 'Record The Date, Room, Table, Down Start, Cash Or Tournament, Tokes Kept, And Tokes Paid Out To Others. Then Compare Your Monthly Total With Your Pay Statement. A Gap You Can Trace To One Date Is Easy To Raise With Payroll. A Gap In A Yearly Total Is Not.',
    },
  ],
  cluster: [
    { href: '/guides/articles/dealer', label: 'Reconcile A Shift With Several Downs' },
    { href: '/research/poker-dealer-toke-and-hourly-rate-benchmark', label: 'Dealer Toke And Hourly Rate Benchmark' },
    { href: '/compare/best-poker-dealer-toke-tracker-apps', label: 'Dealer Toke Tracker Apps Compared' },
  ],
});
