import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import BankrollHelp from './BankrollHelp';
import { BANKROLL_GUIDES } from './bankrollGuides.mjs';
import styles from './BankrollImageHeader.module.css';
import { optimizedSrcSet } from '../../lib/images/optimizedSrcSet.mjs';

// The scene's rendered width, measured 2026-11-28 at 360-1280px: about 54% of
// the viewport up to 800px (194px at 360, 409px at 768), then capped at
// about 438px by the page frame.
const HEADER_SCENE_SIZES = '(max-width: 800px) 54vw, 440px';

export default function BankrollImageHeader({
  art,
  artwork,
  title,
  parent,
  children,
  helpContent,
  faqs,
  onTutorial,
  section = art,
  heading: Heading = 'h1',
  titleId,
  className = '',
  back,
  // Opt-in layout for pages whose owner asked for a title-first header
  // (Poker News, 2026-11-27): no round seal, a larger title, and the parent
  // line set underneath it instead of above.
  seal = true,
  parentBelow = false,
  // Opt-in: the page's actions (Add +) sit on the title's own row, at its
  // end, level with the seal (Dan, 2026-11-28, Bankroll Manager).
  actionsInline = false,
  // Opt-in: the title opens with the real Smarter.Poker wordmark artwork in
  // place of a round seal (Dan, 2026-12-23, magazine: "USE THE ACTUAL LOGO,
  // NOT THE BRAIN"). { src, suffix } renders the wordmark, then the suffix
  // as text; the title string stays for alt text and the help panel.
  titleWordmark = null,
}) {
  const showSeal = seal && !titleWordmark;
  const titleContent = titleWordmark ? (
    <>
      <img className={styles.wordmark} src={titleWordmark.src} alt="Smarter.Poker" width="1179" height="177" decoding="async" />
      {titleWordmark.suffix ? <span className={styles.wordmarkSuffix}>{titleWordmark.suffix}</span> : null}
    </>
  ) : title;
  const asset = '/images/smarterdesign/headers/' + art;
  const sceneSrc = artwork?.scene || asset + '-scene.webp';
  // A return link never sits inside the image header (Dan, 2026-11-27): when a
  // page has one, it renders directly ABOVE the frame, and the page's spacing
  // class moves to the pair so the header keeps its place in the layout.
  const header = (
    <header
      className={'sd-masthead ' + styles.header + (showSeal ? '' : ' ' + styles.noSeal) + (titleWordmark ? ' ' + styles.wordmarkTitle : '') + (parentBelow ? ' ' + styles.titleFirst : '') + (actionsInline ? ' ' + styles.actionsInline : '') + (back ? '' : ' ' + className)}
      data-header-art={art}
    >
      {/* The scene fills about 57% of the header: about 220 CSS px on a phone.
          srcSet serves it through the image optimizer at the width the device
          needs (AVIF/WebP); src stays the original file. */}
      <img className={styles.scene}
        src={sceneSrc}
        srcSet={optimizedSrcSet(sceneSrc)}
        sizes={HEADER_SCENE_SIZES}
        alt={title ? `${title} - Smarter.Poker` : 'Smarter.Poker Header Banner'}
        width="1200"
        height="240"
        fetchpriority="high"
        decoding="async"
      />
      {showSeal && (
        <span className={styles.seal}>
          <img src={artwork?.seal || asset + '-seal.webp'} alt={title ? `${title} Seal` : 'Smarter.Poker Seal'} width="176" height="176" />
        </span>
      )}
      <div className={styles.copy}>
        {parent && !parentBelow && <div className={styles.parent}>{parent}</div>}
        {actionsInline ? (
          <div className={styles.titleRow} data-header-title-row="">
            <Heading id={titleId} className={styles.title}>
              {titleContent}
            </Heading>
            {children}
          </div>
        ) : (
          <Heading id={titleId} className={styles.title}>
            {titleContent}
          </Heading>
        )}
        {parent && parentBelow && <div className={styles.parent}>{parent}</div>}
        {!actionsInline && children}
      </div>
      <BankrollHelp title={title} guide={BANKROLL_GUIDES[section]} faqs={faqs} onTutorial={onTutorial}>
        {helpContent}
      </BankrollHelp>
    </header>
  );
  if (!back) return header;
  return (
    <div className={className} data-header-stack="">
      <nav className="sd-header-back" aria-label="Back">
        {/* No viewport prefetch: the return link is on screen at first paint,
            so next/link fetched the whole destination page (the Bankroll
            Manager dashboard is 54 KB plus its chunks) before anyone asked
            for it. Hover and touchstart still prefetch it. */}
        <Link href={back.href} shallow={back.shallow} prefetch={false} className="sd-button" data-header-back="">
          <ArrowLeft aria-hidden="true" size={16} /> {back.label || 'Back To Dashboard'}
        </Link>
      </nav>
      {header}
    </div>
  );
}
