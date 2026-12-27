import React from 'react';
import Round2PublicPage from '../../src/components/seo/Round2PublicPage';
import facts from '../../src/content/product/facts/club-commander.mjs';

const FAQS = [
  ['What Does Club Commander Cost?', facts.answer],
  ['Is There A Free Tier?', 'Players Join Lists Free. Claiming A Listing, Publishing A Schedule And Website Embeds Are Free Without A Plan. The Floor Software Is A Paid Plan After The $1 First Month.'],
  ['Can A Home Game Host Stay Free?', facts.homeGameAnswer],
  ['Do Players Pay?', 'No. Players Use Club Commander Free. No Buy-In Necessary.'],
];

export default function CommanderPricingFaqPage() {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map(([q, a]) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  };
  return (
    <Round2PublicPage
      title="Club Commander Pricing FAQ"
      description="Club Commander Pricing FAQ. Home Game, Charity And Club Plans, The $1 First Month, And What Stays Free For Players And Listing Claims."
      canonical="/club-commander/pricing-faq"
      heading="Club Commander Pricing FAQ"
      intro={facts.answer}
      schema={schema}
      primaryHref="/hub/commander"
      primaryLabel="Add Your Club"
      secondaryHref="/club-commander/pricing"
      secondaryLabel="See Published Pricing"
    >
      {FAQS.map(([q, a]) => (
        <article key={q}>
          <h2>{q}</h2>
          <p>{a}</p>
        </article>
      ))}
    </Round2PublicPage>
  );
}
