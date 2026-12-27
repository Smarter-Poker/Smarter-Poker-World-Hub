import React from 'react';
import Link from 'next/link';
import Round2PublicPage from '../../../src/components/seo/Round2PublicPage';

const FAQS = [
  ['How Do I Host A Home Poker Game?', 'Create A Free Listing, Publish The Stakes, Schedule And House Rules, Then Review Seat Requests. Hosting In The Home Games Directory Is Free.'],
  ['Is There A Fee To Host?', 'No. Listing, Hosting And Joining Are Free. Smarter.Poker Takes No Rake. No Buy-In Necessary.'],
  ['Can I Share An Invite?', 'Yes. A Public Game Gets A Shareable Page, An Open Graph Image And An Embed Snippet On The Widgets Page.'],
  ['When Do I Need Club Commander?', 'Use Club Commander When You Need Paid Floor Tools Such As Waitlists, Tournament Clocks And TV Displays. A Free Home Game Listing Is Enough For Seat Requests And A Clock.'],
];

export default function HostAGamePage() {
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        name: 'Host A Game',
        url: 'https://smarter.poker/hub/home-games/host',
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQS.map(([q, a]) => ({
          '@type': 'Question',
          name: q,
          acceptedAnswer: { '@type': 'Answer', text: a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home Games', item: 'https://smarter.poker/hub/home-games' },
          { '@type': 'ListItem', position: 2, name: 'Host A Game', item: 'https://smarter.poker/hub/home-games/host' },
        ],
      },
    ],
  };
  return (
    <Round2PublicPage
      title="Host A Game"
      description="Host A Home Poker Game Free On Smarter.Poker. Publish Stakes, Review Seat Requests, Share An Invite And Keep Exact Addresses Private Until A Seat Is Confirmed. No Buy-In Necessary."
      canonical="/hub/home-games/host"
      heading="Host A Game"
      intro="Host A Home Poker Game Free. Publish The Stakes, Format, Schedule And House Rules, Then Share The Invite. Exact Addresses Stay Private Until You Confirm A Seat."
      schema={schema}
      primaryHref="/auth/signup?redirect=/hub/commander/home-games/create&src=host-a-game"
      primaryLabel="Host A Game"
      secondaryHref="/hub/home-games"
      secondaryLabel="Find A Home Game"
    >
      <ol>
        <li>Create A Free Account. Every Player Gets 500+ Free Diamonds When They Sign Up.</li>
        <li>Open The Host Form And Publish Your Game.</li>
        <li>Share The Public Invite Page Or The Embed Snippet.</li>
      </ol>
      <p>
        <Link href="/widgets">Copy The Home Game Invite Embed</Link>
        {' · '}
        <Link href="/guides/how-to-host-a-home-poker-game">Read The Host Guide</Link>
      </p>
      <section>
        <h2>Common Questions</h2>
        {FAQS.map(([q, a]) => (
          <article key={q}>
            <h3>{q}</h3>
            <p>{a}</p>
          </article>
        ))}
      </section>
    </Round2PublicPage>
  );
}
