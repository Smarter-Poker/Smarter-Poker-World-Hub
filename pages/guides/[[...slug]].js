/* ═══════════════════════════════════════════════════════════════════════════
   /guides and /guides/<path> - the Smarter.Poker field guides on our own domain

   Every guide in src/content/field-guides (copied from the Smarter-Poker/Smarter-Poker
   repository by scripts/sync-guides-content.mjs) is statically generated here:
   the tool articles, the feature articles for every World Hub and Poker Arena
   screen, the manual, the practical questions and the research pages.

   The whole article is in the server HTML. Links between guides resolve to
   /guides routes; links to smarter.poker screens become site paths; nothing
   is rendered from an HTML string. fallback is false, so a path that is not a
   guide is a 404 rather than an empty shell.

   Law: __tests__/the-guides-live-on-smarter-poker.law.test.mjs
   ═══════════════════════════════════════════════════════════════════════════ */

import Link from 'next/link';
import SEOHead, { schemas } from '../../src/components/seo/SEOHead';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import { GUIDES_BASE } from '../../src/lib/guides/markdown.mjs';

const SITE = 'https://smarter.poker';

export async function getStaticPaths() {
  const { listGuideRoutes } = await import('../../src/lib/guides/content.mjs');
  return {
    paths: listGuideRoutes().map(({ route }) => ({
      params: { slug: route.replace(/^\/guides\/?/, '').split('/').filter(Boolean) },
    })),
    fallback: false,
  };
}

export async function getStaticProps({ params }) {
  const { listGuideFiles, loadGuide } = await import('../../src/lib/guides/content.mjs');
  const { guideRouteToFile } = await import('../../src/lib/guides/markdown.mjs');
  const route = `${GUIDES_BASE}/${(params.slug || []).join('/')}`.replace(/\/$/, '');
  const file = guideRouteToFile(route, new Set(listGuideFiles()));
  if (!file) return { notFound: true };
  const guide = loadGuide(file);
  const { broken, ...props } = guide;
  return { props };
}

function Inline({ nodes }) {
  return (nodes || []).map((n, idx) => {
    const key = `${n.t}-${idx}`;
    if (n.t === 'text') return n.v;
    if (n.t === 'strong') return <strong key={key}><Inline nodes={n.c} /></strong>;
    if (n.t === 'em') return <em key={key}><Inline nodes={n.c} /></em>;
    if (n.t === 'code') return <code key={key} style={styles.code}>{n.v}</code>;
    if (n.t === 'link') {
      if (n.kind === 'guide') {
        return <Link key={key} href={n.href} style={styles.link}><Inline nodes={n.c} /></Link>;
      }
      if (n.kind === 'site') {
        return <a key={key} href={n.href} style={styles.link}><Inline nodes={n.c} /></a>;
      }
      return (
        <a key={key} href={n.href} style={styles.link} rel="noopener" target="_blank">
          <Inline nodes={n.c} />
        </a>
      );
    }
    return null;
  });
}

