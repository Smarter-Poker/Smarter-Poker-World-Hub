// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'private-poker-clubs',
  route: '/features/private-poker-clubs',
  items: [
    {
      question: 'Are Club Chips Worth Real Money?',
      answer: 'No. On Smarter.Poker, Club Chips Are Play Credits With No Cash Value.',
    },
    {
      question: 'What Should I Ask Before I Join A Club Run By An Agent?',
      answer: 'Ask Who Runs The Club, How Disputes Are Handled, And What The App Itself Is Responsible For. ClubGG, For Example, Is A Play-Money Platform, And Any Money Arrangement There Is Private, Between The Player And The Agent. If Something Goes Wrong, The App May Not Be Able To Help.',
      sources: [{ label: 'Club App Review: ClubGG', href: 'https://worldpokerdeals.com/rakeback-deals/clubgg-review' }],
    },
    {
      question: 'How Do I Compare The Rake In Two Clubs?',
      answer: 'Put Both In Big Blinds. A 5% Rake Capped At 3 Big Blinds Reaches Its Cap When The Pot Hits 60 Big Blinds. Below That You Pay The Full 5%. Two Clubs With The Same Percentage Can Cost Very Different Amounts If One Has A Lower Cap.',
    },
    {
      question: 'What Should I Set Up Before I Invite Friends To A New Club?',
      answer: 'Create One Table, Seat Two People And Play Ten Hands. Check The Blinds, Buy-In Limits And Time Bank. Then Send Invitations With A Start Time. A Club With One Busy Table Feels Alive, And Five Empty Tables Do Not.',
    },
  ],
  cluster: [
    { href: '/guides/poker-arena', label: 'Start A Private Club With Friends' },
    { href: '/guides/arena-tables', label: 'Choose A Table And Read The Action' },
    { href: '/tools/rake-calculator', label: 'Rake Calculator' },
    { href: '/compare/best-poker-club-apps', label: 'Poker Club Apps Compared' },
  ],
});
