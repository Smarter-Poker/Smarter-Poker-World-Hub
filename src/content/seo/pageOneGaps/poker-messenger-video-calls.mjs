// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'poker-messenger-video-calls',
  route: '/features/poker-messenger-video-calls',
  items: [
    {
      question: 'Can We Talk On A Call While We Play Online Together?',
      answer: 'Talk Between Hands And Never About A Live One. Naming A Folded Card Changes The Odds For Everyone Still In. Agree On It Before The First Deal, And Mute Anyone Who Is In A Hand.',
    },
    {
      question: 'What Is The Best Way To Send A Hand To A Study Partner?',
      answer: 'Send The Replay Or The Full Action, Then One Question. Ask Them To Answer Before You Give Your View, Because The First Opinion Usually Becomes The Only One.',
    },
  ],
  cluster: [
    { href: '/guides/articles/social', label: 'Share A Hand Safely' },
    { href: '/guides/articles/session-study', label: 'Study A Session Together' },
    { href: '/guides/community', label: 'Study Discussions' },
  ],
});
