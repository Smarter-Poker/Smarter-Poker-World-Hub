// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'home-poker-games',
  route: '/features/home-poker-games',
  items: [
    {
      question: 'What Makes A Friendly Home Game A Legal Problem?',
      answer: 'Rules Differ By State, But One Question Comes Up In Most Of Them: Does The Host Profit From Running The Game? A Rake, A Seat Fee Or A Cut Of The Prize Pool Can Turn A Social Game Into Illegal Gambling. Some States Restrict Home Games Even Without A Rake. Read Your State Law Or Ask A Lawyer. This Is Not Legal Advice.',
      sources: [{ label: 'Minnesota Gambling Control Board Example', href: 'https://mn.gov/gcb/manual/internal-operations-oversight/internal-controls/illegal-gambling/is-it-illegal-gambling.jsp' }],
    },
    {
      question: 'How Do I Stop Last-Minute Cancellations From Killing The Game?',
      answer: 'Set A Reply Deadline The Day Before, Keep A Waitlist In Order, And Invite Two More Players Than You Have Seats For Only If Everyone Knows The Order. When Someone Cancels, Offer The Seat To The Next Name With A Time Limit, Then Move On.',
    },
    {
      question: 'How Should We Settle Up At The End Of A Cash Game?',
      answer: 'Write Down Every Buy-In As It Happens. At The End, Count All Chips Before Anyone Pays. The Total Must Equal The Buy-Ins. If It Is Short, Fix It Before Players Leave, Because Nobody Will Agree About It Tomorrow.',
    },
  ],
  cluster: [
    { href: '/guides/home-games', label: 'Host A Recurring Poker Night' },
    { href: '/tools/home-game-kit', label: 'Home Game Kit' },
    { href: '/tools/home-game-director', label: 'Home Game Director' },
    { href: '/hub/home-games/host-guide', label: 'Host Guide' },
  ],
});
