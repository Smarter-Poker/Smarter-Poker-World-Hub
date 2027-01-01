/**
 * The other Poker Near Me sections, one row each, under the page's own section.
 *
 * Every page used to carry all six sections in full, one under another: the Map page was
 * 22 phone screens long and mounted five panels nobody asked that page for. Dan's rule is
 * that everything always displays, so each section keeps its heading, says what it holds
 * right now, and opens in full on its own page with one tap. Nothing is behind a slide.
 */
import Link from 'next/link';
import { sectionId } from './pnmSections';

const PAGE = { venues: 'venues', events: 'events', live: 'live-games', map: 'map', saved: 'saved', more: 'more' };

export default function SectionRows({ sections, facts = {} }) {
  if (!sections.length) return null;
  return (
    <nav className="pnm-section-rows" aria-label="More In Poker Near Me">
      {sections.map(({ key, heading }) => (
        <section key={key} id={sectionId(key)} aria-labelledby={`pnm-section-${key}-row`} data-tutorial={key}>
          <Link href={`/hub/poker-near-me/${PAGE[key]}`} prefetch={false}>
            <span>
              <h2 id={`pnm-section-${key}-row`}>{heading}</h2>
              <small>{facts[key]}</small>
            </span>
            <i aria-hidden="true">›</i>
          </Link>
        </section>
      ))}
    </nav>
  );
}
