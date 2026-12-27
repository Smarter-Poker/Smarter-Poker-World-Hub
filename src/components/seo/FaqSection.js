/**
 * FaqSection: the visible half of every FAQPage node.
 *
 * STRUCTURED DATA AUDIT (2026-11-09). hubProductSchema({ faqs }) and
 * faqSchema() publish a FAQPage for any page that hands them questions, and
 * on 25 production pages the questions existed only inside that JSON-LD: the
 * calculators, the hub product pages and the tournament directories shipped
 * Q&A to crawlers that no visitor could read. Structured data describes the
 * page; a FAQPage whose questions are not on the page is a claim about
 * content that does not exist, and the page it describes is the one a crawler
 * compares it against.
 *
 * This component renders the same array the schema builder receives, so the
 * markup and the page cannot disagree. __tests__/structured-data-matches-the-page.law.test.mjs
 * fails the build when a page passes `faqs` to a schema builder without
 * rendering them through this component or an existing visible FAQ block.
 *
 * House style: Title Case headings, no em dashes, no emoji.
 */

// Presentation lives in styles/tools-smarterdesign.css under .faq-section
// (global, because this renders on tool, hub, learn and directory pages
// alike): a chrome-readout steel panel, each question a chrome-stat
// sub-panel, ice question and silver answer. The class names are the hooks
// other sheets already read (preflop charts, speakable cssSelector), and
// the section's class stays exactly "faq-section".

/**
 * @param {{ faqs: Array<{ question: string, answer: string }>, title?: string, id?: string }} props
 */
export default function FaqSection({ faqs, title = 'Frequently Asked Questions', id = 'faq', disclosure = false }) {
  const items = (Array.isArray(faqs) ? faqs : []).filter(
    (item) => item && typeof item.question === 'string' && item.question.trim() && typeof item.answer === 'string' && item.answer.trim()
  );
  if (items.length === 0) return null;
  const headingId = `${id}-heading`;
  return (
    <section id={id} className="faq-section" aria-labelledby={headingId}>
      <h2 id={headingId} className="faq-title">{title}</h2>
      <div className="faq-list">
        {items.map((item, index) => disclosure ? (
          <details key={index} className="faq-item pnm-question">
            <summary><h3 className="faq-question">{item.question}</h3></summary>
            <p className="faq-answer">{item.answer}</p>
          </details>
        ) : (
          <div key={index} className="faq-item">
            <h3 className="faq-question">{item.question}</h3>
            <p className="faq-answer">{item.answer}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
