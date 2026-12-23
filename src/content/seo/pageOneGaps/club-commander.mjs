// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'club-commander',
  route: '/features/club-commander',
  items: [
    {
      question: 'How Many Names Do I Need Before I Open A Second Table?',
      answer: 'Count People In The Building, Not Names. If Ten Names Are On The List And Three Have Not Arrived, You Have Seven Players And A Short Game. Call The List, Mark Who Is Present, And Open When The Players On Hand Fill The Seats You Need.',
    },
    {
      question: 'How Can I Estimate When A Tournament Will Finish?',
      answer: 'Add Up Every Chip In Play And Divide By 20. Play Usually Ends Near The Level Where The Big Blind Reaches That Number. With 40 Entries Of 10,000 There Are 400,000 Chips, So Look For The 20,000 Big Blind Level And Count The Minutes To It. It Is A Rule Of Thumb, And Rebuys Push It Later.',
    },
    {
      question: 'What Equipment Does A Small Room Need On Opening Night?',
      answer: 'One Screen The Players Can See And One Device For The Desk. The Display Runs In A Browser On A Smart TV, So Test It On The Room Wi-Fi The Day Before And Keep A Paper List As A Backup.',
    },
  ],
  cluster: [
    { href: '/guides/articles/operator', label: 'Practical Operator Questions' },
    { href: '/tools/blind-structure-calculator', label: 'Blind Structure Calculator' },
    { href: '/club-commander/hardware-guide', label: 'Room Hardware Guide' },
    { href: '/club-commander/startup-cost-calculator', label: 'Startup Cost Calculator' },
  ],
});
