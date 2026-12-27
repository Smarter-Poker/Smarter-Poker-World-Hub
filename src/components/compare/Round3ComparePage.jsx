import Link from 'next/link';
import SEOHead from '../seo/SEOHead';
import { COMPARE_CSS } from './CompareStyles';
import { getRound3ComparePage, round3CompareJsonLd, ROUND3_COMPARE_CHECKED } from '../../content/compare/round3Pages.mjs';
import { SIGNUP_DIAMONDS_SENTENCE } from '../../lib/seo/round3Copy.mjs';

export default function Round3ComparePage({ slug }) {
  const page = getRound3ComparePage(slug);
  if (!page) return null;
  const canonical = `/compare/${page.slug}`;
  const productKeys = Object.keys(page.columns[0] || {}).filter((key) => key !== 'label');
  const labels = {
    clubgg: 'ClubGG',
    pppoker: 'PPPoker',
    pokeratlas: 'PokerAtlas',
    smarter: 'Smarter.Poker',
  };

  return (
    <>
      <SEOHead
        title={page.title}
        description={page.description}
        canonical={canonical}
        ogImage={`/api/og/tool-card?tool=compare&title=${encodeURIComponent(page.title.slice(0, 72))}&subtitle=${encodeURIComponent(page.description.slice(0, 110))}`}
        ogType="article"
        jsonLd={round3CompareJsonLd(page)}
      />
      <style dangerouslySetInnerHTML={{ __html: COMPARE_CSS }} />
      <main className="cmp-page" style={{ fontFamily: 'Inter, var(--font-inter), sans-serif' }}>
        <article className="cmp-article">
          <nav className="cmp-crumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link> / <Link href="/compare">Comparisons</Link>
          </nav>
          <h1 className="cmp-h1" style={{ fontFamily: 'Inter, var(--font-inter), sans-serif', fontStyle: 'italic', fontWeight: 800 }}>{page.h1}</h1>
          <p className="cmp-lead">{page.summary}</p>
          <p className="cmp-checked">{ROUND3_COMPARE_CHECKED}</p>
          <div className="cmp-table-wrap" style={{ overflowX: 'auto' }}>
            <table className="cmp-table">
              <caption>{page.h1}</caption>
              <thead>
                <tr>
                  <th>Fact</th>
                  {productKeys.map((key) => <th key={key}>{labels[key] || key}</th>)}
                </tr>
              </thead>
              <tbody>
                {page.columns.map((row) => (
                  <tr key={row.label}>
                    <td data-label="Fact">{row.label}</td>
                    {productKeys.map((key) => (
                      <td key={key} data-label={labels[key] || key}>{row[key]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2 className="cmp-h2">Frequently Asked Questions</h2>
          {page.faqs.map((item) => (
            <section key={item.q}>
              <h3 className="cmp-h3">{item.q}</h3>
              <p className="cmp-body">{item.a}</p>
            </section>
          ))}
          <p className="cmp-body">{SIGNUP_DIAMONDS_SENTENCE}</p>
          <p>
            <a href={`/auth/signup?redirect=${encodeURIComponent(canonical)}&src=round3-compare`}>Sign Up Free</a>
          </p>
        </article>
      </main>
    </>
  );
}
