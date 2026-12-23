// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'interactive-video-coaching',
  route: '/features/interactive-video-coaching',
  items: [
    {
      question: 'Why Does Watching Poker Videos Not Improve My Results?',
      answer: 'Broadcasts Show Both Hands, So Every Decision Looks Obvious. Cover The Hole Cards Or Pause Before The Action, Commit To A Play, Then Continue. If You Cannot Say Why, You Watched A Show.',
    },
    {
      question: 'How Do I Build A Study List From Videos?',
      answer: 'Choose One Decision, Such As Facing A Turn Raise, And Collect Three Examples. Save The Time Just Before Each Decision. Three Examples Of One Spot Beat An Hour Of Highlights.',
    },
    {
      question: 'Do All Videos Have Pause Quizzes?',
      answer: 'No. Some Do. For The Rest, Pause By Hand And Write Your Answer First.',
    },
  ],
  cluster: [
    { href: '/guides/articles/video', label: 'Build A Study Queue From A Broadcast' },
    { href: '/hub/video-library/players', label: 'Browse Videos By Player' },
    { href: '/hub/video-library/channels', label: 'Browse Video Channels' },
  ],
});
