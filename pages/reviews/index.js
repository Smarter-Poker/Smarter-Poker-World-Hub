/** /reviews: every product's rating, the newest customer reviews, and the form. */
import Link from 'next/link';
import shell from '../../src/components/tools/ToolPageShell.module.css';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import ReviewForm from '../../src/components/reviews/ReviewForm';
import ReviewList from '../../src/components/reviews/ReviewList';
import { OUTSIDE_REVIEW_LINKS, REVIEW_PRODUCTS, ratingLine, reviewPath } from '../../src/lib/reviews/productReviews.mjs';

const TITLE = 'Smarter.Poker Customer Reviews';
const DESCRIPTION = 'Read What Members Say About Club Commander, Home Games, Training, The Calculators And The Rest Of Smarter.Poker, And Write Your Own Review.';

export async function getServerSideProps({ res }) {
  const { createClient } = await import('../../src/lib/supabaseServerClient');
  const { requireServiceRoleKey } = await import('../../src/lib/server/serviceRoleKey');
  const { readPublishedReviews, readReviewSummaries } = await import('../../src/lib/reviews/readProductReviews');
  try {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('reviews page'));
    const [reviews, summaries] = await Promise.all([readPublishedReviews(db, { limit: 20 }), readReviewSummaries(db)]);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
    return { props: { reviews, summaries, unread: false } };
  } catch (error) {
    console.error('[reviews page]', error?.message || error);
    res.setHeader('Cache-Control', 'no-store');
    return { props: { reviews: [], summaries: {}, unread: true } };
  }
}

export default function ReviewsPage({ reviews, summaries, unread }) {
  return (
    <>
      <SEOHead title={TITLE} description={DESCRIPTION} canonical="/reviews" />
      <UniversalHeader pageDepth={1} />
      <div className={`smarterdesign sd-tool-page ${shell.page}`}>
        <main id="main-content" className={`sd-tool-main ${shell.main}`}>
          <nav aria-label="Breadcrumb"><Link href="/">Smarter.Poker</Link> / <span aria-current="page">Reviews</span></nav>
          <section className="sd-panel sd-tool-panel">
            <h1 className={`sd-tool-h1 ${shell.h1}`}>{TITLE}</h1>
            <p className="sd-tool-lead">Reviews Come From Signed-In Members And Are Published As Written, High Or Low. Nobody Is Paid Or Rewarded For One.</p>
            <div className="sd-tool-links">
              <a href="#write" className="sd-button sd-primary">Write A Review</a>
              <a href={OUTSIDE_REVIEW_LINKS['club-commander'].href} target="_blank" rel="noopener" className="sd-button">{OUTSIDE_REVIEW_LINKS['club-commander'].label}</a>
            </div>
          </section>

          <section id="write" aria-labelledby="write-title" className="sd-panel sd-tool-panel" style={{ scrollMarginTop: 72 }}>
            <h2 id="write-title" className="sd-section-title">Write A Review</h2>
            <ReviewForm />
          </section>

          <section aria-labelledby="latest-title" className="sd-panel sd-tool-panel">
            <h2 id="latest-title" className="sd-section-title">Newest Reviews</h2>
            {reviews.length > 0
              ? <ReviewList reviews={reviews} showProduct />
              : <p>{unread ? 'Reviews Could Not Be Loaded Right Now. Please Refresh The Page.' : 'No Reviews Yet. Yours Can Be The First.'}</p>}
          </section>

          <section aria-labelledby="products-title" className="sd-panel sd-tool-panel">
            <h2 id="products-title" className="sd-section-title">Reviews By Product</h2>
            <div className="sd-tool-table-frame">
              <table className="sd-tool-table sd-stack">
                <thead><tr><th scope="col">Product</th><th scope="col">Rating</th></tr></thead>
                <tbody>
                  {REVIEW_PRODUCTS.map((p) => (
                    <tr key={p.id}>
                      <td className="sd-cell-head" data-label="Product"><Link href={reviewPath(p.id)}>{p.name}</Link></td>
                      <td data-label="Rating">{unread ? 'Not Loaded' : ratingLine(summaries[p.id])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      </div>
    </>
  );
}
