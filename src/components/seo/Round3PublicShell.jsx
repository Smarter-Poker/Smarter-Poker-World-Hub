import Head from 'next/head';
import Link from 'next/link';
import SEOHead from './SEOHead';
import UniversalHeader from '../ui/UniversalHeader';

const SHELL_CSS = `
.r3-page { min-height: 100vh; background: #07111c; color: #e6ecf5; font-family: Inter, var(--font-inter), sans-serif; }
.r3-main { max-width: 920px; margin: 0 auto; padding: 28px 16px 72px; }
.r3-crumbs { font-size: 13px; color: #8a97ad; margin: 0 0 16px; }
.r3-crumbs a { color: #9fd8ff; text-decoration: none; }
.r3-h1 { font-family: Inter, var(--font-inter), sans-serif; font-size: clamp(26px, 4vw, 38px); font-weight: 800; font-style: italic; line-height: 1.2; color: #ffffff; margin: 0 0 14px; }
.r3-lead { font-size: 17px; line-height: 1.65; color: #d4ddea; margin: 0 0 18px; }
.r3-card { background: #0a1a2b; border: 1px solid rgba(56, 189, 248, 0.28); padding: 16px; margin: 0 0 12px; }
.r3-card a { color: #9fd8ff; }
.r3-cta { display: inline-flex; align-items: center; min-height: 44px; padding: 10px 18px; background: #1f6feb; color: #ffffff; font-weight: 800; text-decoration: none; }
.r3-muted { color: #bdd0e2; line-height: 1.6; }
`;

export default function Round3PublicShell({
  title,
  description,
  canonical,
  ogImage,
  jsonLd = [],
  breadcrumbs = [],
  children,
}) {
  return (
    <div className="r3-page">
      <SEOHead
        title={title}
        description={description}
        canonical={canonical}
        ogImage={ogImage}
        jsonLd={jsonLd}
      />
      <Head>
        <style dangerouslySetInnerHTML={{ __html: SHELL_CSS }} />
      </Head>
      <UniversalHeader pageDepth={2} />
      <main className="r3-main">
        {breadcrumbs.length > 0 && (
          <nav className="r3-crumbs" aria-label="Breadcrumb">
            {breadcrumbs.map((crumb, index) => (
              <span key={crumb.href}>
                {index > 0 ? ' / ' : ''}
                <Link href={crumb.href}>{crumb.name}</Link>
              </span>
            ))}
          </nav>
        )}
        {children}
      </main>
    </div>
  );
}
