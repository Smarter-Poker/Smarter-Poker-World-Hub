// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'poker-academy',
  route: '/hub/poker-academy',
  items: [
    {
      question: 'How Long Does It Take To Finish A Beginner Poker Course?',
      answer: 'This One Has 100 Short Lessons. At Three Or Four A Day That Is About A Month. Going Slower Is Fine. Going Faster Usually Means Reading Without Practice.',
    },
    {
      question: 'I Already Watched Beginner Videos. Where Should I Start?',
      answer: 'Take The Placement Test, Then Begin At The First Topic You Miss. Many Players Who Know The Rules Still Misread Split Pots, Side Pots And Minimum Raises.',
    },
    {
      question: 'Should A Beginner Memorize Charts First?',
      answer: 'No. Learn To Read Who Acts, Who Is All-In And Which Five Cards Win. A Chart Cannot Help A Player Who Misreads The Board.',
    },
  ],
  cluster: [
    { href: '/hub/poker-academy/placement-test', label: 'Placement Test' },
    { href: '/hub/poker-academy/lessons', label: 'All Lessons' },
    { href: '/guides/academy', label: 'Read A Hand Before A Chart' },
    { href: '/guides/articles/study', label: 'Where A First-Time Player Begins' },
  ],
});
