// Rules, sources and how to edit: ./index.mjs
import { VIP_SIGNUP_PROMO_COPY } from '../../../lib/store/vipSignupPromo.mjs';

export default Object.freeze({
  id: 'marketplace',
  route: '/hub/diamond-store',
  items: [
    {
      question: 'What Happens After The First VIP Month?',
      answer: `${VIP_SIGNUP_PROMO_COPY.renewalDisclosure}`,
    },
    {
      question: 'Can I Turn Diamonds Or Chips Into Cash?',
      answer: 'No. Diamonds And Chips Have No Cash Value. Buy Only What You Plan To Use On The Platform.',
    },
    {
      question: 'What Should I Check Before I Buy?',
      answer: 'Check Three Things: The Item, The Club It Applies To, And How Long It Lasts. Then Keep The Receipt. Most Order Questions Come From An Item Sent To A Different Club Than Expected.',
    },
  ],
  cluster: [
    { href: '/guides/articles/market', label: 'Find A Club Item, Gift Or Order' },
    { href: '/guides/articles/rewards', label: 'Why A Reward Is Missing' },
    { href: '/guides/arena-rewards', label: 'Check A Balance Or Item' },
  ],
});
