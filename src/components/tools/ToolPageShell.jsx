/**
 * ToolPageShell: the #SMARTERDESIGN frame every /tools/<slug> calculator page
 * renders inside (docs/SMARTERDESIGN.md, "Image headers").
 *
 *   breadcrumb row      above the header, never inside it
 *   image header        Cashier composition through BankrollImageHeader: the
 *                       tool's chrome seal, its live title, its scene and the
 *                       one painted chrome "?" in the upper-right corner
 *   intro panel         the page's own h1 (its SEO heading, unchanged) and the
 *                       intro text it already had
 *   body                the calculator, inside the .smarterdesign scope
 *
 * The "?" opens the page's help: the direct answer the page already states,
 * how the numbers are calculated (the same entry CitationBacklinkBox shows,
 * from src/content/tools/toolMethods.mjs) and the page's FAQs. The dialog is
 * the native <dialog> BankrollHelp renders, so it is keyboard reachable, traps
 * focus while open, closes on Escape and returns focus to the "?".
 *
 * Header art comes from src/content/tools/toolHeaderArt.mjs, one entry per
 * slug. Presentation only: the shell computes nothing and owns no URL keys,
 * SEO metadata or structured data; the page keeps all of those.
 *
 * Embedded pages (?embed=true) render only the body and the h1: no breadcrumb
 * and no image header, so an iframe on another site stays compact.
 *
 * Styles: ./ToolPageShell.module.css (layout, shipped only with tool pages)
 * and styles/tools-smarterdesign.css (the shared components, global).
 * Law: __tests__/tool-pages-smarterdesign-shell.law.test.mjs
 */
import Link from 'next/link';
import { useRouter } from 'next/router';
import { isEmbedQuery } from '../../lib/seo/embedMode.mjs';
import BankrollImageHeader from '../bankroll/BankrollImageHeader';
import GrowthContextualSeoBridge from '../growth/GrowthContextualSeoBridge';
import NextStepSessionChain from '../seo/NextStepSessionChain';
import { toolHeaderArtFor } from '../../content/tools/toolHeaderArt.mjs';
import { toolMethodFor } from '../../content/tools/toolMethods.mjs';
import styles from './ToolPageShell.module.css';

/** The slug the /tools directory passes; its breadcrumb has no Poker Tools level of its own. */
export const TOOLS_INDEX_SLUG = 'tools';

/** Slugs that already mount their own tailored NextStepSessionChain above the footer. */
const CUSTOM_SESSION_CHAIN_SLUGS = new Set([
  'pot-odds-calculator',
  'bankroll-calculator',
  'home-game-director',
  'home-game-kit',
]);

export default function ToolPageShell({
  slug,
  heading,
  crumb,
  title,
  helpAnswer,
  faqs = [],
  intro,
  // Omitted: read from the address (?embed=1 or ?embed=true), so a page that
  // never checked the flag still renders compact inside an iframe.
  embed: embedProp,
  // Breadcrumb levels between "Poker Tools" and this page, e.g. a dynamic spot
  // page's parent calculator: [{ href: '/tools/push-fold-calculator', label: 'Push/Fold Charts' }].
  trail = [],
  // Query appended to every breadcrumb link (a page's ?src= attribution).
  crumbQuery = '',
  children,
}) {
  const router = useRouter();
  const embed = typeof embedProp === 'boolean' ? embedProp : isEmbedQuery(router?.query?.embed);
  const isToolsIndex = slug === TOOLS_INDEX_SLUG;
  const art = toolHeaderArtFor(slug);
  // Append the attribution query to a link that may already carry its own.
  const withQuery = (href) => (!crumbQuery ? href : `${href}${href.includes('?') ? '&' : '?'}${crumbQuery.replace(/^\?/, '')}`);
  const method = toolMethodFor(`/tools/${slug}`);
  const headerTitle = title || art?.shortTitle || crumb;
  return (
    <div className={'smarterdesign sd-tool-page ' + styles.page + (embed ? ' ' + styles.embed : '')} data-tool-shell={slug}>
      <main className={'sd-tool-main ' + styles.main}>
        {!embed && (
          <nav aria-label="Breadcrumb" className={styles.crumbs}>
            {/* Each level carries the separator after it and never breaks
                inside, so a wrapped trail never starts a line with "/". */}
            {[
              { href: '/', label: 'Smarter.Poker' },
              ...(isToolsIndex ? [] : [{ href: '/tools', label: 'Poker Tools' }]),
              ...trail,
            ].map((level) => (
              <span key={level.href} className={styles.crumbLevel}>
                <Link href={withQuery(level.href)}>{level.label}</Link>
                <span aria-hidden="true">/</span>
              </span>
            ))}
            <span aria-current="page">{crumb}</span>
          </nav>
        )}
        {!embed && art && (
          <BankrollImageHeader
            art={art.art}
            title={headerTitle}
            heading="p"
            parent={isToolsIndex ? 'Smarter.Poker' : 'Poker Tools'}
            section={`tool-${slug}`}
            faqs={faqs}
            className={styles.header}
            helpContent={(
              <div className={styles.help}>
                {helpAnswer && (
                  <section aria-label="Direct Answer">
                    {/* A page's answer element already opens with its own
                        "Direct Answer:" label; a plain string gets a heading. */}
                    {typeof helpAnswer === 'string' ? <><h3>Direct Answer</h3><p>{helpAnswer}</p></> : helpAnswer}
                  </section>
                )}
                {method && (
                  <section aria-label="How This Is Calculated">
                    <h3>How This Is Calculated</h3>
                    <p>{method.method}</p>
                    <p><strong>Not Modelled: </strong>{method.notModelled}</p>
                  </section>
                )}
              </div>
            )}
          />
        )}
        <section className={'sd-panel ' + styles.intro} aria-labelledby={`${slug}-title`}>
          <h1 id={`${slug}-title`} className={'sd-tool-h1 ' + styles.h1}>{heading}</h1>
          {intro}
        </section>
        {children}
        {!embed && !isToolsIndex && !CUSTOM_SESSION_CHAIN_SLUGS.has(slug) && (
          <NextStepSessionChain
            heading="Continue Studying Poker Math On Smarter.Poker"
            steps={[
              { href: '/tools/poker-odds-calculator', label: 'Multiway Poker Odds Calculator' },
              { href: '/tools/icm-calculator', label: 'Tournament ICM Calculator' },
              { href: '/daily-spot', label: 'Daily GTO Poker Spot' },
              { href: `/auth/signup?redirect=${encodeURIComponent(`/tools/${slug}`)}&src=tool-session-chain`, label: 'Free Account + 500 Diamonds' },
            ]}
          />
        )}
        {!embed && !isToolsIndex && (
          <GrowthContextualSeoBridge kind="tool" slug={slug} title={headerTitle} />
        )}
      </main>
    </div>
  );
}