function Block({ block }) {
  if (block.t === 'h') {
    const Tag = `h${Math.min(Math.max(block.level, 2), 4)}`;
    return <Tag id={block.id} style={block.level <= 2 ? styles.h2 : styles.h3}><Inline nodes={block.c} /></Tag>;
  }
  if (block.t === 'p') return <p style={styles.p}><Inline nodes={block.c} /></p>;
  if (block.t === 'quote') return <blockquote style={styles.quote}><Inline nodes={block.c} /></blockquote>;
  if (block.t === 'ul' || block.t === 'ol') {
    const Tag = block.t;
    return (
      <Tag style={styles.list} start={block.t === 'ol' && block.start !== 1 ? block.start : undefined}>
        {block.items.map((item, idx) => <li key={idx} style={styles.li}><Inline nodes={item} /></li>)}
      </Tag>
    );
  }
  if (block.t === 'table') {
    return (
      <div style={styles.tableWrap}>
        <table style={styles.table}>
          <thead>
            <tr>{block.head.map((cell, idx) => <th key={idx} scope="col" style={styles.th}><Inline nodes={cell} /></th>)}</tr>
          </thead>
          <tbody>
            {block.rows.map((row, r) => (
              <tr key={r}>{row.map((cell, idx) => <td key={idx} style={styles.td}><Inline nodes={cell} /></td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return null;
}

export function guideJsonLd({ file, title, description, route, crumbs, lang }) {
  const url = `${SITE}${route}`;
  const trail = [...crumbs, { name: title, href: route }];
  return [
    schemas.organization,
    {
      '@context': 'https://schema.org',
      '@type': /(^|\/)README\.md$/.test(file) || file === 'topics.md' ? 'CollectionPage' : 'Article',
      headline: title.slice(0, 110),
      description,
      inLanguage: lang === 'es' ? 'es' : 'en-US',
      url,
      mainEntityOfPage: url,
      author: { '@type': 'Organization', name: 'Smarter.Poker', url: SITE },
      publisher: { '@type': 'Organization', name: 'Smarter.Poker', url: SITE },
      isAccessibleForFree: true,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: trail
        .filter((c) => c.href)
        .map((c, idx) => ({ '@type': 'ListItem', position: idx + 1, name: c.name, item: `${SITE}${c.href}` })),
    },
  ];
}

export default function GuidePage(props) {
  const { title, description, route, crumbs, blocks, lang, alternate } = props;
  const url = `${SITE}${route}`;
  return (
    <div style={styles.page} lang={lang === 'es' ? 'es' : 'en'}>
      <SEOHead
        title={title}
        description={description}
        canonical={route}
        ogType="article"
        jsonLd={guideJsonLd(props)}
      >
        {lang === 'es' && <link key="hreflang-en-us" rel="alternate" hrefLang="es" href={url} />}
        {lang === 'es' && alternate && <link key="hreflang-x-default" rel="alternate" hrefLang="en-US" href={`${SITE}${alternate.href}`} />}
        {lang === 'es' && <meta key="og-locale" property="og:locale" content="es_419" />}
        {lang === 'en' && alternate && <link key="hreflang-es" rel="alternate" hrefLang="es" href={`${SITE}${alternate.href}`} />}
      </SEOHead>
      <UniversalHeader pageDepth={2} />
      <main style={styles.container}>
        <nav aria-label="Breadcrumb" style={styles.crumbs}>
          {crumbs.map((c, idx) => (
            <span key={idx}>
              {c.href ? <Link href={c.href} style={styles.crumbLink}>{c.name}</Link> : <span>{c.name}</span>}
              <span style={styles.sep}> / </span>
            </span>
          ))}
          <span style={styles.crumbCurrent}>{title}</span>
        </nav>
        <article>
          <h1 style={styles.h1}>{title}</h1>
          {alternate && (
            <p style={styles.alt}>
              <Link href={alternate.href} style={styles.link} hrefLang={alternate.lang}>
                {alternate.lang === 'es' ? 'Leer en español' : 'Read in English'}
              </Link>
            </p>
          )}
          <AiQuickAnswerBox
            label="Quick Answer: Smarter.Poker Field Guide (2027)"
            summary={description || `${title} On Smarter.Poker: Verified Strategy, Tools, And Live Poker Room Reference.`}
            links={[
              { href: '/tools/poker-odds-calculator', label: 'Poker Odds Calculator' },
              { href: '/daily-tournaments', label: 'Daily Poker Tournaments' },
              { href: '/poker-rooms', label: 'Live Poker Rooms' },
            ]}
          />
          {blocks.map((block, idx) => <Block key={idx} block={block} />)}
        </article>
        <div style={{ marginTop: 28 }}>
          <SmarterAccountUnlockGate
            variant="study-deck"
            context={`guide-${String(route || 'index').replace(/^\/+/, '').replace(/[^a-z0-9-]+/gi, '-').toLowerCase()}`}
            redirectPath={route || '/guides'}
          />
        </div>
        <SmarterExitIntentOffer
          context={`guide-${String(route || 'index').replace(/^\/+/, '').replace(/[^a-z0-9-]+/gi, '-').toLowerCase()}`}
          redirectPath={route || '/guides'}
          headline="Before You Go: Save This Field Guide & Claim 500 Free Diamonds"
          subline="Create Your Free Smarter.Poker Account To Bookmark Guides, Track Live Tournaments, And Join KINGS CLUB."
        />
      </main>
    </div>
  );
}

const styles = {
  page: { minHeight: '100vh', backgroundColor: '#071321', color: '#f2f7ff', fontFamily: 'Inter, system-ui, -apple-system, sans-serif' },
  container: { maxWidth: '760px', margin: '0 auto', padding: '24px 18px 110px' },
  crumbs: { fontSize: '13px', color: '#bdd0e2', marginBottom: '18px', lineHeight: 1.7 },
  crumbLink: { color: '#38bdf8', textDecoration: 'none', fontWeight: 600 },
  crumbCurrent: { color: '#f2f7ff', fontWeight: 600 },
  sep: { color: '#2b4663' },
  h1: { fontSize: '28px', lineHeight: 1.25, margin: '0 0 16px', fontWeight: 800 },
  h2: { fontSize: '21px', lineHeight: 1.3, margin: '30px 0 10px', fontWeight: 700 },
  h3: { fontSize: '17px', lineHeight: 1.35, margin: '22px 0 8px', fontWeight: 700 },
  p: { fontSize: '16px', lineHeight: 1.7, margin: '0 0 14px', color: '#dce7f3' },
  alt: { fontSize: '14px', margin: '0 0 14px' },
  list: { margin: '0 0 16px', paddingLeft: '22px' },
  li: { fontSize: '16px', lineHeight: 1.65, margin: '0 0 6px', color: '#dce7f3' },
  link: { color: '#38bdf8', textDecoration: 'underline', textUnderlineOffset: '2px' },
  code: { fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '14px', backgroundColor: '#0f2236', padding: '1px 5px' },
  quote: { borderLeft: '3px solid #2b4663', margin: '0 0 16px', padding: '4px 0 4px 14px', color: '#bdd0e2', fontSize: '16px', lineHeight: 1.65 },
  tableWrap: { overflowX: 'auto', margin: '0 0 18px' },
  table: { borderCollapse: 'collapse', width: '100%', fontSize: '15px' },
  th: { textAlign: 'left', borderBottom: '1px solid #2b4663', padding: '8px 10px', color: '#f2f7ff', fontWeight: 700 },
  td: { borderBottom: '1px solid #16304a', padding: '8px 10px', color: '#dce7f3', verticalAlign: 'top' },
};
