/**
 * /reviews/<product>: one product's reviews and the form.
 * Kept out of search until it has a review, so no empty page is indexed.
 */
import Link from 'next/link';
import shell from '../../src/components/tools/ToolPageShell.module.css';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import ReviewForm from '../../src/components/reviews/ReviewForm';
import ReviewList from '../../src/components/reviews/ReviewList';
import { OUTSIDE_REVIEW_LINKS, ratingLine, reviewJsonLd, reviewPath, reviewProduct } from '../../src/lib/reviews/productReviews.mjs';

export async function getServerSideProps({ params, res }) {
  const product = reviewProduct(String(params?.product || ''));
  if (!product) return { notFound: true };
  const { createClient } = await import('../../src/lib/supabaseServerClient');
  const { requireServiceRoleKey } = await import('../../src/lib/server/serviceRoleKey');
  const { readPublishedReviews, readReviewSummaries } = await import('../../src/lib/reviews/readProductReviews');
  try {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('product reviews page'));
    const [reviews, summaries] = await Promise.all([readPublishedReviews(db, { product: product.id }), readReviewSummaries(db)]);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
    return { props: { productId: product.id, reviews, summary: summaries[product.id] || null, unread: false } };
  } catch (error) {
    console.error('[product reviews page]', error?.message || error);
    res.setHeader('Cache-Control', 'no-store');
    return { props: { productId: product.id, reviews: [], summary: null, unread: true } };
  }
}

export default function ProductReviewsPage({ productId, reviews, summary, unread }) {
  const product = reviewProduct(productId);
  const outside = OUTSIDE_REVIEW_LINKS[product.id];
  const title = `${product.name} Customer Reviews`;
  const markup = reviewJsonLd(product, reviews, summary);
  return (
    <>
      <SEOHead
        title={`${title} | Smarter.Poker`}
        description={`Read What Smarter.Poker Members Say About ${product.name}, With Ratings From 1 To 5, And Write Your Own Review.`}
        canonical={reviewPath(product.id)}
        noindex={!markup}
        jsonLd={markup ? { '@context': 'https://schema.org', '@graph': [markup] } : undefined}
      />
      <UniversalHeader pageDepth={2} />
      <div className={`smarterdesign sd-tool-page ${shell.page}`}>
        <main id="main-content" className={`sd-tool-main ${shell.main}`}>
          <nav aria-label="Breadcrumb"><Link href="/">Smarter.Poker</Link> / <Link href="/reviews">Reviews</Link> / <span aria-current="page">{product.name}</span></nav>
          <section className="sd-panel sd-tool-panel">
            <h1 className={`sd-tool-h1 ${shell.h1}`}>{title}</h1>
            <p className="sd-tool-lead">{unread ? 'Reviews Could Not Be Loaded Right Now. Please Refresh The Page.' : ratingLine(summary)}</p>
            <div className="sd-tool-links">
              <a href="#write" className="sd-button sd-primary">Write A Review</a>
              <Link href={product.page} className="sd-button">About {product.name}</Link>
              {outside && <a href={outside.href} target="_blank" rel="noopener" className="sd-button">{outside.label}</a>}
            </div>
          </section>
          {product.id === 'club-commander' && <CommanderDemoCallout />}
          {reviews.length > 0 && (
            <section aria-labelledby="reviews-title" className="sd-panel sd-tool-panel">
              <h2 id="reviews-title" className="sd-section-title">What Members Say</h2>
              <ReviewList reviews={reviews} />
            </section>
          )}
          <section id="write" aria-labelledby="write-title" className="sd-panel sd-tool-panel" style={{ scrollMarginTop: 72 }}>
            <h2 id="write-title" className="sd-section-title">Write A Review</h2>
            <ReviewForm product={product.id} />
          </section>
        </main>
      </div>
    </>
  );
}
