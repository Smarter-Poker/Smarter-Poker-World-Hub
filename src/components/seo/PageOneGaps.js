/**
 * PageOneGaps: the questions other guides leave open, with sources, and links
 * to the rest of the page's cluster. Content and rules live in
 * src/content/seo/pageOneGaps.mjs. Styled by .faq-section and .page-one-gaps in
 * styles/tools-smarterdesign.css.
 */
import Link from 'next/link';
import { PAGE_ONE_GAPS } from '../../content/seo/pageOneGaps.mjs';

export default function PageOneGaps({ id }) {
  const entry = PAGE_ONE_GAPS[id];
  if (!entry) return null;
  const headingId = `page-one-gaps-${id}`;
  return (
    <section className="faq-section page-one-gaps" aria-labelledby={headingId}>
      <h2 id={headingId} className="faq-title">Questions Other Guides Leave Open</h2>
      <div className="faq-list">
        {entry.items.map((item) => (
          <div key={item.question} className="faq-item">
            <h3 className="faq-question">{item.question}</h3>
            <p className="faq-answer">{item.answer}</p>
            {item.sources && (
              <p className="faq-answer page-one-gaps__sources">
                Sources:{' '}
                {item.sources.map((source, index) => (
                  <span key={source.href}>
                    {index > 0 && ', '}
                    <a href={source.href} target="_blank" rel="noopener">{source.label}</a>
                  </span>
                ))}
              </p>
            )}
          </div>
        ))}
      </div>
      <nav aria-label="Keep Reading" className="page-one-gaps__cluster">
        <h3 className="faq-question">Keep Reading</h3>
        <ul>
          {entry.cluster.map((link) => (
            <li key={link.href}><Link href={link.href}>{link.label}</Link></li>
          ))}
        </ul>
      </nav>
    </section>
  );
}
